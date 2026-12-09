"""Deployment behaviour: platform URLs, production guards, single-service frontend, sign-up limit."""

import pytest
from conftest import unique_email
from fastapi.testclient import TestClient

from firealerts.api import create_app
from firealerts.api.routers import auth as auth_routes
from firealerts.config import Settings, normalize_database_url, settings
from firealerts.security import check_production, exit_unless_production_ready


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("postgres://u:p@h:5432/db", "postgresql+psycopg://u:p@h:5432/db"),
        ("postgresql://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("postgresql+psycopg://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("sqlite:///./data/x.db", "sqlite:///./data/x.db"),
    ],
)
def test_database_url_is_normalised(raw, expected):
    assert normalize_database_url(raw) == expected


def test_public_url_from_railway_domain(monkeypatch):
    for name in ("APP_URL", "PUBLIC_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("RAILWAY_PUBLIC_DOMAIN", "firealerts-production.up.railway.app")
    s = Settings()
    assert s.app_url == s.public_url == "https://firealerts-production.up.railway.app"
    monkeypatch.setenv("APP_URL", "https://fire.example.com/")
    assert Settings().app_url == "https://fire.example.com"


def test_production_refuses_insecure_settings(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "secret_key", "dev-insecure-change-me")
    monkeypatch.setattr(settings, "database_url", "sqlite:////data/firealerts.db")
    with pytest.raises(RuntimeError) as exc:
        check_production()
    assert "SECRET_KEY" in str(exc.value) and "PostgreSQL" in str(exc.value)
    with pytest.raises(SystemExit) as stop:
        exit_unless_production_ready()
    assert "SECRET_KEY" in str(stop.value.code)
    monkeypatch.setattr(settings, "secret_key", "x" * 64)
    monkeypatch.setattr(settings, "database_url", "postgresql+psycopg://u:p@h/db")
    check_production()
    exit_unless_production_ready()


def test_security_headers(client):
    r = client.get("/api/health", headers={"x-forwarded-proto": "https"})
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "max-age" in r.headers["strict-transport-security"]


def test_serves_single_page_app(tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root></div>")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("nope")
    monkeypatch.setattr(settings, "static_dir", str(tmp_path))
    with TestClient(create_app()) as c:
        home = c.get("/")
        assert home.status_code == 200 and "id=root" in home.text and home.headers["cache-control"] == "no-cache"
        deep = c.get("/app/alerts/3")
        assert deep.status_code == 200 and "id=root" in deep.text
        assert "x-robots-tag" not in home.headers
        assert deep.headers["x-robots-tag"] == "noindex"
        assert c.head("/login").headers["x-robots-tag"] == "noindex"
        assert c.get("/index.html").headers["x-robots-tag"] == "noindex"
        assert "x-robots-tag" not in c.get("/favicon.svg").headers
        js = c.get("/assets/app-abc123.js")
        assert js.text == "console.log(1)" and "immutable" in js.headers["cache-control"]
        assert c.get("/favicon.svg").text == "<svg/>"
        assert c.head("/app/alerts").status_code == 200
        assert c.get("/assets/app-old999.js").status_code == 404
        assert "nope" not in c.get("/..%2Fsecret.txt").text
        assert c.get("/api/does-not-exist").status_code == 404
        assert c.get("/api/health").json()["status"] == "ok"
        assert c.get("/openapi.json").json()["info"]["title"] == "Firealerts API"


def test_registration_is_rate_limited_per_ip(client, monkeypatch):
    monkeypatch.setattr(settings, "register_limit_per_hour", 2)
    auth_routes._failures.clear()
    try:
        codes = [
            client.post("/api/auth/register", json={"email": unique_email("limit"), "password": "correct horse"}).status_code
            for _ in range(3)
        ]
        assert codes == [201, 201, 429]
    finally:
        auth_routes._failures.clear()
