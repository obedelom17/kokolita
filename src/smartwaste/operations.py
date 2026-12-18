"""Opérations de collecte: horloge de simulation, camions en mission, décharge.

Une mission suit toujours le même scénario, comme dans la vraie vie:
dépôt -> bacs signalés (collecte) -> décharge (déchargement) -> retour au dépôt.
Un bac n'est vidé que quand son camion a fini de le collecter.
"""
from __future__ import annotations

import itertools
import threading
from typing import Callable

from .routing import haversine_km

STATES = ("to_stop", "service", "to_dump", "dump", "return", "done")


def _cum_m(coords: list) -> list[float]:
    out = [0.0]
    for a, b in zip(coords, coords[1:]):
        out.append(out[-1] + haversine_km((a[1], a[0]), (b[1], b[0])) * 1000)
    return out


class Mission:
    def __init__(self, mid: str, trip: dict, start_ts: float, speed_kmh: float, service_min: float,
                 dump_min: float, roads: bool):
        self.id, self.trip, self.start_ts = mid, trip, start_ts
        wps = trip["waypoints"]
        geom = trip.get("geometry") or wps
        cd = _cum_m(geom)
        wd, idx = [0.0], 0
        for w in wps[1:-1]:
            best = min(range(idx, len(geom)), key=lambda j: (geom[j][0] - w[0]) ** 2 + (geom[j][1] - w[1]) ** 2)
            idx = best
            wd.append(cd[best])
        wd.append(cd[-1])
        self.len = cd[-1] or 1.0
        v = speed_kmh / 3.6 / (1.0 if roads else 1.3)          # m/s simulés le long du tracé
        self.v = v
        n = len(trip["stops"])
        self.segs, t = [], start_ts
        for k in range(len(wps) - 1):
            dt = (wd[k + 1] - wd[k]) / v
            kind = "to_stop" if k < n else "to_dump" if k == n else "return"
            self.segs.append({"kind": kind, "d0": wd[k], "d1": wd[k + 1], "t0": t, "t1": t + dt,
                              "bin": trip["stops"][k]["id"] if k < n else None})
            t += dt
            if k < n:
                self.segs.append({"kind": "service", "d0": wd[k + 1], "d1": wd[k + 1], "t0": t, "t1": t + service_min * 60, "bin": trip["stops"][k]["id"]})
                t += service_min * 60
            elif k == n:
                self.segs.append({"kind": "dump", "d0": wd[k + 1], "d1": wd[k + 1], "t0": t, "t1": t + dump_min * 60, "bin": None})
                t += dump_min * 60
        self.end_ts = t
        self.stops = [{"id": s["id"], "name": s["name"], "liters": s["liters"], "fill_pct": s["fill_pct"], "done": False} for s in trip["stops"]]
        self.load_l = 0.0
        self.delivered_l = 0.0
        self.state, self.target, self.d, self.rate = "to_stop", trip["stops"][0]["name"], 0.0, 0.0
        self.dumped = False

    def update(self, now: float, empty: Callable[[str], None] | None, speed: float) -> None:
        for s in self.segs:
            if s["kind"] == "service" and now >= s["t1"]:
                st = next(x for x in self.stops if x["id"] == s["bin"])
                if not st["done"]:
                    st["done"] = True
                    self.load_l += st["liters"] * st["fill_pct"] / 100
                    if empty:
                        empty(st["id"])
            if s["kind"] == "dump" and now >= s["t1"] and not self.dumped:
                self.dumped, self.delivered_l, self.load_l = True, self.load_l, 0.0
        if now >= self.end_ts:
            self.state, self.target, self.d, self.rate = "done", "", self.len, 0.0
            return
        seg = next((s for s in self.segs if s["t0"] <= now < s["t1"]), self.segs[0])
        self.state = seg["kind"]
        moving = seg["kind"] in ("to_stop", "to_dump", "return")
        self.d = seg["d0"] + (now - seg["t0"]) * self.v if moving else seg["d0"]
        self.rate = self.v * speed if moving else 0.0
        if seg["kind"] in ("to_stop", "service"):
            self.target = next(x["name"] for x in self.stops if x["id"] == seg["bin"])
        else:
            self.target = ""

    def public(self) -> dict:
        t = self.trip
        return {"id": self.id, "truck_id": t["truck_id"], "truck_name": t["truck_name"], "capacity_l": t["capacity_l"],
                "state": self.state, "target": self.target, "d": round(self.d, 1), "len": round(self.len, 1),
                "rate": round(self.rate, 2), "load_l": round(self.load_l), "delivered_l": round(self.delivered_l),
                "stops": self.stops}


class Operations:
    def __init__(self, speed: float = 1.0, landfill: dict | None = None):
        self.speed, self.landfill = speed, landfill
        self.now = 0.0
        self.missions: dict[str, Mission] = {}
        self._ids = itertools.count(1)
        self.lock = threading.Lock()
        self.last_result: dict | None = None       # dernière tournée envoyée (pour réafficher après un rechargement)

    def hour(self) -> float:
        import time
        tm = time.gmtime(self.now or time.time())
        return tm.tm_hour + tm.tm_min / 60

    def busy_trucks(self) -> set[str]:
        return {m.trip["truck_id"] for m in self.missions.values() if m.state != "done"}

    def assigned_bins(self) -> set[str]:
        return {s["id"] for m in self.missions.values() if m.state != "done" for s in m.stops if not s["done"]}

    def dispatch(self, result: dict, now: float, speed_kmh: float, service_min: float, dump_min: float) -> None:
        with self.lock:
            for trip in result["trips"]:
                mid = f"m{next(self._ids)}"
                self.missions[mid] = Mission(mid, trip, now, speed_kmh, service_min, dump_min, bool(result.get("roads")))
                trip["mission_id"] = mid

    def advance(self, now: float, empty: Callable[[str], None] | None = None) -> None:
        with self.lock:
            self.now = now
            for m in list(self.missions.values()):
                m.update(now, empty, self.speed)
                if m.state == "done" and now - m.end_ts > 1800:
                    del self.missions[m.id]

    def snapshot(self, full: bool = False) -> dict:
        with self.lock:
            return {"last": self.last_result if full else None, "sim_ts": self.now, "speed": self.speed, "landfill": self.landfill,
                    "missions": [m.public() for m in self.missions.values()]}
