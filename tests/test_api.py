import json
import time

import pytest
from fastapi.testclient import TestClient

from smartwaste.api import create_app
from smartwaste.config import Settings


@pytest.fixture
def client(tmp_path):
    settings = Settings(db_path=tmp_path / "t.db")
    with TestClient(create_app(settings, start_mqtt=False)) as c:
        yield c


def publish(client, bin_id, distance, ts=None):
    topic = f"smartwaste/bins/{bin_id}/telemetry"
    body = {"distance_cm": distance, "battery_v": 3.9}
    if ts:
        body["ts"] = ts
    return client.app.state.collector.handle(topic, json.dumps(body).encode())


def test_bins_listed_without_data(client):
    bins = client.get("/api/bins").json()["bins"]
    assert len(bins) == 14 and all(b["status"] == "inconnu" for b in bins)


def test_reading_updates_state(client):
    for _ in range(3):
        assert publish(client, "lome-001", 20)
    b = next(x for x in client.get("/api/bins").json()["bins"] if x["id"] == "lome-001")
    assert b["fill_pct"] > 90 and b["status"] == "critique"


def test_invalid_messages_rejected(client):
    c = client.app.state.collector
    assert not c.handle("smartwaste/bins/lome-001/telemetry", b"not json")
    assert not c.handle("smartwaste/bins/inconnu/telemetry", b'{"distance_cm": 50}')
    assert not publish(client, "lome-001", -3)
    assert not publish(client, "lome-001", 9000)


def test_route_selects_full_bins(client):
    now = time.time()
    for _ in range(3):
        publish(client, "lome-001", 20, now)
        publish(client, "lome-002", 120, now)
    route = client.get("/api/route?threshold=75").json()
    ids = [s["id"] for t in route["trips"] for s in t["stops"]]
    assert ids == ["lome-001"]


def test_history_404(client):
    assert client.get("/api/bins/zzz/history").status_code == 404


def test_feed_and_meta(client):
    publish(client, "lome-003", 60)
    publish(client, "lome-004", 70)
    msgs = client.get("/api/feed?since=0").json()["messages"]
    assert [m["bin_id"] for m in msgs] == ["lome-003", "lome-004"]
    assert client.get(f"/api/feed?since={msgs[0]['seq']}").json()["messages"][0]["bin_id"] == "lome-004"
    assert client.get("/api/meta").json()["mode"] == "live"
    assert client.get("/api/events?since=0").status_code == 200


def test_simulated_messages_are_accepted(client):
    from smartwaste.simulator import Fleet
    c = client.app.state.collector
    fleet = Fleet(c.bins, c.s.full_cm, seed=1)
    for bid, payload in fleet.tick(1.0, 600.0):
        assert c.handle(f"smartwaste/bins/{bid}/telemetry", json.dumps(payload).encode())


def test_histories(client):
    for d in (60, 55, 50):
        publish(client, "lome-001", d)
    h = client.get("/api/histories?limit=10").json()
    assert len(h) == 14 and len(h["lome-001"]) == 3 and h["lome-002"] == []


def test_critical_event_and_anomaly(client):
    for _ in range(3):
        publish(client, "lome-001", 20)
    kinds = [e["kind"] for e in client.get("/api/events?since=0").json()["events"]]
    assert "critical" in kinds


def test_stuck_sensor_and_battery_anomaly(client):
    c = client.app.state.collector
    for _ in range(12):
        c.handle("smartwaste/bins/lome-002/telemetry", json.dumps({"distance_cm": 70.0, "battery_v": 3.4}).encode())
    types = {a["type"] for a in client.get("/api/analytics").json()["anomalies"]}
    assert {"bloque", "batterie"} <= types


def test_reports_rate_limited(client):
    body = {"bin_id": "lome-003", "kind": "plein", "message": "debordement"}
    assert client.post("/api/reports", json=body).status_code == 200
    assert client.post("/api/reports", json=body).status_code == 429
    assert client.post("/api/reports", json={"bin_id": "zzz", "kind": "plein"}).status_code in (422, 429)
    b = next(x for x in client.get("/api/bins").json()["bins"] if x["id"] == "lome-003")
    assert b["reports"] == 1


def test_exports(client):
    for d in (60, 55, 50):
        publish(client, "lome-001", d)
    assert client.get("/api/export/bins.csv").text.startswith("id,nom")
    assert "lome-001" in client.get("/api/export/readings.csv").text
    pdf = client.get("/api/export/report.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_route_params(client):
    for d in (20, 20, 20):
        publish(client, "lome-001", d)
        publish(client, "lome-009", 20)
    r = client.get("/api/route?threshold=70&start_hour=23&trucks=2&roads=0").json()
    assert r["bins_collected"] == 2 and r["impact"]["saved_fcfa"] >= 0 and r["trips"][0]["truck_name"]


def test_geojson_export(client):
    r = client.get("/api/export/bins.geojson")
    j = r.json()
    assert r.status_code == 200 and j["type"] == "FeatureCollection" and len(j["features"]) == 14
    assert len(j["features"][0]["geometry"]["coordinates"]) == 2


def test_agent_key_protects_planning(tmp_path):
    s = Settings(db_path=tmp_path / "k.db", admin_key="s3cret")
    with TestClient(create_app(s, start_mqtt=False)) as c:
        assert c.get("/api/route").status_code == 401
        assert c.get("/api/bins").status_code == 200
        assert c.get("/api/route", headers={"x-api-key": "s3cret"}).status_code == 200
        assert c.get("/api/contact").json()["auth"] is True


def test_water_sensor_never_planned(client):
    publish(client, "eau-001", 20)     # canal presque plein
    publish(client, "lome-001", 20)    # bac presque plein
    snap = {b["id"]: b for b in client.get("/api/bins").json()["bins"]}
    assert snap["eau-001"]["kind"] == "water" and snap["lome-001"]["kind"] == "waste"
    stops = [s["bin_id"] if "bin_id" in s else s.get("id") for t in client.get("/api/route?threshold=10").json()["trips"] for s in t["stops"]]
    assert "eau-001" not in stops


def test_dispatch_empties_bins_only_after_truck(client):
    for b in ("lome-001", "lome-002"):
        publish(client, b, 14)                         # bacs presque pleins
    before = {b["id"]: b["fill_pct"] for b in client.get("/api/bins").json()["bins"]}
    r = client.post("/api/dispatch?threshold=70")
    assert r.status_code == 200 and r.json()["trips"][0]["mission_id"]
    wps = r.json()["trips"][0]["waypoints"]
    assert wps[-2][1] != wps[0][1] or wps[-2][0] != wps[0][0]      # la décharge est dans le parcours
    assert client.post("/api/dispatch?threshold=70&trucks=1").status_code in (200, 409)
    m = client.get("/api/missions").json()["missions"][0]
    assert m["state"] in ("to_stop", "service") and not any(s["done"] for s in m["stops"])
