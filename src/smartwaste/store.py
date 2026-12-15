from __future__ import annotations

import sqlite3
import threading
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    bin_id      TEXT NOT NULL,
    ts          REAL NOT NULL,
    distance_cm REAL NOT NULL,
    fill_pct    REAL NOT NULL,
    battery_v   REAL
);
CREATE INDEX IF NOT EXISTS idx_readings_bin_ts ON readings (bin_id, ts);
"""


class Store:
    def __init__(self, path: Path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(str(path), check_same_thread=False)
        self._lock = threading.Lock()
        with self._lock:
            self._db.executescript(SCHEMA)

    def add(self, bin_id: str, ts: float, distance_cm: float, fill_pct: float, battery_v: float | None) -> None:
        with self._lock:
            self._db.execute(
                "INSERT INTO readings VALUES (?, ?, ?, ?, ?)",
                (bin_id, ts, distance_cm, fill_pct, battery_v),
            )
            self._db.commit()

    def series(self, bin_id: str, limit: int = 500) -> list[tuple[float, float]]:
        with self._lock:
            rows = self._db.execute(
                "SELECT ts, fill_pct FROM readings WHERE bin_id = ? ORDER BY ts DESC LIMIT ?",
                (bin_id, limit),
            ).fetchall()
        return rows[::-1]

    def close(self) -> None:
        with self._lock:
            self._db.close()
