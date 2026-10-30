# Authentication and access control

This document covers how people sign up and sign in, how the API and the web app decide who may see what, and
which settings control it. For API keys and request examples, see the [API guide](API.md).

## Model

```
User ──< Membership (role) >── Organization (plan)
  │
  └──< AuthToken  (kind = session | api, stored as SHA-256)
```

- A **user** belongs to one or more **organisations**. Each membership has a role:
  `viewer < member < admin < owner`.
- **Platform administrators** (`is_superuser`) can open the Admin area and act inside any organisation for
  support. They are set with `SUPERUSER_EMAILS` or `cli create-user --superuser`.
- Every request acts within **one organisation**: the `X-Org-Id` header if it is set, otherwise the user's first
  membership.

## Sign-up and sign-in flow

```
 /register ──POST /api/auth/register──▶ user + own organisation (owner) + session token
                                        └─▶ verification e-mail (link to /verify-email?token=…)
 /login    ──POST /api/auth/login─────▶ session token (30 days)
 app       ──Authorization: Bearer <token>, X-Org-Id: <org>──▶ every /api call
 sign out  ──POST /api/auth/logout────▶ token deleted server-side
```

| Endpoint | Auth | Purpose |
|---|---|---|
| `POST /api/auth/register` | public | Create an account. Joins an organisation when `invite_token` is given, otherwise creates one. Rate-limited per IP. |
| `POST /api/auth/login` | public | E-mail and password → `{token, user, memberships}`. 5 failures per e-mail and IP in 15 min → 429. |
| `POST /api/auth/logout` | bearer | Revoke the current session |
| `GET /api/me` | optional | Who am I: never returns 401, so clients use it to decide whether to show sign-in |
| `PATCH /api/me`, `POST /api/me/password`, `DELETE /api/me` | user | Profile, password change (signs out other sessions), account deletion |
| `POST /api/auth/verify-email` | public (token) | Confirm the e-mail address |
| `POST /api/auth/resend-verification` | user, may be unverified | Resend the confirmation e-mail |
| `POST /api/auth/forgot-password` | public | Always returns 202, so the response doesn't reveal which addresses have accounts |
| `POST /api/auth/reset-password` | public (token) | Set a new password, revoke all sessions and sign in |
| `GET /api/invites/{token}`, `POST /api/invites/{token}/accept` | public / user | Team invitations |
| `GET/POST/DELETE /api/keys` | user | Personal API keys (`fa_…`): the same bearer header, no expiry |

## What each role can do

| Area | Public | viewer | member | admin | owner | superuser |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `/api/health`, `/api/meta`, `/api/status`, `/api/sources` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Read fire data, forests, alerts, members, exports | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create or edit forests; acknowledge or resolve alerts | | | ✓ | ✓ | ✓ | ✓ |
| Connectors, notification rules, invites, org settings, audit log, manual ingest | | | | ✓ | ✓ | ✓ |
| Change roles, billing, delete the organisation | | | | | ✓ | ✓ |
| `/api/admin/*` (all organisations and users, plans) | | | | | | ✓ |

The server enforces this with FastAPI dependencies in [`backend/firealerts/auth.py`](../backend/firealerts/auth.py):
`require("member")`, `require_user`, `require_superuser`. The web app only hides what you cannot do. The API is
the source of truth.

Response codes: **401** means you are not signed in or the token is invalid or expired. **403** means you are
signed in but your role is too low, you are not a member of that organisation, or your e-mail is unverified while
verification is required. **402** means a plan limit was reached. **429** means too many attempts.

## Web app routes

Guards live in [`frontend/src/auth/guards.tsx`](../frontend/src/auth/guards.tsx) and are applied in
[`App.tsx`](../frontend/src/App.tsx).

| Route | Guard | Behaviour |
|---|---|---|
| `/` | none | Landing page. Shows **Open app** when signed in, **Sign in / Get started** otherwise. |
| `/login`, `/forgot-password` | `GuestOnly` | A signed-in user is sent to `?next=` (same-site paths only) or to `/app` |
| `/register` | inline | Same as `GuestOnly`, except while it shows the verification step after sign-up |
| `/reset-password`, `/verify-email`, `/invite/:token` | none | Work signed in or out |
| `/app/**` | `RequireApp` | Signed out → `/login?next=<where you were going>`, and you return there after signing in |
| `/app/admin` | `RequireApp` + `RequireSuperuser` | Non-administrators → `/app` |

Session state comes from [`AuthContext.tsx`](../frontend/src/auth/AuthContext.tsx). The token is kept in
`localStorage` and sent as a bearer header. Any 401 from the API clears it and shows a "session expired" notice.
Personal settings (profile, API keys) are hidden in anonymous mode, and action buttons check `can("member")` and
similar.

## Settings

| Variable | Default | Effect |
|---|---|---|
| `AUTH_REQUIRED` | `false` locally, `true` in Docker Compose and the root image | `false`: anonymous visitors act as owner of a built-in organisation (single-user self-hosting) |
| `REGISTRATION_OPEN` | `true` | `false`: sign-up needs an invite |
| `REQUIRE_EMAIL_VERIFICATION` | `false` | `true`: unverified users get 403 on every API call except verification |
| `REGISTER_LIMIT_PER_HOUR` | `10` | Sign-ups per client IP per hour, `0` = unlimited |
| `SUPERUSER_EMAILS` | empty | These users become platform administrators at sign-up and at every start |
| `SECRET_KEY` | dev key | Encrypts stored connector secrets. In production the app will not start without a real one. |

## Security properties

- Passwords are hashed with **scrypt** (N=2¹⁴, r=8, p=1, 16-byte salt) and compared in constant time.
- Session tokens, API keys, e-mail tokens and invites are 192–256-bit random values. Only their **SHA-256** is
  stored, so a database leak does not expose usable credentials.
- Sessions expire after 30 days. Logout, password change and password reset revoke them server-side, and expired
  tokens are purged by the worker.
- Verification links expire after 48 h, reset links after 2 h and invites after 14 days. Each can be used once.
- Brute-force limits cover login (per e-mail and IP), password reset and verification e-mails (per address), and
  sign-up (per IP).
- Connector credentials (Slack, Twilio, ...) are encrypted at rest with Fernet, using a key derived from
  `SECRET_KEY`.
- Every response carries `X-Content-Type-Options`, `X-Frame-Options: DENY` and `Referrer-Policy` headers, plus
  HSTS when served over HTTPS.
- Data is scoped to the organisation on every query. Cross-organisation access is covered by `test_org_isolation`.
- Organisation actions (invites, role changes, API keys, connectors, ...) are recorded in the audit log.

## Tests

- Backend: `tests/test_auth.py` covers sign-up, verification, login and logout, throttling, reset, roles, invites,
  API keys, organisation isolation and superusers. `tests/test_deploy.py` covers the sign-up limit and production
  guards.
- Frontend: `src/auth/guards.test.tsx` covers the protected, guest-only and admin routes and the `?next=` handling.
