from __future__ import annotations

import csv
import io
import json
import logging
import secrets
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .collector import Collector
from .config import ROOT, Settings
from .report import build_pdf
from .roads import add_roads
from .routing import Point, plan
from .operations import Operations
from .simulator import Fleet

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
WARMUP_TICKS, WARMUP_SPEED = 110, 200.0


class ReportIn(BaseModel):
    bin_id: str
    kind: str
    message: str = Field("", max_length=280)


def smooth(rows, w: int = 5):
    """Médiane glissante: retire les échos parasites de la courbe d'historique."""
    if len(rows) < w:
        return rows
    h = w // 2
    return [(ts, sorted(r[1] for r in rows[max(0, i - h): i + h + 1])[len(rows[max(0, i - h): i + h + 1]) // 2]) for i, (ts, _v) in enumerate(rows)]


def create_app(settings: Settings | None = None, start_mqtt: bool = True) -> FastAPI:
    settings = settings or Settings()
    collector = Collector(settings)
    stop = threading.Event()
    landfill = {"id": "decharge", "name": settings.landfill_name, "lat": settings.landfill_lat, "lon": settings.landfill_lon}
    ops = Operations(speed=settings.demo_speed if settings.demo else 1.0, landfill=landfill)

    def feed_demo() -> None:
        fleet = Fleet(collector.bins, settings.full_cm, start_ts=time.time() - WARMUP_TICKS * WARMUP_SPEED)
        fleet.calibrate(WARMUP_TICKS, WARMUP_SPEED)

        def push(msgs):
            for bid, payload in msgs:
                collector.handle(f"{settings.topic_root}/bins/{bid}/telemetry", json.dumps(payload).encode())

        for _ in range(WARMUP_TICKS):            # historique de 6 h simulées dès le démarrage
            push(fleet.tick(1.0, WARMUP_SPEED))
        ops.advance(fleet.ts)
        while not stop.wait(1.0):                # 1 s réelle = demo_speed s simulées
            push(fleet.tick(1.0, ops.speed))
            ops.advance(fleet.ts, fleet.empty)   # un bac n'est vidé que par son camion

    def run_clock() -> None:                     # mode réel: horloge réelle, capteurs réels
        while not stop.wait(1.0):
            ops.advance(time.time())

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if settings.demo:
            threading.Thread(target=feed_demo, daemon=True, name="demo-feed").start()
        elif start_mqtt:
            collector.start()
            threading.Thread(target=run_clock, daemon=True, name="ops-clock").start()
        yield
        stop.set()
        collector.stop()

    app = FastAPI(title="Kòkòlita", version="0.2.0", lifespan=lifespan)
    app.state.collector = collector

    def compute_plan(threshold: float, start_hour: float, trucks: int | None, skip: frozenset = frozenset(), fleet: list | None = None):
        snap = [b for b in collector.snapshot() if b["fill_pct"] is not None]
        pts = [Point(b["id"], b["name"], b["lat"], b["lon"], b["liters"], b["fill_pct"], b["priority"],
                     tuple(b["window"]) if b["window"] else None, b["reports"] > 0) for b in snap]
        todo = [p for p in pts if p.id not in skip and (p.fill_pct >= threshold or (p.reported and p.fill_pct >= 40))]
        result = plan(collector.depots, fleet or collector.fleet, todo, pts, start_hour=start_hour, trucks=trucks,
                    speed_kmh=settings.speed_kmh, service_min=settings.service_min,
                    fuel_l_per_100km=settings.fuel_l_per_100km, fcfa_per_l=settings.diesel_fcfa_per_l,
                    co2_kg_per_l=settings.co2_kg_per_l)
        for trip in result["trips"]:      # dépôt -> bacs -> décharge -> dépôt
            d = trip["depot"]
            trip["waypoints"] = [[d["lon"], d["lat"]], *[[x["lon"], x["lat"]] for x in trip["stops"]], [landfill["lon"], landfill["lat"]], [d["lon"], d["lat"]]]
        return result

    @app.middleware("http")
    async def guard(request: Request, call_next):
        path, key = request.url.path, settings.admin_key
        sensitive = path.startswith("/api/route") or path.startswith("/api/analytics") or (path == "/api/reports" and request.method == "GET")
        if key and sensitive and not secrets.compare_digest(request.headers.get("x-api-key", ""), key):
            return Response("Clé agent requise", status_code=401)
        return await call_next(request)

    @app.get("/api/contact")
    def contact():
        return {"whatsapp": settings.whatsapp, "sms": settings.sms, "auth": bool(settings.admin_key)}

    @app.get("/api/bins")
    def bins():
        return {"depot": collector.depot, "depots": collector.depots, "fleet": collector.fleet, "landfill": landfill, "bins": collector.snapshot()}

    @app.get("/api/bins/{bin_id}/history")
    def history(bin_id: str, limit: int = Query(120, ge=2, le=1000)):
        if bin_id not in collector.bins:
            raise HTTPException(404, "Bac inconnu")
        return {"bin_id": bin_id, "points": smooth(collector.store.series(bin_id, limit))}

    @app.get("/api/histories")
    def histories(limit: int = Query(40, ge=2, le=600)):
        return {bid: smooth(collector.store.series(bid, limit)) for bid in collector.bins}

    @app.get("/api/route")
    def route(threshold: float = Query(settings.collect_threshold, ge=0, le=100),
              start_hour: float = Query(5.0, ge=0, lt=24), trucks: int = Query(0, ge=0, le=12), roads: int = Query(0, ge=0, le=1)):
        result = compute_plan(threshold, ops.hour() if ops.now else start_hour, trucks or None, frozenset(ops.assigned_bins()),
                              [t for t in collector.fleet if t["id"] not in ops.busy_trucks()] or None)
        return add_roads(settings.osrm_url, result) if roads else result

    @app.post("/api/dispatch")
    def dispatch(threshold: float = Query(settings.collect_threshold, ge=0, le=100), start_hour: float = Query(5.0), trucks: int = Query(0, ge=0, le=12), roads: int = Query(0, ge=0, le=1)):
        free = [t for t in collector.fleet if t["id"] not in ops.busy_trucks()]
        if not free:
            raise HTTPException(409, "Tous les camions sont déjà en tournée")
        result = compute_plan(threshold, ops.hour(), trucks or None, frozenset(ops.assigned_bins()), free)
        if not result["trips"]:
            return result
        result = add_roads(settings.osrm_url, result) if roads else result
        ops.dispatch(result, ops.now or time.time(), settings.speed_kmh, settings.service_min, settings.dump_min)
        ops.last_result = result
        return result

    @app.get("/api/missions")
    def missions(full: int = Query(0, ge=0, le=1)):
        return ops.snapshot(bool(full))

    @app.post("/api/sim")
    def sim(speed: float = Query(..., ge=1, le=900)):
        if settings.demo:
            ops.speed = speed
        return {"speed": ops.speed}

    @app.get("/api/feed")
    def feed(since: int = Query(0, ge=0)):
        return {"messages": collector.feed_since(since)}

    @app.get("/api/events")
    def events(since: int = Query(0, ge=0)):
        return {"events": collector.events_since(since)}

    @app.get("/api/analytics")
    def analytics():
        return collector.analytics()

    @app.get("/api/reports")
    def reports():
        return {"reports": collector.store.recent_reports(30)}

    @app.post("/api/reports")
    def post_report(body: ReportIn, request: Request):
        client = request.client.host if request.client else "?"
        res = collector.add_report(body.bin_id, body.kind, body.message, client)
        if res == "rate":
            raise HTTPException(429, "Un signalement toutes les 30 secondes")
        if res != "ok":
            raise HTTPException(422, "Signalement invalide")
        return {"ok": True}

    @app.get("/api/export/bins.geojson")
    def bins_geojson():
        feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [b["lon"], b["lat"]]},
                  "properties": {k: v for k, v in b.items() if k not in ("lat", "lon")}} for b in collector.snapshot()]
        return Response(json.dumps({"type": "FeatureCollection", "features": feats}, default=str), media_type="application/geo+json")

    @app.get("/api/export/bins.csv")
    def export_bins():
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["id", "nom", "zone", "remplissage_pct", "litres", "etat", "prevision_h", "batterie_v", "signalements_24h"])
        for b in collector.snapshot():
            w.writerow([b["id"], b["name"], b["zone"], b["fill_pct"], b["liters"], b["status"], b["eta_h"], b["battery_v"], b["reports"]])
        return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="kokolita-bacs.csv"'})

    @app.get("/api/export/readings.csv")
    def export_readings(hours: float = Query(24, gt=0, le=720)):
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["bac", "horodatage_unix", "distance_cm", "remplissage_pct", "batterie_v"])
        w.writerows(collector.store.all_readings(hours))
        return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="kokolita-mesures.csv"'})

    @app.get("/api/export/report.pdf")
    def export_pdf(threshold: float = Query(settings.collect_threshold, ge=0, le=100)):
        pdf = build_pdf(collector.snapshot(), compute_plan(threshold, 5.0, None), collector.analytics(), threshold)
        return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": 'attachment; filename="kokolita-rapport.pdf"'})

    @app.get("/api/meta")
    def meta():
        return {"mode": "demo" if settings.demo else "live", "mqtt_connected": collector.connected,
                "broker": f"{settings.mqtt_host}:{settings.mqtt_port}", "ntfy": bool(settings.ntfy_topic),
                "costs": {"fuel_l_per_100km": settings.fuel_l_per_100km, "fcfa_per_l": settings.diesel_fcfa_per_l, "co2_kg_per_l": settings.co2_kg_per_l}}

    @app.get("/api/health")
    def health():
        snap = collector.snapshot()
        return {"bins": len(snap), "reporting": sum(b["fill_pct"] is not None for b in snap)}

    app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
    return app


app = create_app()
