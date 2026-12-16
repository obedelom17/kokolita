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
CREATE TABLE IF NOT EXISTS reports (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    ts      REAL NOT NULL,
    bin_id  TEXT NOT NULL,
    kind    TEXT NOT NULL,
    message TEXT
);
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

    def add_report(self, bin_id: str, ts: float, kind: str, message: str) -> None:
        with self._lock:
            self._db.execute("INSERT INTO reports (ts, bin_id, kind, message) VALUES (?, ?, ?, ?)", (ts, bin_id, kind, message))
            self._db.commit()

    def report_counts(self, since: float) -> dict[str, int]:
        with self._lock:
            rows = self._db.execute("SELECT bin_id, COUNT(*) FROM reports WHERE ts >= ? GROUP BY bin_id", (since,)).fetchall()
        return dict(rows)

    def recent_reports(self, limit: int = 30) -> list[dict]:
        with self._lock:
            rows = self._db.execute("SELECT ts, bin_id, kind, message FROM reports ORDER BY ts DESC LIMIT ?", (limit,)).fetchall()
        return [{"ts": r[0], "bin_id": r[1], "kind": r[2], "message": r[3]} for r in rows]

    def all_readings(self, hours: float) -> list[tuple]:
        with self._lock:
            top = self._db.execute("SELECT MAX(ts) FROM readings").fetchone()[0]
            if top is None:
                return []
            return self._db.execute(
                "SELECT bin_id, ts, distance_cm, fill_pct, battery_v FROM readings WHERE ts >= ? ORDER BY ts, bin_id",
                (top - hours * 3600,)).fetchall()

    def close(self) -> None:
        with self._lock:
            self._db.close()
