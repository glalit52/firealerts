import { Link } from "react-router-dom";
import { system } from "../api/endpoints";
import type { PlanLimits } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import {
  FlameLogo, IconArrowRight, IconBell, IconCheck, IconClock, IconLeaf, IconPlug, IconSatellite, IconShield, IconTarget, IconTrendingUp, IconWind,
} from "../components/Icons";
import { useCheckout } from "../components/PlanLimitNotice";
import { fmtCompact, fmtNum, timeAgo } from "../lib/format";
import { useAsync, useDocumentTitle } from "../lib/useAsync";
import { isGeoSource } from "../lib/constants";
import "../styles/landing.css";

const PLAN_COPY: Record<string, { price: string; blurb: string; highlight?: boolean; extras: string[] }> = {
  free: { price: "$0", blurb: "For a single property or a pilot.", extras: ["Detection & threat alerts", "7-day fire-danger outlook", "E-mail, Slack & webhook alerts"] },
  pro: { price: "", blurb: "For forestry companies and fire brigades.", highlight: true, extras: ["Everything in Free", "Sentinel-2 vegetation & burn severity", "SMS, WhatsApp & PagerDuty", "API access & exports"] },
  enterprise: { price: "Custom", blurb: "For agencies and large landholders.", extras: ["Everything in Pro", "Unlimited assets & seats", "Earth Engine & GFW integrations", "SSO & dedicated support"] },
};

function limit(v: number | null, unit: string) {
  return v == null ? `Unlimited ${unit}` : `${fmtNum(v)} ${unit}`;
}

function HeroVisual() {
  return (
    <div className="hero-visual">
      <div className="hv-bar">
        <span className="hv-dot" style={{ background: "#ff5f57" }} />
        <span className="hv-dot" style={{ background: "#febc2e" }} />
        <span className="hv-dot" style={{ background: "#28c840" }} />
        <span className="hv-url">app.firealerts · Live map</span>
        <span className="hv-status-badge">
          <span className="pulse-dot" style={{ width: 6, height: 6 }} />
          LIVE 10-MIN SATELLITE SYNC
        </span>
      </div>
      <div className="hv-image-wrapper">
        <img
          src="/live-map-hero.jpg"
          alt="Firealerts Live Operations Map Console showing active wildfire hotspots, spread forecasts, and forest perimeters"
          className="hv-hero-img"
          width={1280}
          height={720}
          loading="eager"
        />
        <div className="hv-overlay-caption">
          <span className="hv-badge-threat">
            <span className="status-dot" style={{ background: "#ff4d5e" }} />
            Threat ETA ~4.8 h · P90 Perimeter Active
          </span>
          <span className="hv-badge-asset">
            Sierra Norte Forest · 4,120 ha
          </span>
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  {
    icon: IconSatellite,
    title: "Multi-satellite detection",
    body: "Geostationary GOES, Himawari and Meteosat every 10–15 minutes, fused with VIIRS 375 m and MODIS passes. Hotspots are clustered into incidents and ranked by a 0–100 priority score.",
    points: ["Detection-to-alert in minutes", "Per-sensor provenance", "Global coverage"],
  },
  {
    icon: IconWind,
    title: "Predictive spread & threat ETA",
    body: "A terrain-aware ensemble model (Canadian FBP, ESA WorldCover fuels, slope, hourly wind) forecasts P50/P90 perimeters for 1–72 h, and alerts you before the fire reaches your forest.",
    points: ["P50 / P90 perimeters", "Arrival-time & burn-probability maps", "What-if ignitions anywhere"],
  },
  {
    icon: IconTrendingUp,
    title: "Fire danger & ignition forecast",
    body: "The full Canadian Fire Weather Index System run 7 days ahead for every asset, plus a gradient-boosted ignition-probability model trained on the FIRMS archive.",
    points: ["Daily FWI & danger class", "ML ignition probability", "Risk alerts before bad days"],
  },
  {
    icon: IconLeaf,
    title: "Sentinel-2 vegetation & burn severity",
    body: "NDVI, NBR and NDMI time series for each forest from Copernicus Sentinel-2, index overlays on the map, and dNBR burn-severity mapping between any two scenes.",
    points: ["10–20 m resolution", "Burned-area history", "Forest-loss analytics (GFW / Earth Engine)"],
  },
];

export default function Landing() {
  useDocumentTitle("");
  const { me, meta } = useAuth();
  const status = useAsync(() => system.status(), []);
  const sources = useAsync(() => system.sources(), []);
  const { start, busy } = useCheckout();

  const geo = status.data ? Object.entries(status.data.by_source_24h).filter(([k]) => isGeoSource(k)).reduce((a, [, v]) => a + v, 0) : null;
  const sensors = status.data ? Object.keys(status.data.by_source_24h).length : null;
  const signedIn = !!me?.authenticated;
  const openDirect = !!me && !me.auth_required;
  const plans = Object.entries(meta?.plans ?? {}) as [string, PlanLimits][];
  const integrations = Object.values(meta?.connector_types ?? {});

  return (
    <div className="landing">
      <header className="lp-nav">
        <div className="lp-wrap row between">
          <Link to="/" className="brand">
            <span className="logo">
              <FlameLogo size={22} />
            </span>
            Firealerts
          </Link>
          <nav className="lp-links hide-sm" aria-label="Sections">
            <a href="#features">Product</a>
            <a href="#sources">Data</a>
            <a href="#integrations">Integrations</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <div className="row">
            {signedIn ? (
              <Link className="btn primary" to="/app">
                Open the app <IconArrowRight />
              </Link>
            ) : (
              <>
                <Link className="btn ghost" to="/login">
                  Sign in
                </Link>
                {openDirect ? (
                  <Link className="btn primary" to="/app">
                    Open the app
                  </Link>
                ) : (
                  <Link className="btn primary hide-xs" to="/register">
                    Start free
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-glow" />
        <div className="lp-wrap hero-grid">
          <div>
            <div className="eyebrow">
              <span className="pulse-dot" /> {status.data?.detections_24h ? `${fmtNum(status.data.detections_24h)} fire detections in the last 24 h` : "Live satellite fire monitoring"}
            </div>
            <h1>
              Satellite wildfire intelligence <span className="grad">for forests</span> and the people who protect them.
            </h1>
            <p className="lp-lead">
              Firealerts watches your land from orbit around the clock, forecasts where each fire will spread, and alerts your team — with an ETA — before it reaches what matters.
            </p>
            <div className="row wrap" style={{ gap: 10 }}>
              {signedIn || openDirect ? (
                <Link className="btn primary lg" to="/app">
                  Open the app <IconArrowRight />
                </Link>
              ) : null}
              {!signedIn && (
                <Link className={`btn lg ${openDirect ? "" : "primary"}`} to="/register">
                  Start monitoring free
                </Link>
              )}
              <a className="btn lg ghost" href="#features">
                See how it works
              </a>
            </div>
            <dl className="hero-stats">
              <div>
                <dt>Detections · 24 h</dt>
                <dd>{status.data ? fmtCompact(status.data.detections_24h) : "—"}</dd>
              </div>
              <div>
                <dt>Geostationary</dt>
                <dd>{geo != null ? fmtCompact(geo) : "—"}</dd>
              </div>
              <div>
                <dt>Active sensors</dt>
                <dd>{sensors ?? "—"}</dd>
              </div>
              <div>
                <dt>Latest pixel</dt>
                <dd>{status.data?.latest_detection ? timeAgo(status.data.latest_detection) : "—"}</dd>
              </div>
            </dl>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section className="lp-strip">
        <div className="lp-wrap strip-grid">
          {[
            [IconClock, "10-minute revisit", "from geostationary satellites"],
            [IconTarget, "375 m", "VIIRS fire pixels"],
            [IconShield, "72 h", "probabilistic spread horizon"],
            [IconBell, "Minutes", "from detection to your phone"],
          ].map(([I, a, b]) => {
            const Icon = I as typeof IconClock;
            return (
              <div key={String(a)} className="strip-item">
                <Icon size={18} />
                <div>
                  <b>{String(a)}</b>
                  <span>{String(b)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section id="features" className="lp-section">
        <div className="lp-wrap">
          <div className="section-head">
            <div className="kicker">Product</div>
            <h2>From first hotspot to burn-severity report</h2>
            <p>One platform for the whole fire season: detect, forecast, alert and assess — for every forest, plantation and protected area you manage.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="feature">
                <div className="feature-icon">
                  <f.icon size={20} />
                </div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <ul>
                  {f.points.map((p) => (
                    <li key={p}>
                      <IconCheck size={14} /> {p}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <div className="how">
            {[
              ["1", "Draw or upload your forests", "Polygons, KML/KMZ, GeoJSON or zipped Shapefiles. Set a buffer, threat radius and alert thresholds."],
              ["2", "We watch them from orbit", "Every new detection is checked against your assets; nearby fires get a spread forecast and an ETA."],
              ["3", "Your team gets the call", "Severity-routed alerts by e-mail, SMS, WhatsApp, Slack, Teams, PagerDuty or webhook — with a link to the live map."],
            ].map(([n, t, b]) => (
              <div key={n} className="how-step">
                <span className="how-n">{n}</span>
                <h3>{t}</h3>
                <p>{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="sources" className="lp-section alt">
        <div className="lp-wrap">
          <div className="section-head">
            <div className="kicker">Open data, fused</div>
            <h2>Built on the best public Earth-observation data</h2>
            <p>Every number in Firealerts is traceable to a public source. Live status below comes straight from our ingest pipeline.</p>
          </div>
          <div className="source-grid">
            {(sources.data?.sources ?? []).map((s) => (
              <a key={s.id} className="source-card" href={s.url} target="_blank" rel="noreferrer">
                <div className="row between">
                  <span className="chip">{s.kind}</span>
                  <span className={`status-dot ${s.status === "ok" ? "ok" : s.status === "error" ? "bad" : s.status === "available" ? "ok" : "idle"}`} title={s.status} />
                </div>
                <h3>{s.name}</h3>
                <div className="small muted">
                  {s.coverage} · {s.cadence}
                </div>
                {s.last_count ? <div className="tiny muted mt-4">{fmtNum(s.last_count)} detections in the last sync</div> : null}
              </a>
            ))}
            {sources.loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="source-card skeleton" style={{ height: 120 }} />)}
          </div>
        </div>
      </section>

      <section id="integrations" className="lp-section">
        <div className="lp-wrap integ">
          <div>
            <div className="kicker">Integrations</div>
            <h2>Alerts where your crews already are</h2>
            <p className="muted mt-8">Route alerts by asset, type and severity. Sign webhooks with HMAC, open incidents in PagerDuty, or pull everything over the REST API with an API key.</p>
            <Link to={signedIn || openDirect ? "/app/integrations" : "/register"} className="btn mt-16">
              <IconPlug /> Connect your channels
            </Link>
          </div>
          <div className="integ-grid">
            {integrations.map((c) => (
              <div key={c.label} className="integ-item">
                <span className="integ-logo">{c.label.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase()}</span>
                <span>
                  <b>{c.label}</b>
                  <span className="tiny muted" style={{ display: "block" }}>
                    {c.category === "data" ? "Data source" : "Notifications"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="lp-section alt">
        <div className="lp-wrap">
          <div className="section-head">
            <div className="kicker">Pricing</div>
            <h2>Start free. Scale to a whole landscape.</h2>
          </div>
          <div className="pricing-grid">
            {plans.map(([key, p]) => {
              const copy = PLAN_COPY[key] ?? { price: p.label, blurb: "", extras: [] };
              const canBuy = meta?.billing_enabled && signedIn && key !== "free" && me?.role === "owner" && me.org?.plan !== key;
              return (
                <div key={key} className={`price-card ${copy.highlight ? "hl" : ""}`}>
                  {copy.highlight && <span className="badge accent" style={{ alignSelf: "flex-start" }}>Most popular</span>}
                  <h3>{p.label}</h3>
                  {copy.price && <div className="price">{copy.price}</div>}
                  <p className="muted small">{copy.blurb}</p>
                  <ul>
                    <li><IconCheck size={14} /> {limit(p.assets, "monitored assets")}</li>
                    <li><IconCheck size={14} /> {p.max_asset_ha == null ? "Any asset size" : `Assets up to ${fmtNum(p.max_asset_ha)} ha`}</li>
                    <li><IconCheck size={14} /> {limit(p.members, "team members")}</li>
                    <li><IconCheck size={14} /> {limit(p.connectors, "integrations")}</li>
                    <li><IconCheck size={14} /> {p.forecast_members ?? 16}-member spread ensembles</li>
                    {copy.extras.map((x) => (
                      <li key={x}><IconCheck size={14} /> {x}</li>
                    ))}
                  </ul>
                  {canBuy ? (
                    <button className={`btn ${copy.highlight ? "primary" : ""} block`} disabled={busy === key} onClick={() => start(key)}>
                      Upgrade to {p.label}
                    </button>
                  ) : signedIn ? (
                    <Link className={`btn ${copy.highlight ? "primary" : ""} block`} to="/app/settings/organization">
                      {me?.org?.plan === key ? "Your current plan" : "Manage plan"}
                    </Link>
                  ) : (
                    <Link className={`btn ${copy.highlight ? "primary" : ""} block`} to="/register">
                      {key === "enterprise" ? "Get started" : key === "free" ? "Start free" : `Start with ${p.label}`}
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="lp-cta">
        <div className="lp-wrap cta-box">
          <div>
            <h2>Protect your forests this fire season.</h2>
            <p className="muted">Set up your first asset in under five minutes. No credit card required.</p>
          </div>
          <div className="row wrap">
            {!signedIn && (
              <Link className="btn primary lg" to="/register">
                Create free account
              </Link>
            )}
            {(signedIn || openDirect) && (
              <Link className="btn lg" to="/app">
                Open the app
              </Link>
            )}
          </div>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="foot-main-grid">
            <div className="foot-brand-col">
              <span className="brand">
                <span className="logo">
                  <FlameLogo size={20} />
                </span>
                Firealerts {meta?.version && <span className="faint tiny">v{meta.version}</span>}
              </span>
              <p>
                Satellite wildfire intelligence for forests and the teams who protect them. Multi-satellite detection, terrain-aware spread forecasts, Canadian FWI danger models, and emergency alert routing.
              </p>
              <div className="foot-status-capsule">
                <span className="pulse-dot" />
                <span>All satellite feeds operational (VIIRS · GOES · Himawari · Sentinel-2)</span>
              </div>
            </div>

            <div className="foot-col">
              <h4>Capabilities</h4>
              <ul>
                <li><Link to="/app/map">Live Wildfire Map</Link></li>
                <li><a href="#features">Spread & Threat ETA</a></li>
                <li><a href="#features">Canadian FWI Danger</a></li>
                <li><a href="#features">Sentinel-2 Analytics</a></li>
                <li><a href="#features">Ignition Forecasting</a></li>
                <li><a href="#features">Burn Severity dNBR</a></li>
              </ul>
            </div>

            <div className="foot-col">
              <h4>Data Feeds</h4>
              <ul>
                <li><a href="#sources">NASA FIRMS (VIIRS 375m)</a></li>
                <li><a href="#sources">NOAA GOES-East / West</a></li>
                <li><a href="#sources">JAXA Himawari-9</a></li>
                <li><a href="#sources">EUMETSAT Meteosat</a></li>
                <li><a href="#sources">ESA WorldCover Fuels</a></li>
                <li><a href="#sources">Copernicus Sentinel-2</a></li>
              </ul>
            </div>

            <div className="foot-col">
              <h4>Integrations</h4>
              <ul>
                <li><a href="#integrations">Slack Notifications</a></li>
                <li><a href="#integrations">Microsoft Teams</a></li>
                <li><a href="#integrations">PagerDuty Dispatch</a></li>
                <li><a href="#integrations">Twilio SMS & WhatsApp</a></li>
                <li><a href="#integrations">Discord Webhooks</a></li>
                <li><a href="#integrations">Signed Webhooks</a></li>
              </ul>
            </div>

            <div className="foot-col">
              <h4>Platform</h4>
              <ul>
                <li><Link to="/login">Console Sign In</Link></li>
                <li><Link to="/register">Create Free Account</Link></li>
                <li><a href="#pricing">Plans & Pricing</a></li>
                <li><a href="https://github.com/glalit52/firealerts" target="_blank" rel="noreferrer">OpenAPI & Docs</a></li>
                <li><Link to="/app">Dashboard</Link></li>
                <li><Link to="/app/data">Data Export</Link></li>
              </ul>
            </div>
          </div>

          <div className="foot-bottom">
            <div className="foot-bottom-row">
              <span>© {new Date().getFullYear()} Firealerts. All rights reserved.</span>
              <div className="foot-legal-links">
                <a href="#privacy">Privacy Policy</a>
                <a href="#terms">Terms of Service</a>
                <a href="#security">Security</a>
                <a href="#contact">Emergency Contact</a>
                <Link to="/login">Sign In</Link>
              </div>
            </div>
            <div className="foot-disclaimer">
              Forecasts are decision support, not operational fire-behaviour analyses. Satellite imagery and sensor data © NASA, NOAA, JAXA, EUMETSAT, ESA/Copernicus, OpenStreetMap contributors.
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
