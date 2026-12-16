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


# ---------- Rythmes saisonniers ----------
import time as _time


def hourly_profile(series: list[tuple[float, float]]):
    """Cumuls (variation, durée) par heure du jour et par jour de semaine, hors vidanges."""
    hours: dict[int, list[float]] = {}
    days: dict[int, list[float]] = {}
    for (t0, f0), (t1, f1) in zip(series, series[1:]):
        dt = (t1 - t0) / 3600.0
        d = f1 - f0
        if dt <= 0 or dt > 6 or d < -EMPTYING_DROP:
            continue
        tm = _time.gmtime((t0 + t1) / 2)
        a = hours.setdefault(tm.tm_hour, [0.0, 0.0]); a[0] += d; a[1] += dt
        b = days.setdefault(tm.tm_wday, [0.0, 0.0]); b[0] += d; b[1] += dt
    return hours, days


def mean_rate(series: list[tuple[float, float]]) -> float | None:
    hours, _ = hourly_profile(series)
    dt = sum(a[1] for a in hours.values())
    return sum(a[0] for a in hours.values()) / dt if dt > 0.5 else None


def hours_to_full_seasonal(series: list[tuple[float, float]]) -> float | None:
    """Prévision qui apprend le rythme de chaque heure (et le facteur du jour de semaine si assez de jours)."""
    hours, days = hourly_profile(series)
    rates = {h: a[0] / a[1] for h, a in hours.items() if a[1] >= 0.4}
    if len(rates) < 6:
        return None
    total_dt = sum(a[1] for a in hours.values())
    g = sum(a[0] for a in hours.values()) / total_dt
    if g < MIN_SLOPE:
        return None
    wfac = {}
    if len(days) >= 2:
        wfac = {w: (b[0] / b[1]) / g for w, b in days.items() if b[1] >= 3}
    fill, t, elapsed, step = series[-1][1], series[-1][0], 0.0, 1 / 6
    while elapsed < 96:
        tm = _time.gmtime(t)
        r = max(0.0, rates.get(tm.tm_hour, g) * wfac.get(tm.tm_wday, 1.0))
        fill += r * step
        t += step * 3600
        elapsed += step
        if fill >= 100:
            return elapsed
    return None
