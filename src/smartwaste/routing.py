"""Planification de tournées: plus proche voisin, amélioration 2-opt, découpage par capacité.

Les distances sont à vol d'oiseau multipliées par un facteur de détour urbain.
Pour des distances routières exactes, remplacer `_d` par un appel à un moteur
de routage (OSRM, Valhalla) sans toucher au reste.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from math import asin, cos, radians, sin, sqrt

DETOUR = 1.3


@dataclass(frozen=True)
class Point:
    id: str
    name: str
    lat: float
    lon: float
    liters: float
    fill_pct: float


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371.0088 * asin(sqrt(h))


def _d(a: tuple[float, float], b: tuple[float, float]) -> float:
    return haversine_km(a, b) * DETOUR


def _xy(p: Point) -> tuple[float, float]:
    return (p.lat, p.lon)


def _loop_km(depot: tuple[float, float], order: list[Point]) -> float:
    if not order:
        return 0.0
    path = [depot, *map(_xy, order), depot]
    return sum(_d(path[i], path[i + 1]) for i in range(len(path) - 1))


def _nearest_neighbour(depot: tuple[float, float], points: list[Point]) -> list[Point]:
    left, order, cur = list(points), [], depot
    while left:
        nxt = min(left, key=lambda p: _d(cur, _xy(p)))
        left.remove(nxt)
        order.append(nxt)
        cur = _xy(nxt)
    return order


def _two_opt(depot: tuple[float, float], order: list[Point]) -> list[Point]:
    best = list(order)
    improved = True
    while improved:
        improved = False
        for i in range(len(best) - 1):
            for j in range(i + 1, len(best)):
                cand = best[:i] + best[i:j + 1][::-1] + best[j + 1:]
                if _loop_km(depot, cand) < _loop_km(depot, best) - 1e-9:
                    best, improved = cand, True
    return best


def optimise(depot: tuple[float, float], points: list[Point]) -> list[Point]:
    return _two_opt(depot, _nearest_neighbour(depot, points))


def _split(order: list[Point], capacity_l: float) -> list[list[Point]]:
    trips, cur, load = [], [], 0.0
    for p in order:
        if cur and load + p.liters > capacity_l:
            trips.append(cur)
            cur, load = [], 0.0
        cur.append(p)
        load += p.liters
    if cur:
        trips.append(cur)
    return trips


def plan(depot: tuple[float, float], to_collect: list[Point], all_points: list[Point], capacity_l: float) -> dict:
    """Tournées pour les bacs à vider + comparaison avec une tournée fixe sur tous les bacs."""
    trips = []
    if to_collect:
        for chunk in _split(optimise(depot, to_collect), capacity_l):
            order = optimise(depot, chunk)
            trips.append({
                "stops": [asdict(p) | {"rank": i + 1} for i, p in enumerate(order)],
                "distance_km": round(_loop_km(depot, order), 2),
                "load_l": round(sum(p.liters for p in order)),
            })
    total = round(sum(t["distance_km"] for t in trips), 2)
    fixed = round(_loop_km(depot, optimise(depot, all_points)), 2) if all_points else 0.0
    saving = round((1 - total / fixed) * 100) if fixed else 0
    return {
        "depot": {"lat": depot[0], "lon": depot[1]},
        "trips": trips,
        "total_km": total,
        "fixed_round_km": fixed,
        "saving_pct": max(0, saving),
        "bins_collected": len(to_collect),
        "bins_total": len(all_points),
    }
