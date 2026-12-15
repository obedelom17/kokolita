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
    assert len(bins) == 12 and all(b["status"] == "inconnu" for b in bins)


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
    assert len(h) == 12 and len(h["lome-001"]) == 3 and h["lome-002"] == []
