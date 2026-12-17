"""Géométrie routière réelle via OSRM. Repli silencieux sur la ligne droite si le service est injoignable."""
from __future__ import annotations

import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor

_cache: dict[str, tuple] = {}


def road_route(base_url: str, coords: list[tuple[float, float]], timeout: float = 5.0):
    """coords: [(lon, lat), ...]. Retourne (geometry, km, minutes) ou None."""
    path = ";".join(f"{x:.6f},{y:.6f}" for x, y in coords)
    if path in _cache:
        return _cache[path]
    url = f"{base_url.rstrip('/')}/route/v1/driving/{path}?overview=full&geometries=geojson"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "kokolita-student-project"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.load(r)
        route = data["routes"][0]
        out = (route["geometry"]["coordinates"], route["distance"] / 1000.0, route["duration"] / 60.0)
    except Exception:
        return None
    _cache[path] = out
    return out


def add_roads(base_url: str, result: dict) -> dict:
    def one(trip):
        depot = trip["depot"]
        coords = [tuple(c) for c in trip["waypoints"]] if "waypoints" in trip else [(depot["lon"], depot["lat"]), *[(s["lon"], s["lat"]) for s in trip["stops"]], (depot["lon"], depot["lat"])]
        return road_route(base_url, coords)

    with ThreadPoolExecutor(max_workers=4) as pool:
        for trip, res in zip(result["trips"], pool.map(one, result["trips"])):
            if res:
                trip["geometry"], trip["road_km"], trip["road_min"] = res[0], round(res[1], 2), round(res[2])
    result["roads"] = bool(result["trips"]) and all("geometry" in t for t in result["trips"])
    return result
