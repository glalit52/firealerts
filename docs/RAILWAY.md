# Deploying on Railway

Firealerts deploys to [Railway](https://railway.com) as **one service built from the root `Dockerfile`**, plus a
Railway PostgreSQL database:

```
                       ┌───────────────── firealerts (root Dockerfile) ─────────────────┐
                       │  uvicorn firealerts.main:app  on $PORT                         │
 browser ──HTTPS──▶    │    /, /login, /app/...   → React app (index.html fallback)     │
 https://<domain>      │    /assets/*             → JS/CSS, cached for a year           │
                       │    /api/*                → REST API (auth, forests, alerts...) │
                       │    /docs, /openapi.json  → API docs                            │
                       │  in-process scheduler    → ingestion, alerting, risk, digests  │
                       └──────────────────────────────┬─────────────────────────────────┘
                                                      │ DATABASE_URL
                                             ┌────────▼────────┐
                                             │ Postgres        │
                                             └─────────────────┘
```

The frontend is built with an empty `VITE_API_URL`, so the app calls `/api/...` on the origin it was loaded from.
The UI and the API share one domain: there is no CORS, no proxy and no second URL to configure.

| File | Purpose |
|---|---|
| [`Dockerfile`](../Dockerfile) | Stage 1 builds the React app. Stage 2 is the Python API, which serves that build from `/app/static`. |
| [`.railway/railway.ts`](../.railway/railway.ts) | Railway infrastructure-as-code: Dockerfile build, migrations before each deploy, health check on `/api/health`, one replica. Variables stay unmanaged (set them in Railway). |
| [`package.json`](../package.json) | Only Railway's `railway` SDK, which the CLI needs to read `railway.ts` |

## 1. Create the project

1. Push this repository to GitHub.
2. In Railway: **New Project → Deploy from GitHub repo**, then pick the repository, and name the service
   `fire-sense` (the name used in `.railway/railway.ts`). Then apply the service settings from the repo:

   ```bash
   npm install                # once: installs Railway's SDK for .railway/railway.ts
   railway link               # pick the project
   railway config plan        # preview: build, health check, pre-deploy migrate
   railway config apply
   ```

   Railway then builds the root `Dockerfile`. The first deploy fails until step 3 is done. This is expected: the app
   refuses to start in production without a database and a secret key.
3. In the same project: **+ Create → Database → PostgreSQL**.

## 2. Variables

Open the app service, then **Variables → Raw Editor**, and paste:

```env
DATABASE_URL=${{Postgres.DATABASE_URL}}
SECRET_KEY=<output of: openssl rand -hex 32>
SUPERUSER_EMAILS=you@example.com
```

Back up `SECRET_KEY`. It encrypts stored connector secrets and must never change.

Optional, once you have them:

```env
SENDGRID_API_KEY=...            # or SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASSWORD
SMTP_FROM=alerts@yourdomain.com
REQUIRE_EMAIL_VERIFICATION=true
FIRMS_MAP_KEY=...
```

Already handled for you:

- **`PORT`**: Railway injects it and the container listens on it.
- **`APP_URL`**: defaults to `https://$RAILWAY_PUBLIC_DOMAIN`. Set it only when you add a custom domain.
- **Database URL format**: Railway's `postgresql://` URL is rewritten to the psycopg 3 driver.
- **Image defaults**: `ENVIRONMENT=production`, `AUTH_REQUIRED=true`, `SCHEDULER_ENABLED=true`,
  `STATIC_DIR=/app/static`.

## 3. Domain and deploy

**Settings → Networking → Generate Domain**, then redeploy. Each deploy does the following:

1. Builds the image. The frontend and backend are built together, so they can't get out of sync.
2. Runs `python -m firealerts.cli migrate` (pre-deploy).
3. Starts the container and waits for `GET /api/health` → `200` before it switches traffic.

Open `https://<your-domain>/`. You get the landing page, and **Get started / Sign in** leads to the app.

## 4. First administrator

Sign up at `https://<your-domain>/register` with an e-mail listed in `SUPERUSER_EMAILS`. That account gets the
**Admin** area. Or use a shell:

```bash
railway ssh
python -m firealerts.cli create-user you@example.com --superuser --org "Fire Ops"
```

Set `REGISTRATION_OPEN=false` to make sign-up invitation-only.

## How the pieces connect

| Browser asks for | Served by | Auth |
|---|---|---|
| `/`, `/login`, `/register`, `/forgot-password` | `index.html`; React Router renders the page | Public. Signed-in users are redirected to `/app`. |
| `/app/...` (deep links and refreshes work) | `index.html` | Signed out → `/login?next=/app/...`, and you return there after signing in |
| `/assets/*.js`, `/assets/*.css` | built files | Public, `Cache-Control: immutable` |
| `/api/health`, `/api/meta` | API | Public |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/forgot-password` | API | Public, rate-limited |
| every other `/api/*` | API | `Authorization: Bearer <token>`, which the app sends automatically. 401 → back to sign-in, 403 → role too low. |
| `/api/<unknown>` | API | JSON `404`. Never falls back to the SPA. |

See [AUTH.md](AUTH.md) for the full sign-up and sign-in flow and the role matrix.

## Optional

| Need | How |
|---|---|
| Custom domain | **Settings → Networking → Custom Domain**, then set `APP_URL=https://your.domain` |
| Trained ignition model | Attach a volume at `/data` and set `RAILWAY_RUN_UID=0` (volumes are root-owned). Train with `railway ssh` and `python -m firealerts.ml.train …` |
| Stripe billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_ENTERPRISE`; webhook URL `https://<domain>/api/billing/webhook` |
| More than one replica | Background jobs must run exactly once. Set `SCHEDULER_ENABLED=false` on this service and add a second service from the same repo with the start command `python -m firealerts.worker` and the same variables (plus `APP_URL`). |
| Deploy from your machine | `npm i -g @railway/cli && railway login && railway link && railway up` |
| Backups | Enable backups on the Postgres service, or `pg_dump` against `DATABASE_PUBLIC_URL` |

## Test the image locally

```bash
docker build -t firealerts .
docker run --rm -p 8000:8000 \
  -e DATABASE_URL=postgresql://user:pass@host.docker.internal:5432/firealerts \
  -e SECRET_KEY=$(openssl rand -hex 32) -e DATA_MODE=demo \
  firealerts
open http://localhost:8000
```

## Changing deploy settings

Deploy settings live in [`.railway/railway.ts`](../.railway/railway.ts), not in the Railway dashboard. Edit the file,
preview the change with `railway config plan`, then apply it with `railway config apply`. Variables are deliberately
unmanaged (`variables: { managed: false }`), so `apply` never reads, changes or deletes `SECRET_KEY`, `DATABASE_URL`
or any other variable.

## Variable reference

All variables are listed in [`.env.example`](../.env.example).

| Variable | Default in the image | Notes |
|---|---|---|
| `DATABASE_URL` | none (must be set) | `${{Postgres.DATABASE_URL}}`. The app refuses SQLite in production. |
| `SECRET_KEY` | none (must be set) | At least 16 characters. The app refuses the development key in production. |
| `ENVIRONMENT` | `production` | `development` disables the startup checks |
| `AUTH_REQUIRED` | `true` | `false` turns off sign-in (single-user self-hosting only) |
| `REGISTRATION_OPEN` | `true` | `false` = invitation only |
| `REQUIRE_EMAIL_VERIFICATION` | `false` | Needs e-mail delivery configured |
| `REGISTER_LIMIT_PER_HOUR` | `10` | Sign-ups per client IP per hour, `0` = unlimited |
| `SUPERUSER_EMAILS` | empty | Comma-separated list of platform administrators |
| `APP_URL` | `https://$RAILWAY_PUBLIC_DOMAIN` | Used in e-mail and alert links |
| `SCHEDULER_ENABLED` | `true` | Background jobs in-process. Set to `false` only with a separate worker. |
| `STATIC_DIR` | `/app/static` | Built frontend; empty = API only |
| `PORT` | injected by Railway | |

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `refusing to start in production: SECRET_KEY …` | Set `SECRET_KEY` |
| `refusing to start in production: DATABASE_URL must point to PostgreSQL` | Add `DATABASE_URL=${{Postgres.DATABASE_URL}}` |
| Health check times out on the first deploy | Check the deploy logs. The first migration on an empty database can be slow; the timeout is 120 s. |
| Page loads but every action says "sign in required" | Expected when signed out. Sign up at `/register`. |
| Links in e-mails point to the wrong host | Set `APP_URL` |
| `PermissionError: /data/...` | A volume is mounted: set `RAILWAY_RUN_UID=0` |
| No new detections | Check the logs for `job ingest done`. If you scaled out, make sure exactly one worker is running. |
