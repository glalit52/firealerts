# The whole product in one image, one service, one URL (Railway or any container host):
#   https://<domain>/          React app (client-side routes fall back to index.html)
#   https://<domain>/api/...   REST API, called by the app on the same origin (no CORS, no proxy)
#   https://<domain>/docs      OpenAPI docs
# Background jobs (ingestion, alerting, forecasts, digests) run inside the same process.
# See docs/RAILWAY.md.

# ---- frontend -----------------------------------------------------------------
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Empty = same origin as the API (recommended).
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ---- API + static frontend ----------------------------------------------------
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    NUMBA_CACHE_DIR=/tmp/numba-cache \
    PORT=8000 \
    ENVIRONMENT=production \
    AUTH_REQUIRED=true \
    SCHEDULER_ENABLED=true \
    STATIC_DIR=/app/static \
    DATABASE_URL=sqlite:////data/firealerts.db \
    MODEL_PATH=/data/ignition_model.joblib
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/alembic.ini .
COPY backend/firealerts ./firealerts
COPY --from=web /web/dist ./static
# No VOLUME instruction: Railway rejects it. Attach a Railway volume at /data if you keep a model file.
RUN useradd --create-home --uid 10001 app && mkdir -p /data && chown app /data
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import os,urllib.request,sys; sys.exit(0 if urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/api/health', timeout=4).status == 200 else 1)"
# Shell form so $PORT (set by Railway) is expanded; exec so uvicorn receives SIGTERM.
CMD exec uvicorn firealerts.main:app --host 0.0.0.0 --port "$PORT" --proxy-headers --forwarded-allow-ips="*"
