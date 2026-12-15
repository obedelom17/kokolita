"""Simulateur de capteurs: publie sur MQTT selon le même contrat que les ESP32.

Sert à développer et démontrer la chaîne complète avant l'arrivée des vrais capteurs.
`--speed 600` fait avancer le temps simulé 600 fois plus vite que le temps réel.
"""
from __future__ import annotations

import argparse
import json
import random
import time

import paho.mqtt.client as mqtt

from .config import Settings, load_bins


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--host", default=None)
    ap.add_argument("--port", type=int, default=None)
    ap.add_argument("--interval", type=float, default=2.0, help="secondes réelles entre deux mesures")
    ap.add_argument("--speed", type=float, default=600.0, help="facteur d'accélération du temps simulé")
    ap.add_argument("--seed", type=int, default=None)
    args = ap.parse_args()

    s = Settings()
    rng = random.Random(args.seed)
    bins, _ = load_bins(s.bins_file)

    # Rythme de remplissage propre à chaque bac (points de remplissage par heure simulée).
    rate = {b: rng.uniform(1.2, 4.5) for b in bins}
    fill = {b: rng.uniform(5, 85) for b in bins}
    battery = {b: rng.uniform(3.7, 4.1) for b in bins}

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="smartwaste-simulator")
    if s.mqtt_user:
        client.username_pw_set(s.mqtt_user, s.mqtt_password)
    client.connect(args.host or s.mqtt_host, args.port or s.mqtt_port)
    client.loop_start()

    sim_ts = time.time()
    print(f"Simulation de {len(bins)} capteurs, Ctrl+C pour arrêter.")
    try:
        while True:
            sim_ts += args.interval * args.speed
            for bid, b in bins.items():
                fill[bid] += rate[bid] * args.interval * args.speed / 3600 * rng.uniform(0.7, 1.3)
                if fill[bid] >= 100:                       # passage du camion
                    fill[bid] = rng.uniform(0, 4)
                usable = b.height_cm - s.full_cm
                distance = b.height_cm - fill[bid] / 100 * usable + rng.gauss(0, 0.8)
                if rng.random() < 0.02:                    # écho parasite occasionnel
                    distance = rng.uniform(5, 40)
                battery[bid] -= 0.00002
                client.publish(
                    f"{s.topic_root}/bins/{bid}/telemetry",
                    json.dumps({"distance_cm": round(max(distance, 2.0), 1),
                                "battery_v": round(battery[bid], 2),
                                "ts": round(sim_ts)}),
                    qos=1,
                )
            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
