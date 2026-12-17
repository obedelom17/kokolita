from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Bin:
    id: str
    name: str
    lat: float
    lon: float
    volume_l: int
    height_cm: float
    zone: str = ""
    priority: int = 0                 # 0 normal, 1 marché, 2 hôpital
    window: tuple | None = None       # heures de collecte autorisées (début, fin), minuit géré
    kind: str = "waste"               # "waste" (bac) ou "water" (caniveau, citerne): jamais planifié en tournée


@dataclass(frozen=True)
class World:
    bins: dict
    depots: list
    fleet: list


@dataclass(frozen=True)
class Settings:
    mqtt_host: str = field(default_factory=lambda: os.getenv("MQTT_HOST", "localhost"))
    mqtt_port: int = field(default_factory=lambda: int(os.getenv("MQTT_PORT", "1883")))
    mqtt_user: str | None = field(default_factory=lambda: os.getenv("MQTT_USER"))
    mqtt_password: str | None = field(default_factory=lambda: os.getenv("MQTT_PASSWORD"))
    mqtt_tls: bool = field(default_factory=lambda: os.getenv("MQTT_TLS", "0") == "1")
    mqtt_ca: str | None = field(default_factory=lambda: os.getenv("MQTT_CA"))
    admin_key: str | None = field(default_factory=lambda: os.getenv("ADMIN_KEY") or None)
    whatsapp: str | None = field(default_factory=lambda: os.getenv("WHATSAPP_NUMBER") or None)
    sms: str | None = field(default_factory=lambda: os.getenv("SMS_NUMBER") or None)
    demo: bool = field(default_factory=lambda: os.getenv("DEMO", "0") == "1")
    topic_root: str = field(default_factory=lambda: os.getenv("MQTT_TOPIC_ROOT", "smartwaste"))
    db_path: Path = field(default_factory=lambda: Path(os.getenv("DB_PATH", ROOT / "data" / "smartwaste.db")))
    bins_file: Path = field(default_factory=lambda: Path(os.getenv("BINS_FILE", ROOT / "data" / "bins.json")))
    ntfy_topic: str | None = field(default_factory=lambda: os.getenv("NTFY_TOPIC"))
    osrm_url: str = field(default_factory=lambda: os.getenv("OSRM_URL", "https://router.project-osrm.org"))

    full_cm: float = 15.0
    collect_threshold: float = 75.0
    critical_threshold: float = 90.0
    eta_alert_hours: float = 8.0
    offline_after_s: int = 120

    # Hypothèses de coût, modifiables.
    speed_kmh: float = 24.0
    dump_min: float = 15.0            # durée du déchargement à la décharge
    demo_speed: float = 120.0         # démo: 1 s réelle = 2 min simulées
    landfill_name: str = "Décharge d'Aképé"
    landfill_lat: float = 6.2500      # position indicative, à vérifier
    landfill_lon: float = 1.2000
    service_min: float = 4.0
    fuel_l_per_100km: float = 32.0
    diesel_fcfa_per_l: float = 700.0
    co2_kg_per_l: float = 2.68

    @property
    def telemetry_topic(self) -> str:
        return f"{self.topic_root}/bins/+/telemetry"


def load_world(path: Path) -> World:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    bins = {}
    for b in raw["bins"]:
        w = b.get("window")
        bins[b["id"]] = Bin(**{**b, "window": tuple(w) if w else None})
    return World(bins, raw["depots"], raw["fleet"])
