from smartwaste.operations import Operations


def _result():
    stops = [{"id": "a", "name": "A", "liters": 600, "fill_pct": 80}, {"id": "b", "name": "B", "liters": 400, "fill_pct": 90}]
    wps = [[1.20, 6.10], [1.21, 6.12], [1.22, 6.11], [1.25, 6.25], [1.20, 6.10]]      # dépôt, A, B, décharge, dépôt
    return {"roads": False, "trips": [{"truck_id": "t1", "truck_name": "Benne 1", "capacity_l": 4000, "stops": stops, "waypoints": wps}]}


def test_mission_follows_collect_dump_return_and_empties_after_service():
    ops, emptied, states = Operations(speed=60), [], []
    res = _result()
    ops.dispatch(res, 0.0, 24, 4, 15)
    m = next(iter(ops.missions.values()))
    for t in range(0, int(m.end_ts) + 60, 30):
        ops.advance(float(t), emptied.append)
        if not states or states[-1] != m.state:
            states.append(m.state)
    assert emptied == ["a", "b"]                                    # vidés dans l'ordre, jamais avant le passage du camion
    assert states == ["to_stop", "service", "to_stop", "service", "to_dump", "dump", "return", "done"]
    assert m.delivered_l == 600 * .8 + 400 * .9 and m.load_l == 0   # tout est déposé à la décharge
    assert ops.busy_trucks() == set()
