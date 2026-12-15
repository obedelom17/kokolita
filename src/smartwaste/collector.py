"""Abonnement MQTT, validation des mesures, état courant des bacs."""
from __future__ import annotations

import json
import logging
import threading
import time
from collections import defaultdict, deque

import paho.mqtt.client as mqtt

from .config import Settings, load_bins
from .estimator import fill_pct, hours_to_full, smooth
from .store import Store

log = logging.getLogger("smartwaste.collector")

MAX_DISTANCE_CM = 450.0   # portée utile d'un capteur ultrason étanche


class Collector:
    def __init__(self, settings: Settings):
        self.s = settings
        self.bins, self.depot = load_bins(settings.bins_file)
        self.store = Store(settings.db_path)
        self._recent: dict[str, deque[float]] = defaultdict(lambda: deque(maxlen=3))
        self._state: dict[str, dict] = {}
        self._lock = threading.Lock()
        self._client: mqtt.Client | None = None
        self.connected = False
        self.feed: deque[dict] = deque(maxlen=60)
        self._seq = 0

    # --- MQTT -------------------------------------------------------------
    def start(self) -> None:
        c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="smartwaste-collector")
        if self.s.mqtt_user:
            c.username_pw_set(self.s.mqtt_user, self.s.mqtt_password)
        c.on_connect = self._on_connect
        c.on_disconnect = lambda *_a: setattr(self, 'connected', False)
        c.on_message = lambda _c, _u, msg: self.handle(msg.topic, msg.payload)
        c.reconnect_delay_set(min_delay=1, max_delay=30)
        c.connect_async(self.s.mqtt_host, self.s.mqtt_port)
        c.loop_start()
        self._client = c

    def stop(self) -> None:
        if self._client:
            self._client.loop_stop()
            self._client.disconnect()
        self.store.close()

    def _on_connect(self, client, _userdata, _flags, reason_code, _props) -> None:
        self.connected = reason_code == 0
        if reason_code == 0:
            client.subscribe(self.s.telemetry_topic, qos=1)
            log.info("MQTT connecté, abonné à %s", self.s.telemetry_topic)
        else:
            log.error("Connexion MQTT refusée: %s", reason_code)

    # --- Traitement d'une mesure ------------------------------------------
    def handle(self, topic: str, payload: bytes) -> bool:
        parts = topic.split("/")
        if len(parts) != 4 or parts[1] != "bins" or parts[3] != "telemetry":
            return False
        bin_id = parts[2]
        bin_ = self.bins.get(bin_id)
        if bin_ is None:
            log.warning("Bac inconnu ignoré: %s", bin_id)
            return False
        try:
            data = json.loads(payload)
            distance = float(data["distance_cm"])
            battery = float(data["battery_v"]) if data.get("battery_v") is not None else None
            ts = float(data.get("ts", time.time()))
        except (ValueError, KeyError, TypeError):
            log.warning("Message invalide sur %s", topic)
            return False
        if not 0 < distance <= MAX_DISTANCE_CM:
            log.warning("Distance hors plage sur %s: %s", bin_id, distance)
            return False

        with self._lock:
            window = self._recent[bin_id]
            window.append(distance)
            pct = fill_pct(smooth(list(window)), bin_.height_cm, self.s.full_cm)
        self.store.add(bin_id, ts, distance, pct, battery)
        series = self.store.series(bin_id)
        with self._lock:
            self._state[bin_id] = {
                "fill_pct": pct,
                "battery_v": battery,
                "ts": ts,
                "received": time.time(),
                "eta_h": hours_to_full(series),
            }
            self._seq += 1
            self.feed.append({
                "seq": self._seq, "bin_id": bin_id, "name": bin_.name,
                "distance_cm": round(distance, 1), "battery_v": battery,
                "fill_pct": round(pct, 1), "at": time.time(),
            })
        return True

    def feed_since(self, seq: int) -> list[dict]:
        with self._lock:
            return [m for m in self.feed if m["seq"] > seq]

    # --- Lecture ----------------------------------------------------------
    def _status(self, fill: float | None, eta: float | None, age: float | None) -> str:
        if fill is None:
            return "inconnu"
        if age is not None and age > self.s.offline_after_s:
            return "hors_ligne"
        if fill >= self.s.critical_threshold:
            return "critique"
        if fill >= self.s.collect_threshold or (eta is not None and eta <= self.s.eta_alert_hours):
            return "a_collecter"
        if fill >= 50:
            return "a_surveiller"
        return "normal"

    def snapshot(self) -> list[dict]:
        now = time.time()
        out = []
        with self._lock:
            for b in self.bins.values():
                st = self._state.get(b.id)
                fill = st["fill_pct"] if st else None
                age = now - st["received"] if st else None
                eta = st["eta_h"] if st else None
                out.append({
                    "id": b.id, "name": b.name, "lat": b.lat, "lon": b.lon,
                    "volume_l": b.volume_l,
                    "fill_pct": round(fill, 1) if fill is not None else None,
                    "liters": round(b.volume_l * fill / 100) if fill is not None else None,
                    "battery_v": st["battery_v"] if st else None,
                    "eta_h": round(eta, 1) if eta is not None else None,
                    "age_s": round(age) if age is not None else None,
                    "status": self._status(fill, eta, age),
                })
        return out
