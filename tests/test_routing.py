from smartwaste.routing import DETOUR, Point, _loop_km, _nearest_neighbour, haversine_km, optimise, plan

DEPOT = (6.2050, 1.2300)


def pt(i, lat, lon, liters=500.0):
    return Point(f"b{i}", f"Bac {i}", lat, lon, liters, 80.0)


POINTS = [
    pt(1, 6.1283, 1.2146), pt(2, 6.1355, 1.2880), pt(3, 6.1500, 1.2200),
    pt(4, 6.1755, 1.2135), pt(5, 6.2300, 1.2140), pt(6, 6.1845, 1.1880),
]


def test_haversine_known_distance():
    assert abs(haversine_km((0, 0), (0, 1)) - 111.2) < 0.5


def test_two_opt_never_worse_than_nearest_neighbour():
    nn = _nearest_neighbour(DEPOT, POINTS)
    assert _loop_km(DEPOT, optimise(DEPOT, POINTS)) <= _loop_km(DEPOT, nn) + 1e-9


def test_every_bin_visited_once():
    result = plan(DEPOT, POINTS, POINTS, capacity_l=10_000)
    ids = [s["id"] for t in result["trips"] for s in t["stops"]]
    assert sorted(ids) == sorted(p.id for p in POINTS)


def test_capacity_splits_trips():
    result = plan(DEPOT, POINTS, POINTS, capacity_l=1100)
    assert len(result["trips"]) == 3
    assert all(t["load_l"] <= 1100 for t in result["trips"])


def test_empty_plan():
    result = plan(DEPOT, [], POINTS, capacity_l=4000)
    assert result["trips"] == [] and result["total_km"] == 0


def test_selective_collection_saves_distance():
    result = plan(DEPOT, POINTS[:2], POINTS, capacity_l=4000)
    assert result["total_km"] < result["fixed_round_km"]
    assert result["saving_pct"] > 0


def test_detour_factor_applied():
    one = plan(DEPOT, [POINTS[0]], POINTS, capacity_l=4000)["total_km"]
    raw = 2 * haversine_km(DEPOT, (POINTS[0].lat, POINTS[0].lon))
    assert abs(one - raw * DETOUR) < 0.01
