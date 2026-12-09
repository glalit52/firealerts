"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse

from .. import __version__, auth, worker
from ..config import settings
from ..db import SessionLocal, init_db
from ..security import insecure_secret_key
from .routers import admin, alerts, assets, auth as auth_routes, billing, connectors, data, firedata, orgs, system

log = logging.getLogger("firealerts")

TAGS = [
    {"name": "system", "description": "Health, metadata, data sources and ingestion"},
    {"name": "auth", "description": "Sign-up, sign-in, e-mail verification, password reset, profile, API keys"},
    {"name": "organisation", "description": "Organisation settings, plan usage, members, invites, audit log"},
    {"name": "assets", "description": "Monitored forests and other assets: geometry, import, risk, vegetation, history, exposure"},
    {"name": "alerts", "description": "Alert inbox and lifecycle"},
    {"name": "integrations", "description": "Connectors (notification channels and data sources) and notification rules"},
    {"name": "fire data", "description": "Detections, incidents, spread forecasts, fire danger and ignition risk"},
    {"name": "data", "description": "Exports"},
    {"name": "admin", "description": "Platform administration (superusers)"},
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    init_db()
    with SessionLocal() as s:
        auth.bootstrap(s)
    if settings.auth_required and insecure_secret_key():
        log.warning("SECRET_KEY is not set: connector secrets are encrypted with a development key. Set SECRET_KEY in production.")
    app.state.client = httpx.AsyncClient(timeout=settings.http_timeout, follow_redirects=True, headers={"User-Agent": f"firealerts/{__version__}"})
    stop = asyncio.Event()
    task = asyncio.create_task(worker.run_forever(app.state.client, stop)) if settings.scheduler_enabled else None
    yield
    stop.set()
    if task:
        task.cancel()
    await app.state.client.aclose()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Firealerts API",
        version=__version__,
        description="Satellite wildfire detection, forecasting and alerting. Authenticate with `Authorization: Bearer <token or API key>`; select an organisation with `X-Org-Id`.",
        lifespan=lifespan,
        openapi_tags=TAGS,
    )
    app.add_middleware(GZipMiddleware, minimum_size=2048)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(set(settings.cors_origins) | {settings.app_url.rstrip("/")}),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if request.headers.get("x-forwarded-proto", request.url.scheme) == "https":
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    for r in (system, auth_routes, orgs, billing, assets, alerts, connectors, firedata, data, admin):
        app.include_router(r.router)
    if settings.static_dir:
        mount_frontend(app, Path(settings.static_dir))
    return app


def mount_frontend(app: FastAPI, root: Path) -> None:
    """Serve the built single-page app from the API process (one service on Railway).

    Fingerprinted files under assets/ are cached for a year; any other path that is not a
    file falls back to index.html so client-side routes (/app/alerts/3, /login...) work.
    """
    root = root.resolve()
    index = root / "index.html"
    if not index.is_file():
        log.warning("STATIC_DIR=%s has no index.html; not serving the frontend", root)
        return

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def spa(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        target = (root / path).resolve()
        if path and target.is_file() and target.is_relative_to(root):
            cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "public, max-age=3600"
            headers = {"Cache-Control": cache}
            if target == index:
                headers = {"Cache-Control": "no-cache", "X-Robots-Tag": "noindex"}
            return FileResponse(target, headers=headers)
        if path.startswith("assets/"):
            # A build file from an older deploy: a real 404 lets the open tab notice and reload.
            raise HTTPException(404, "Not Found")
        headers = {"Cache-Control": "no-cache"}
        if path:
            headers["X-Robots-Tag"] = "noindex"
        return FileResponse(index, headers=headers)
