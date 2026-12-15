from __future__ import annotations

import json
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from .collector import Collector
from .config import ROOT, Settings
from .routing import Point, plan
from .simulator import Fleet

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")


def create_app(settings: Settings | None = None, start_mqtt: bool = True) -> FastAPI:
    settings = settings or Settings()
    collector = Collector(settings)

    stop = threading.Event()

    def feed_demo() -> None:
        fleet = Fleet(collector.bins, settings.full_cm)

        def push(msgs):
            for bid, payload in msgs:
                collector.handle(f"{settings.topic_root}/bins/{bid}/telemetry", json.dumps(payload).encode())

        for _ in range(40):            # préchauffage: historique immédiat pour les prévisions
            push(fleet.tick(1.0, 900.0))
        while not stop.wait(1.0):
            push(fleet.tick(1.0, 900.0))

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if settings.demo:
            threading.Thread(target=feed_demo, daemon=True, name="demo-feed").start()
        elif start_mqtt:
            collector.start()
        yield
        stop.set()
        collector.stop()

    app = FastAPI(title="Kokolita", version="0.1.0", lifespan=lifespan)
    app.state.collector = collector

    @app.get("/api/bins")
    def bins():
        return {"depot": collector.depot, "bins": collector.snapshot()}

    @app.get("/api/bins/{bin_id}/history")
    def history(bin_id: str, limit: int = Query(120, ge=2, le=1000)):
        if bin_id not in collector.bins:
            raise HTTPException(404, "Bac inconnu")
        return {"bin_id": bin_id, "points": collector.store.series(bin_id, limit)}

    @app.get("/api/route")
    def route(
        threshold: float = Query(settings.collect_threshold, ge=0, le=100),
        capacity: int = Query(settings.truck_capacity_l, ge=100),
    ):
        known = [b for b in collector.snapshot() if b["fill_pct"] is not None]
        pts = [Point(b["id"], b["name"], b["lat"], b["lon"], b["liters"], b["fill_pct"]) for b in known]
        todo = [p for p in pts if p.fill_pct >= threshold]
        depot = (collector.depot["lat"], collector.depot["lon"])
        return plan(depot, todo, pts, capacity)

    @app.get("/api/histories")
    def histories(limit: int = Query(40, ge=2, le=300)):
        return {bid: collector.store.series(bid, limit) for bid in collector.bins}

    @app.get("/api/feed")
    def feed(since: int = Query(0, ge=0)):
        return {"messages": collector.feed_since(since)}

    @app.get("/api/meta")
    def meta():
        return {"mode": "demo" if settings.demo else "live", "mqtt_connected": collector.connected,
                "broker": f"{settings.mqtt_host}:{settings.mqtt_port}"}

    @app.get("/api/health")
    def health():
        snap = collector.snapshot()
        return {"bins": len(snap), "reporting": sum(b["fill_pct"] is not None for b in snap)}

    app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
    return app


app = create_app()
