"""Runtime settings, read from environment variables (see .env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    return [p.strip() for p in os.getenv(name, default).split(",") if p.strip()]


def normalize_database_url(url: str) -> str:
    """Hosting platforms (Railway, Heroku, Render...) hand out ``postgres://`` or ``postgresql://``
    URLs, which SQLAlchemy maps to psycopg2. We ship psycopg 3, so name that driver explicitly."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def _public_origin() -> str:
    """Public HTTPS origin: APP_URL, else the domain Railway assigns to the service."""
    explicit = os.getenv("APP_URL") or os.getenv("PUBLIC_URL")
    if explicit:
        return explicit.rstrip("/")
    domain = os.getenv("RAILWAY_PUBLIC_DOMAIN")
    return f"https://{domain}" if domain else ""


@dataclass
class Settings:
    # "live" uses real satellite/weather feeds, "demo" uses synthetic data, "auto"
    # tries live and falls back to demo when the feeds are unreachable.
    data_mode: str = field(default_factory=lambda: os.getenv("DATA_MODE", "auto").lower())
    database_url: str = field(
        default_factory=lambda: normalize_database_url(os.getenv("DATABASE_URL", "sqlite:///./data/firealerts.db"))
    )
    # "production" turns configuration mistakes (dev SECRET_KEY, SQLite) into startup errors.
    environment: str = field(default_factory=lambda: os.getenv("ENVIRONMENT", "development").lower())
    # Built frontend (index.html + assets/) to serve from the API process; empty = API only.
    static_dir: str = field(default_factory=lambda: os.getenv("STATIC_DIR", ""))
    poll_minutes: float = field(default_factory=lambda: float(os.getenv("POLL_MINUTES", "10")))
    # Detections are archived this long (fire history per asset, model training, exports).
    retention_hours: int = field(default_factory=lambda: int(os.getenv("RETENTION_HOURS", str(24 * 400))))
    # Run background jobs inside the API process (single-container installs). In production
    # run `python -m firealerts.worker` separately and set this to false.
    scheduler_enabled: bool = field(default_factory=lambda: _bool("SCHEDULER_ENABLED", True))
    risk_job_hours: float = field(default_factory=lambda: float(os.getenv("RISK_JOB_HOURS", "6")))
    vegetation_job_hours: float = field(default_factory=lambda: float(os.getenv("VEGETATION_JOB_HOURS", "24")))
    threat_check_minutes: float = field(default_factory=lambda: float(os.getenv("THREAT_CHECK_MINUTES", "30")))

    # Security / web
    secret_key: str = field(default_factory=lambda: os.getenv("SECRET_KEY", "dev-insecure-change-me"))
    cors_origins: list[str] = field(default_factory=lambda: _list("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000,http://localhost:8080"))
    app_url: str = field(default_factory=lambda: _public_origin() or "http://localhost:5173")
    superuser_emails: list[str] = field(default_factory=lambda: [e.lower() for e in _list("SUPERUSER_EMAILS", "")])
    require_email_verification: bool = field(default_factory=lambda: _bool("REQUIRE_EMAIL_VERIFICATION", False))
    default_plan: str = field(default_factory=lambda: os.getenv("DEFAULT_PLAN", "free"))

    # NASA FIRMS. Without a MAP_KEY the public global 24h CSV files are used.
    firms_map_key: str = field(default_factory=lambda: os.getenv("FIRMS_MAP_KEY", ""))
    firms_sources: list[str] = field(
        default_factory=lambda: _list("FIRMS_SOURCES", "VIIRS_NOAA20,VIIRS_NOAA21,VIIRS_SNPP,MODIS")
    )
    # Optional "west,south,east,north" to restrict ingestion to a region.
    region_bbox: str = field(default_factory=lambda: os.getenv("REGION_BBOX", ""))

    # Geostationary (GOES ABI Fire Detection & Characterization, every 10 minutes).
    goes_satellites: list[str] = field(
        default_factory=lambda: _list("GOES_SATELLITES", "goes19,goes18")
    )
    goes_enabled: bool = field(default_factory=lambda: _bool("GOES_ENABLED", True))

    # Himawari-9 (JAXA P-Tree WLF) and Meteosat (LSA SAF FRP-PIXEL) need free registrations.
    jaxa_ftp_user: str = field(default_factory=lambda: os.getenv("JAXA_FTP_USER", ""))
    jaxa_ftp_password: str = field(default_factory=lambda: os.getenv("JAXA_FTP_PASSWORD", ""))
    himawari_dir: str = field(default_factory=lambda: os.getenv("HIMAWARI_FTP_DIR", "/pub/himawari/L2/WLF/010/{yyyymm}/{dd}/{hh}/"))
    lsasaf_user: str = field(default_factory=lambda: os.getenv("LSASAF_USER", ""))
    lsasaf_password: str = field(default_factory=lambda: os.getenv("LSASAF_PASSWORD", ""))
    lsasaf_url: str = field(default_factory=lambda: os.getenv("LSASAF_URL", "https://datalsasaf.lsasvcs.ipma.pt/PRODUCTS/MSG/FRP-PIXEL/HDF5/{yyyy}/{mm}/{dd}/"))

    # Terrain-aware spread (AWS Terrain Tiles + ESA WorldCover)
    terrain_enabled: bool = field(default_factory=lambda: _bool("TERRAIN_ENABLED", True))

    # Accounts. AUTH_REQUIRED=false keeps single-user self-hosting login-free.
    auth_required: bool = field(default_factory=lambda: _bool("AUTH_REQUIRED", False))
    registration_open: bool = field(default_factory=lambda: _bool("REGISTRATION_OPEN", True))
    # Sign-ups allowed per client IP per hour (0 = unlimited).
    register_limit_per_hour: int = field(default_factory=lambda: int(os.getenv("REGISTER_LIMIT_PER_HOUR", "10")))

    # Ignition-risk model (train with: python -m firealerts.ml.train)
    model_path: str = field(default_factory=lambda: os.getenv("MODEL_PATH", "./data/ignition_model.joblib"))

    # Earth observation integrations (organisations can also add their own credentials as connectors)
    gee_service_account_json: str = field(default_factory=lambda: os.getenv("GEE_SERVICE_ACCOUNT_JSON", ""))
    gee_project: str = field(default_factory=lambda: os.getenv("GEE_PROJECT", ""))
    gfw_api_key: str = field(default_factory=lambda: os.getenv("GFW_API_KEY", ""))
    stac_api_url: str = field(default_factory=lambda: os.getenv("STAC_API_URL", "https://earth-search.aws.element84.com/v1"))
    sentinel2_max_cloud: float = field(default_factory=lambda: float(os.getenv("SENTINEL2_MAX_CLOUD", "40")))
    overpass_url: str = field(default_factory=lambda: os.getenv("OVERPASS_URL", "https://overpass-api.de/api/interpreter"))

    # Billing (Stripe). Without STRIPE_SECRET_KEY billing is disabled and plans are set by admins.
    stripe_secret_key: str = field(default_factory=lambda: os.getenv("STRIPE_SECRET_KEY", ""))
    stripe_webhook_secret: str = field(default_factory=lambda: os.getenv("STRIPE_WEBHOOK_SECRET", ""))
    stripe_price_pro: str = field(default_factory=lambda: os.getenv("STRIPE_PRICE_PRO", ""))
    stripe_price_enterprise: str = field(default_factory=lambda: os.getenv("STRIPE_PRICE_ENTERPRISE", ""))

    # Notifications
    sendgrid_api_key: str = field(default_factory=lambda: os.getenv("SENDGRID_API_KEY", ""))
    alert_webhook_url: str = field(default_factory=lambda: os.getenv("ALERT_WEBHOOK_URL", ""))
    telegram_bot_token: str = field(default_factory=lambda: os.getenv("TELEGRAM_BOT_TOKEN", ""))
    smtp_host: str = field(default_factory=lambda: os.getenv("SMTP_HOST", ""))
    smtp_port: int = field(default_factory=lambda: int(os.getenv("SMTP_PORT", "587")))
    smtp_user: str = field(default_factory=lambda: os.getenv("SMTP_USER", ""))
    smtp_password: str = field(default_factory=lambda: os.getenv("SMTP_PASSWORD", ""))
    smtp_from: str = field(default_factory=lambda: os.getenv("SMTP_FROM", "alerts@firealerts.local"))
    public_url: str = field(default_factory=lambda: os.getenv("PUBLIC_URL") or _public_origin() or "http://localhost:8000")  # API base URL

    http_timeout: float = field(default_factory=lambda: float(os.getenv("HTTP_TIMEOUT", "60")))

    @property
    def production(self) -> bool:
        return self.environment == "production"

    @property
    def bbox(self) -> tuple[float, float, float, float] | None:
        if not self.region_bbox:
            return None
        w, s, e, n = (float(v) for v in self.region_bbox.split(","))
        return w, s, e, n


settings = Settings()
