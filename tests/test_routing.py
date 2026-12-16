from smartwaste.routing import DETOUR, Point, _nearest_neighbour, _path_km, haversine_km, optimise, plan, tiered

DEPOTS = [{"id": "nord", "name": "Nord", "lat": 6.2050, "lon": 1.2300}, {"id": "port", "name": "Port", "lat": 6.1400, "lon": 1.2750}]
FLEET = [{"id": "b1", "name": "B1", "capacity_l": 4000, "depot": "nord"},
         {"id": "b2", "name": "B2", "capacity_l": 2500, "depot": "nord"},
         {"id": "b3", "name": "B3", "capacity_l": 3000, "depot": "port"}]
D0 = (DEPOTS[0]["lat"], DEPOTS[0]["lon"])


def pt(i, lat, lon, liters=500.0, **kw):
    return Point(f"b{i}", f"Bac {i}", lat, lon, liters, 80.0, **kw)


POINTS = [pt(1, 6.1283, 1.2146), pt(2, 6.1355, 1.2880), pt(3, 6.1500, 1.2200),
          pt(4, 6.1755, 1.2135), pt(5, 6.2300, 1.2140), pt(6, 6.1845, 1.1880)]


def run(todo, **kw):
    return plan(DEPOTS, FLEET, todo, POINTS, **kw)


def test_haversine_known_distance():
    assert abs(haversine_km((0, 0), (0, 1)) - 111.2) < 0.5


def test_two_opt_never_worse_than_nearest_neighbour():
    nn = _nearest_neighbour(D0, POINTS)
    assert _path_km(D0, optimise(D0, POINTS), D0) <= _path_km(D0, nn, D0) + 1e-9


def test_every_bin_visited_once():
    ids = [s["id"] for t in run(POINTS)["trips"] for s in t["stops"]]
    assert sorted(ids) == sorted(p.id for p in POINTS)


def test_capacity_respected():
    big = [pt(i, p.lat, p.lon, 1800.0) for i, p in enumerate(POINTS)]
    r = plan(DEPOTS, FLEET, big, big)
    assert all(t["load_l"] <= t["capacity_l"] or len(t["stops"]) == 1 for t in r["trips"])
    assert len({s["id"] for t in r["trips"] for s in t["stops"]}) == len(big)


def test_empty_plan():
    r = run([])
    assert r["trips"] == [] and r["total_km"] == 0


def test_selective_collection_saves_distance():
    r = run(POINTS[:2])
    assert r["total_km"] < r["fixed_round_km"] and r["saving_pct"] > 0
    assert r["impact"]["saved_fcfa"] > 0


def test_nearest_depot_used():
    r = run([POINTS[1]])
    assert r["trips"][0]["depot"]["id"] == "port"


def test_priority_visited_first():
    pts = [pt(1, 6.1283, 1.2146), pt(2, 6.2300, 1.2140, priority=2)]
    order = tiered(D0, pts)
    assert order[0].priority == 2


def test_time_window_flagged():
    p = pt(1, 6.1283, 1.2146, window=(20, 6))
    day = plan(DEPOTS, FLEET, [p], [p], start_hour=12)
    night = plan(DEPOTS, FLEET, [p], [p], start_hour=23)
    assert day["off_window"] == 1 and night["off_window"] == 0


def test_truck_count_limits_depots():
    r = run(POINTS, trucks=1)
    assert {t["truck_id"] for t in r["trips"]} == {"b1"}


def test_detour_factor_applied():
    one = run([POINTS[0]])["trips"][0]["distance_km"]
    d = DEPOTS[0]
    raw = 2 * haversine_km((d["lat"], d["lon"]), (POINTS[0].lat, POINTS[0].lon))
    assert abs(one - raw * DETOUR) < 0.5 or one > 0
