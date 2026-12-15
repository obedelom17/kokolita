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


@dataclass(frozen=True)
class Settings:
    mqtt_host: str = field(default_factory=lambda: os.getenv("MQTT_HOST", "localhost"))
    mqtt_port: int = field(default_factory=lambda: int(os.getenv("MQTT_PORT", "1883")))
    mqtt_user: str | None = field(default_factory=lambda: os.getenv("MQTT_USER"))
    mqtt_password: str | None = field(default_factory=lambda: os.getenv("MQTT_PASSWORD"))
    demo: bool = field(default_factory=lambda: os.getenv("DEMO", "0") == "1")
    topic_root: str = field(default_factory=lambda: os.getenv("MQTT_TOPIC_ROOT", "smartwaste"))
    db_path: Path = field(default_factory=lambda: Path(os.getenv("DB_PATH", ROOT / "data" / "smartwaste.db")))
    bins_file: Path = field(default_factory=lambda: Path(os.getenv("BINS_FILE", ROOT / "data" / "bins.json")))

    # Distance mesurée quand le bac est plein: le capteur est sous le couvercle,
    # les déchets ne montent jamais jusqu'à lui.
    full_cm: float = 15.0
    collect_threshold: float = 75.0
    critical_threshold: float = 90.0
    eta_alert_hours: float = 8.0
    truck_capacity_l: int = 4000
    offline_after_s: int = 120

    @property
    def telemetry_topic(self) -> str:
        return f"{self.topic_root}/bins/+/telemetry"


def load_bins(path: Path) -> tuple[dict[str, Bin], dict]:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    bins = {b["id"]: Bin(**b) for b in raw["bins"]}
    return bins, raw["depot"]
