"""Conversion distance -> remplissage et prévision de saturation."""
from __future__ import annotations

from statistics import median

EMPTYING_DROP = 25.0   # chute de remplissage (points) interprétée comme une vidange
MIN_POINTS = 5
MIN_SLOPE = 0.05       # points de remplissage par heure en dessous desquels on ne prédit rien


def fill_pct(distance_cm: float, height_cm: float, full_cm: float) -> float:
    usable = height_cm - full_cm
    if usable <= 0:
        raise ValueError("height_cm doit dépasser full_cm")
    return max(0.0, min(100.0, (height_cm - distance_cm) / usable * 100.0))


def smooth(distances: list[float]) -> float:
    """Médiane glissante: écarte les échos parasites (un sac qui bouge, une mouche)."""
    return float(median(distances))


def hours_to_full(series: list[tuple[float, float]]) -> float | None:
    """Heures avant 100 %, par régression linéaire depuis la dernière vidange.

    series: [(timestamp_s, fill_pct)] triée par temps.
    """
    start = 0
    for i in range(1, len(series)):
        if series[i - 1][1] - series[i][1] > EMPTYING_DROP:
            start = i
    pts = series[start:]
    if len(pts) < MIN_POINTS:
        return None

    t0 = pts[0][0]
    xs = [(t - t0) / 3600.0 for t, _ in pts]
    ys = [y for _, y in pts]
    n = len(pts)
    mx, my = sum(xs) / n, sum(ys) / n
    var = sum((x - mx) ** 2 for x in xs)
    if var == 0:
        return None
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / var
    if slope < MIN_SLOPE:
        return None
    return max(0.0, (100.0 - ys[-1]) / slope)
