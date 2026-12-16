"""Simulateur de capteurs: même contrat que les ESP32.

Rythme quotidien (pointes le matin et le soir), pannes occasionnelles (capteur bloqué,
batterie qui chute, vidange sans camion) pour tester la détection d'anomalies.
`python -m smartwaste.simulator` publie sur MQTT; `python -m smartwaste demo` l'embarque.
"""
from __future__ import annotations

import argparse
import json
import math
import random
import time

from .config import Bin, Settings, load_world


def day_factor(hour: float) -> float:
    return 1.5 * (0.25 + 1.5 * math.exp(-(((hour - 8.5) / 2) ** 2)) + 1.2 * math.exp(-(((hour - 18.5) / 2.2) ** 2)))


class Fleet:
    def __init__(self, bins: dict[str, Bin], full_cm: float, seed: int | None = None, start_ts: float | None = None):
        self.bins, self.full_cm = bins, full_cm
        self.rng = random.Random(seed)
        self.rate = {b: self.rng.uniform(1.2, 4.5) for b in bins}
        self.fill = {b: self.rng.uniform(5, 85) for b in bins}
        self.battery = {b: self.rng.uniform(3.8, 4.1) for b in bins}
        self.weak = self.rng.choice(list(bins))
        self.battery[self.weak] = 3.85
        self.stuck: dict[str, tuple[int, float]] = {}
        self.ts = start_ts if start_ts is not None else time.time()

    def tick(self, interval: float, speed: float) -> list[tuple[str, dict]]:
        self.ts += interval * speed
        tm = time.gmtime(self.ts)
        hour = tm.tm_hour + tm.tm_min / 60
        out = []
        for bid, b in self.bins.items():
            self.fill[bid] += self.rate[bid] * interval * speed / 3600 * day_factor(hour) * self.rng.uniform(0.7, 1.3)
            if self.fill[bid] >= 100:                                   # passage du camion
                self.fill[bid] = self.rng.uniform(0, 4)
            if 30 < self.fill[bid] < 60 and self.rng.random() < 0.0015:  # vidange sans camion
                self.fill[bid] = self.rng.uniform(1, 4)
            usable = b.height_cm - self.full_cm
            distance = b.height_cm - self.fill[bid] / 100 * usable + self.rng.gauss(0, 0.8)
            if bid in self.stuck:                                       # capteur bloqué
                n, val = self.stuck[bid]
                distance = val
                if n <= 1:
                    del self.stuck[bid]
                else:
                    self.stuck[bid] = (n - 1, val)
            else:
                if not self.stuck and self.rng.random() < 0.002:
                    self.stuck[bid] = (14, round(distance, 1))
                if self.rng.random() < 0.02:                            # écho parasite
                    distance = self.rng.uniform(5, 40)
            self.battery[bid] = max(3.3, self.battery[bid] - (0.0012 if bid == self.weak else 0.00002))
            out.append((bid, {"distance_cm": round(max(distance, 2.0), 1), "battery_v": round(self.battery[bid], 2), "ts": round(self.ts)}))
        return out


def main() -> None:
    import paho.mqtt.client as mqtt

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--host", default=None)
    ap.add_argument("--port", type=int, default=None)
    ap.add_argument("--interval", type=float, default=2.0, help="secondes réelles entre deux mesures")
    ap.add_argument("--speed", type=float, default=600.0)
    ap.add_argument("--seed", type=int, default=None)
    args = ap.parse_args()

    s = Settings()
    world = load_world(s.bins_file)
    fleet = Fleet(world.bins, s.full_cm, args.seed)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="smartwaste-simulator")
    if s.mqtt_user:
        client.username_pw_set(s.mqtt_user, s.mqtt_password)
    client.connect(args.host or s.mqtt_host, args.port or s.mqtt_port)
    client.loop_start()
    print(f"Simulation de {len(world.bins)} capteurs, Ctrl+C pour arrêter.")
    try:
        while True:
            for bid, payload in fleet.tick(args.interval, args.speed):
                client.publish(f"{s.topic_root}/bins/{bid}/telemetry", json.dumps(payload), qos=1)
            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
