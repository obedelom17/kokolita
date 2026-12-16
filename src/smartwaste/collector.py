"""Abonnement MQTT, validation, état des bacs, anomalies, événements, analyses."""
from __future__ import annotations

import json
import logging
import threading
import time
import urllib.request
from collections import defaultdict, deque
from statistics import median

import paho.mqtt.client as mqtt

from .config import Settings, load_world
from .estimator import fill_pct, hourly_profile, hours_to_full, hours_to_full_seasonal, mean_rate, smooth
from .store import Store

log = logging.getLogger("smartwaste.collector")

MAX_DISTANCE_CM = 450.0
SPIKE_CM = 20.0
BATTERY_LOW_V = 3.5
REPORT_KINDS = ("plein", "debordement", "depot_sauvage", "autre")
ANOMALY_TEXT = {"bloque": "capteur bloqué", "batterie": "batterie faible", "vidange": "vidange sans camion"}


class Collector:
    def __init__(self, settings: Settings):
        self.s = settings
        w = load_world(settings.bins_file)
        self.bins, self.depots, self.fleet = w.bins, w.depots, w.fleet
        self.depot = self.depots[0]
        self.store = Store(settings.db_path)
        self._recent: dict[str, deque] = defaultdict(lambda: deque(maxlen=3))
        self._raw: dict[str, deque] = defaultdict(lambda: deque(maxlen=10))
        self._state: dict[str, dict] = {}
        self._stats: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])   # valides, rejetés, pics
        self._prev_status: dict[str, str] = {}
        self.anomalies: dict[tuple, dict] = {}
        self.events: deque[dict] = deque(maxlen=200)
        self._eseq = 0
        self.feed: deque[dict] = deque(maxlen=60)
        self._seq = 0
        self._rep_cache: tuple[float, dict] = (0.0, {})
        self._last_report: dict[str, float] = {}
        self._lock = threading.RLock()
        self._client: mqtt.Client | None = None
        self.connected = False

    # --- MQTT -------------------------------------------------------------
    def start(self) -> None:
        c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="smartwaste-collector")
        if self.s.mqtt_user:
            c.username_pw_set(self.s.mqtt_user, self.s.mqtt_password)
        if self.s.mqtt_tls:
            c.tls_set(ca_certs=self.s.mqtt_ca)
        c.on_connect = self._on_connect
        c.on_disconnect = lambda *_a: setattr(self, "connected", False)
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

    # --- Mesures ----------------------------------------------------------
    def handle(self, topic: str, payload: bytes) -> bool:
        parts = topic.split("/")
        if len(parts) != 4 or parts[1] != "bins" or parts[3] != "telemetry":
            return False
        bin_id = parts[2]
        b = self.bins.get(bin_id)
        if b is None:
            log.warning("Bac inconnu ignoré: %s", bin_id)
            return False
        try:
            data = json.loads(payload)
            distance = float(data["distance_cm"])
            battery = float(data["battery_v"]) if data.get("battery_v") is not None else None
            ts = float(data.get("ts", time.time()))
        except (ValueError, KeyError, TypeError):
            with self._lock:
                self._stats[bin_id][1] += 1
            return False
        if not 0 < distance <= MAX_DISTANCE_CM:
            with self._lock:
                self._stats[bin_id][1] += 1
            return False

        now = time.time()
        with self._lock:
            st = self._stats[bin_id]
            st[0] += 1
            window = self._recent[bin_id]
            if len(window) == 3 and abs(distance - median(window)) > SPIKE_CM:
                st[2] += 1
            window.append(distance)
            self._raw[bin_id].append(distance)
            pct = fill_pct(smooth(list(window)), b.height_cm, self.s.full_cm)
            prev = self._state.get(bin_id)
        self.store.add(bin_id, ts, distance, pct, battery)
        series = self.store.series(bin_id)
        seasonal = hours_to_full_seasonal(series)
        linear = hours_to_full(series) if seasonal is None else None
        eta, model = (seasonal, "saisonnier") if seasonal is not None else (linear, "lineaire" if linear is not None else None)

        with self._lock:
            self._state[bin_id] = {"fill_pct": pct, "battery_v": battery, "ts": ts, "received": now, "eta_h": eta, "model": model}
            self._seq += 1
            self.feed.append({"seq": self._seq, "bin_id": bin_id, "name": b.name, "distance_cm": round(distance, 1),
                              "battery_v": battery, "fill_pct": round(pct, 1), "at": now})
            status = self._status(pct, eta, 0.0)
            if status == "critique" and self._prev_status.get(bin_id) != "critique":
                self._event("critical", bin_id, fill_pct=round(pct, 1))
            self._prev_status[bin_id] = status
            self._detect(bin_id, pct, battery, prev, list(self._raw[bin_id]), now)
        return True

    def feed_since(self, seq: int) -> list[dict]:
        with self._lock:
            return [m for m in self.feed if m["seq"] > seq]

    # --- Anomalies et événements -------------------------------------------
    def _detect(self, bin_id, pct, battery, prev, raw, now) -> None:
        def raise_(typ: str, ttl: float | None = None) -> None:
            key = (bin_id, typ)
            if key not in self.anomalies:
                self.anomalies[key] = {"bin_id": bin_id, "name": self.bins[bin_id].name, "type": typ,
                                       "since": now, "until": now + ttl if ttl else None}
                self._event("anomaly", bin_id, type=typ)
            elif ttl:
                self.anomalies[key]["until"] = now + ttl

        if len(raw) == 10 and max(raw) - min(raw) < 0.05:
            raise_("bloque")
        else:
            self.anomalies.pop((bin_id, "bloque"), None)
        if battery is not None and battery < BATTERY_LOW_V:
            raise_("batterie")
        else:
            self.anomalies.pop((bin_id, "batterie"), None)
        if prev and prev["fill_pct"] - pct > 25 and prev["fill_pct"] < 60:
            raise_("vidange", 600)
        for k, v in list(self.anomalies.items()):
            if v["until"] and now > v["until"]:
                del self.anomalies[k]

    def _event(self, kind: str, bin_id: str, **extra) -> None:
        with self._lock:
            self._eseq += 1
            ev = {"seq": self._eseq, "kind": kind, "bin_id": bin_id, "name": self.bins[bin_id].name, "at": time.time(), **extra}
            self.events.append(ev)
        if self.s.ntfy_topic:
            if kind == "critical":
                text = f"{ev['name']}: bac critique ({ev['fill_pct']} %)"
            elif kind == "anomaly":
                text = f"{ev['name']}: anomalie, {ANOMALY_TEXT.get(extra.get('type'), '')}"
            else:
                text = f"{ev['name']}: signalement citoyen"
            threading.Thread(target=self._post, args=(text,), daemon=True).start()

    def _post(self, text: str) -> None:
        try:
            req = urllib.request.Request(f"https://ntfy.sh/{self.s.ntfy_topic}", data=text.encode("utf-8"),
                                         headers={"Title": "Kokolita", "Priority": "high"})
            urllib.request.urlopen(req, timeout=5).close()
        except Exception:
            log.warning("Notification ntfy impossible")

    def events_since(self, seq: int) -> list[dict]:
        with self._lock:
            return [e for e in self.events if e["seq"] > seq]

    # --- Signalements citoyens ---------------------------------------------
    def add_report(self, bin_id: str, kind: str, message: str, client: str) -> str:
        if bin_id not in self.bins or kind not in REPORT_KINDS:
            return "invalid"
        now = time.time()
        with self._lock:
            if now - self._last_report.get(client, 0) < 30:
                return "rate"
            self._last_report[client] = now
        self.store.add_report(bin_id, now, kind, message.strip()[:280])
        self._rep_cache = (0.0, {})
        self._event("report", bin_id, report_kind=kind)
        return "ok"

    def _report_counts(self) -> dict[str, int]:
        t, cache = self._rep_cache
        if time.time() - t > 5:
            cache = self.store.report_counts(time.time() - 86400)
            self._rep_cache = (time.time(), cache)
        return cache

    # --- Lecture ----------------------------------------------------------
    def _status(self, fill, eta, age) -> str:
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
        reports = self._report_counts()
        out = []
        with self._lock:
            for b in self.bins.values():
                st = self._state.get(b.id)
                fill = st["fill_pct"] if st else None
                age = now - st["received"] if st else None
                eta = st["eta_h"] if st else None
                out.append({
                    "id": b.id, "name": b.name, "lat": b.lat, "lon": b.lon, "zone": b.zone,
                    "priority": b.priority, "window": b.window, "volume_l": b.volume_l,
                    "fill_pct": round(fill, 1) if fill is not None else None,
                    "liters": round(b.volume_l * fill / 100) if fill is not None else None,
                    "battery_v": st["battery_v"] if st else None,
                    "eta_h": round(eta, 1) if eta is not None else None,
                    "model": st["model"] if st else None,
                    "age_s": round(age) if age is not None else None,
                    "status": self._status(fill, eta, age),
                    "kind": b.kind,
                    "anomalies": [a["type"] for (bid, _), a in self.anomalies.items() if bid == b.id],
                    "reports": reports.get(b.id, 0),
                })
        return out

    def analytics(self) -> dict:
        hours = {h: [0.0, 0.0] for h in range(24)}
        bins_out, zones = [], defaultdict(lambda: {"fill": [], "rate": []})
        snap = {b["id"]: b for b in self.snapshot()}
        for bid, b in self.bins.items():
            series = self.store.series(bid, 500)
            acc, _ = hourly_profile(series)
            for h, (d, dt) in acc.items():
                hours[h][0] += d
                hours[h][1] += dt
            rate = mean_rate(series)
            valid, rej, spikes = self._stats[bid]
            rel = max(0.0, 100.0 * (1 - (rej + spikes) / max(1, valid + rej)))
            s = snap[bid]
            bins_out.append({"id": bid, "name": b.name, "zone": b.zone, "fill_pct": s["fill_pct"],
                             "rate_pph": round(rate, 2) if rate is not None else None,
                             "reliability": round(rel, 1), "spikes": spikes, "anomalies": s["anomalies"],
                             "lat": b.lat, "lon": b.lon})
            if s["fill_pct"] is not None:
                zones[b.zone]["fill"].append(s["fill_pct"])
            if rate is not None:
                zones[b.zone]["rate"].append(rate)
        avg = lambda xs: round(sum(xs) / len(xs), 2) if xs else None
        with self._lock:
            active = list(self.anomalies.values())
        return {
            "bins": bins_out,
            "hours": [round(hours[h][0] / hours[h][1], 2) if hours[h][1] > 0.2 else None for h in range(24)],
            "zones": [{"zone": z, "fill": avg(v["fill"]), "rate": avg(v["rate"])} for z, v in sorted(zones.items())],
            "anomalies": active,
            "reports": self.store.recent_reports(20),
        }
