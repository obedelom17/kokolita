"""Tournées: affectation aux dépôts et camions, ordre de passage, horaires, coûts.

Méthode: plus proche dépôt, balayage angulaire pour répartir entre camions selon leur
capacité, plus proche voisin puis 2-opt pour l'ordre, priorités en premier (hôpitaux,
marchés), contrôle des fenêtres horaires. Distances à vol d'oiseau x 1,3.
"""
from __future__ import annotations

from dataclasses import dataclass
from itertools import count
from math import asin, atan2, cos, radians, sin, sqrt

DETOUR = 1.3
Coord = tuple[float, float]


@dataclass(frozen=True)
class Point:
    id: str
    name: str
    lat: float
    lon: float
    liters: float
    fill_pct: float
    priority: int = 0
    window: tuple | None = None
    reported: bool = False


def haversine_km(a: Coord, b: Coord) -> float:
    lat1, lon1, lat2, lon2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371.0088 * asin(sqrt(h))


def _d(a: Coord, b: Coord) -> float:
    return haversine_km(a, b) * DETOUR


def _xy(p: Point) -> Coord:
    return (p.lat, p.lon)


def _path_km(start: Coord, order: list[Point], end: Coord) -> float:
    path = [start, *map(_xy, order), end]
    return sum(_d(path[i], path[i + 1]) for i in range(len(path) - 1))


def _nearest_neighbour(start: Coord, points: list[Point]) -> list[Point]:
    left, order, cur = list(points), [], start
    while left:
        nxt = min(left, key=lambda p: _d(cur, _xy(p)))
        left.remove(nxt)
        order.append(nxt)
        cur = _xy(nxt)
    return order


def _two_opt(start: Coord, order: list[Point], end: Coord) -> list[Point]:
    best, improved = list(order), True
    while improved:
        improved = False
        for i in range(len(best) - 1):
            for j in range(i + 1, len(best)):
                cand = best[:i] + best[i:j + 1][::-1] + best[j + 1:]
                if _path_km(start, cand, end) < _path_km(start, best, end) - 1e-9:
                    best, improved = cand, True
    return best


def optimise(start: Coord, points: list[Point], end: Coord | None = None) -> list[Point]:
    end = end or start
    return _two_opt(start, _nearest_neighbour(start, points), end)


def tiered(depot: Coord, pts: list[Point]) -> list[Point]:
    """Les points prioritaires d'abord, puis les autres."""
    hi = optimise(depot, [p for p in pts if p.priority > 0])
    lo_start = _xy(hi[-1]) if hi else depot
    lo = optimise(lo_start, [p for p in pts if p.priority <= 0], depot)
    return hi + lo


def _in_window(hour: float, window: tuple | None) -> bool:
    if not window:
        return True
    a, b = window
    return a <= hour < b if a < b else (hour >= a or hour < b)


def _clock(minutes: float) -> str:
    m = int(round(minutes)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def _nearest_depot(depots: list[dict], p: Point) -> dict:
    return min(depots, key=lambda d: haversine_km((d["lat"], d["lon"]), _xy(p)))


def plan(depots: list[dict], fleet: list[dict], to_collect: list[Point], all_points: list[Point], *,
         start_hour: float = 5.0, trucks: int | None = None, speed_kmh: float = 24.0, service_min: float = 4.0,
         fuel_l_per_100km: float = 32.0, fcfa_per_l: float = 700.0, co2_kg_per_l: float = 2.68) -> dict:
    active = fleet[: trucks or len(fleet)] or fleet
    depot_ids = {t["depot"] for t in active}
    live_depots = [d for d in depots if d["id"] in depot_ids]

    by_depot: dict[str, list[Point]] = {d["id"]: [] for d in live_depots}
    for p in to_collect:
        by_depot[_nearest_depot(live_depots, p)["id"]].append(p)

    trips = []
    for d in live_depots:
        pts = by_depot[d["id"]]
        dpos = (d["lat"], d["lon"])
        mine = [t for t in active if t["depot"] == d["id"]]
        if not pts:
            continue
        pts.sort(key=lambda p: atan2(p.lat - dpos[0], p.lon - dpos[1]))
        rounds = count(1)
        free_at: dict[str, float] = {}
        slots = ((t, r) for r in rounds for t in mine)
        truck, rnd = next(slots)
        chunk: list[Point] = []
        load = 0.0
        groups = []
        for p in pts:
            if chunk and load + p.liters > truck["capacity_l"]:
                groups.append((truck, rnd, chunk))
                truck, rnd = next(slots)
                chunk, load = [], 0.0
            chunk.append(p)
            load += p.liters
        groups.append((truck, rnd, chunk))

        for truck, rnd, chunk in groups:
            order = tiered(dpos, chunk)
            t_start = t_min = free_at.get(truck["id"], start_hour * 60)
            cur, stops, late = dpos, [], 0
            for i, p in enumerate(order):
                t_min += _d(cur, _xy(p)) / speed_kmh * 60
                ok = _in_window((t_min / 60) % 24, p.window)
                late += not ok
                stops.append({"id": p.id, "name": p.name, "lat": p.lat, "lon": p.lon, "liters": round(p.liters),
                              "fill_pct": p.fill_pct, "priority": p.priority, "rank": i + 1,
                              "eta": _clock(t_min), "off_window": not ok})
                t_min += service_min
                cur = _xy(p)
            t_min += _d(cur, dpos) / speed_kmh * 60
            km = _path_km(dpos, order, dpos)
            free_at[truck["id"]] = t_min
            trips.append({"truck_id": truck["id"], "truck_name": truck["name"], "trip_no": rnd,
                          "capacity_l": truck["capacity_l"], "depot": d, "stops": stops,
                          "distance_km": round(km, 2), "load_l": round(sum(p.liters for p in order)),
                          "duration_min": round(t_min - t_start), "start": _clock(t_start), "off_window": late})

    total = round(sum(t["distance_km"] for t in trips), 2)
    fixed = 0.0
    if all_points:
        groups_fixed: dict[str, list[Point]] = {d["id"]: [] for d in live_depots}
        for p in all_points:
            groups_fixed[_nearest_depot(live_depots, p)["id"]].append(p)
        for d in live_depots:
            if groups_fixed[d["id"]]:
                fixed += _path_km((d["lat"], d["lon"]), optimise((d["lat"], d["lon"]), groups_fixed[d["id"]]), (d["lat"], d["lon"]))
    fixed = round(fixed, 2)
    saved = max(0.0, fixed - total)
    fuel_saved = saved * fuel_l_per_100km / 100
    return {
        "trips": trips, "total_km": total, "fixed_round_km": fixed,
        "saving_pct": round(saved / fixed * 100) if fixed else 0,
        "bins_collected": len(to_collect), "bins_total": len(all_points),
        "start_hour": start_hour, "off_window": sum(t["off_window"] for t in trips),
        "fuel_l": round(total * fuel_l_per_100km / 100, 1),
        "cost_fcfa": round(total * fuel_l_per_100km / 100 * fcfa_per_l),
        "impact": {
            "saved_km": round(saved, 1), "fuel_saved_l": round(fuel_saved, 1),
            "co2_saved_kg": round(fuel_saved * co2_kg_per_l, 1), "saved_fcfa": round(fuel_saved * fcfa_per_l),
            "annual_saved_fcfa": round(fuel_saved * fcfa_per_l * 365), "annual_co2_kg": round(fuel_saved * co2_kg_per_l * 365),
        },
        "depots": live_depots,
    }
