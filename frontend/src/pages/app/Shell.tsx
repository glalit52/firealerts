import { Suspense, useEffect, useRef, useState } from "react";
import { storage } from "../../api/client";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { auth as authApi, alerts as alertsApi, orgs, system } from "../../api/endpoints";
import type { Status } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import {
  FlameLogo, IconBell, IconBuilding, IconChevronDown, IconDashboard, IconDatabase, IconKey, IconLogout, IconMap, IconMenu, IconPlug, IconPlus,
  IconShield, IconSidebar, IconTree, IconUser, IconUsers, IconX, IconCheck, IconSearch, IconHelp, IconVolume, IconVolumeX,
} from "../../components/Icons";
import { useToast } from "../../components/Toast";
import { Badge, Button, Input, Modal, Spinner } from "../../components/ui";
import { initials, timeAgo } from "../../lib/format";
import { CommandPalette } from "../../components/CommandPalette";
import { ShortcutsModal } from "../../components/ShortcutsModal";
import { isSoundAlertEnabled, setSoundAlertEnabled, testAlertChime, playAlertChime } from "../../lib/audio";

const NAV = [
  { to: "/app", label: "Overview", icon: IconDashboard, end: true },
  { to: "/app/map", label: "Live map", icon: IconMap },
  { to: "/app/assets", label: "Forests & assets", icon: IconTree },
  { to: "/app/alerts", label: "Alerts", icon: IconBell },
  { to: "/app/integrations", label: "Integrations", icon: IconPlug },
  { to: "/app/data", label: "Data", icon: IconDatabase },
];
const SETTINGS = [
  { to: "/app/settings/profile", label: "Profile", icon: IconUser, needsUser: true },
  { to: "/app/settings/organization", label: "Organisation", icon: IconBuilding },
  { to: "/app/settings/team", label: "Team", icon: IconUsers },
  { to: "/app/settings/api-keys", label: "API keys", icon: IconKey, needsUser: true },
];

function useClickOutside(open: boolean, close: () => void, cls: string) {
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.(`.${cls}`)) close();
    };
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open, close, cls]);
}

function OrgSwitcher() {
  const { me, switchOrg } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useClickOutside(open, () => setOpen(false), "org-switch");
  if (!me?.org) return null;
  const canSwitch = me.authenticated && me.memberships.length > 0;
  return (
    <div className="org-switch">
      <button className="org-btn" onClick={() => canSwitch && setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} disabled={!canSwitch}>
        <span className="org-mark">{initials(me.org.name)}</span>
        <span className="truncate">
          <span className="org-name truncate">{me.org.name}</span>
          <span className="org-plan">{me.org.limits?.label ?? me.org.plan} plan</span>
        </span>
        {canSwitch && <IconChevronDown />}
      </button>
      {open && (
        <div className="menu" role="menu" style={{ left: 0, right: "auto", minWidth: 260 }}>
          <div className="menu-label">Organisations</div>
          {me.memberships.map((m) => (
            <button
              key={m.org_id}
              role="menuitem"
              className="menu-item"
              onClick={async () => {
                setOpen(false);
                if (m.org_id !== me.org!.id) {
                  await switchOrg(m.org_id);
                  toast.success(`Switched to ${m.org_name}`);
                  navigate("/app");
                }
              }}
            >
              <span className="org-mark sm">{initials(m.org_name)}</span>
              <span className="grow truncate">{m.org_name}</span>
              <span className="tiny muted">{m.role}</span>
              {m.org_id === me.org!.id && <IconCheck size={14} className="ok-text" />}
            </button>
          ))}
          <div className="menu-sep" />
          <button
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              setCreating(true);
            }}
          >
            <IconPlus /> New organisation
          </button>
        </div>
      )}
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="New organisation"
        description="Organisations keep assets, alerts, integrations and team members separate. You'll be its owner."
        footer={
          <>
            <Button onClick={() => setCreating(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const o = await orgs.create(name.trim());
                  setCreating(false);
                  setName("");
                  await switchOrg(o.id);
                  toast.success(`Created ${o.name}`);
                  navigate("/app");
                } catch (err) {
                  toast.error(err);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Create organisation
            </Button>
          </>
        }
      >
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sierra Fire Brigade" autoFocus />
      </Modal>
    </div>
  );
}

function UserMenu() {
  const { me, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  useClickOutside(open, () => setOpen(false), "user-menu");
  if (!me?.authenticated || !me.user) {
    return (
      <div className="row">
        <Link className="btn sm ghost" to="/login">
          Sign in
        </Link>
        {me?.registration_open && (
          <Link className="btn sm primary hide-sm" to="/register">
            Create account
          </Link>
        )}
      </div>
    );
  }
  const u = me.user;
  return (
    <div className="user-menu">
      <button className="user-btn" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        <span className="avatar">{initials(u.name || u.email)}</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          <div style={{ padding: "8px 10px" }}>
            <div className="strong truncate">{u.name || u.email}</div>
            <div className="small muted truncate">{u.email}</div>
            <div className="mt-4">
              <Badge>{me.role}</Badge> {u.is_superuser && <Badge kind="accent">superuser</Badge>}
            </div>
          </div>
          <div className="menu-sep" />
          {SETTINGS.map((s) => (
            <button key={s.to} role="menuitem" className="menu-item" onClick={() => (setOpen(false), navigate(s.to))}>
              <s.icon /> {s.label}
            </button>
          ))}
          {u.is_superuser && (
            <button role="menuitem" className="menu-item" onClick={() => (setOpen(false), navigate("/app/admin"))}>
              <IconShield /> Platform admin
            </button>
          )}
          <div className="menu-sep" />
          <button
            role="menuitem"
            className="menu-item"
            onClick={async () => {
              setOpen(false);
              await signOut();
              navigate(me.auth_required ? "/login" : "/app");
            }}
          >
            <IconLogout /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function VerifyBanner() {
  const { me } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  if (!me?.authenticated || !me.user || me.user.email_verified || hidden) return null;
  return (
    <div className="banner warn" role="status">
      <span className="grow">
        Please confirm your e-mail address <b>{me.user.email}</b>
        {me.require_email_verification ? " to receive alerts and invite your team." : "."}{" "}
        {link && (
          <>
            Dev link: <a href={link}>{link}</a>
          </>
        )}
      </span>
      <Button
        size="sm"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await authApi.resendVerification();
            if (r.already_verified) toast.success("Your e-mail is already confirmed.");
            else toast.success(r.emailed ? "Confirmation e-mail sent." : "Confirmation link created (e-mail is not configured on this server).");
            if (r.dev_link) setLink(r.dev_link);
          } catch (err) {
            toast.error(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        Resend e-mail
      </Button>
      <button className="close-btn" aria-label="Dismiss" onClick={() => setHidden(true)}>
        <IconX size={14} />
      </button>
    </div>
  );
}

const COLLAPSED_KEY = "fa_nav_collapsed";

/** Desktop sidebar: full (icons + labels) or collapsed to icons. Remembered per browser; Ctrl/⌘+B toggles it. */
function useCollapsedNav() {
  const [collapsed, setCollapsed] = useState(() => storage.get(COLLAPSED_KEY) === "1");
  useEffect(() => storage.set(COLLAPSED_KEY, collapsed ? "1" : null), [collapsed]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return [collapsed, setCollapsed] as const;
}

export default function Shell() {
  const { me, epoch, sessionExpired, meta } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useCollapsedNav();
  const [openAlerts, setOpenAlerts] = useState<number | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(isSoundAlertEnabled);
  const prevAlertsRef = useRef<number | null>(null);
  const loc = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const toast = useToast();

  useEffect(() => setNavOpen(false), [loc.pathname]);

  // Global hotkeys (Cmd+K, ?, /, G+key navigation)
  useEffect(() => {
    let gPressed = false;
    let gTimer: ReturnType<typeof setTimeout> | null = null;

    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement)?.isContentEditable;

      // Cmd/Ctrl + K opens Command Palette everywhere
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }

      if (isInput) return;

      // '?' opens shortcuts modal
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      // '/' opens command palette
      if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setCmdOpen(true);
        return;
      }

      // Sequence: 'G' then key
      if (e.key.toLowerCase() === "g" && !e.ctrlKey && !e.metaKey) {
        gPressed = true;
        if (gTimer) clearTimeout(gTimer);
        gTimer = setTimeout(() => {
          gPressed = false;
        }, 1000);
        return;
      }

      if (gPressed) {
        gPressed = false;
        if (gTimer) clearTimeout(gTimer);
        const k = e.key.toLowerCase();
        if (k === "o") { e.preventDefault(); navigate("/app"); }
        else if (k === "m") { e.preventDefault(); navigate("/app/map"); }
        else if (k === "a") { e.preventDefault(); navigate("/app/assets"); }
        else if (k === "l") { e.preventDefault(); navigate("/app/alerts"); }
        else if (k === "i") { e.preventDefault(); navigate("/app/integrations"); }
        else if (k === "d") { e.preventDefault(); navigate("/app/data"); }
        else if (k === "s") { e.preventDefault(); navigate("/app/settings/profile"); }
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      if (gTimer) clearTimeout(gTimer);
    };
  }, [navigate]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      alertsApi
        .stats(30)
        .then((s) => {
          if (alive) {
            if (prevAlertsRef.current != null && s.open > prevAlertsRef.current) {
              playAlertChime();
            }
            prevAlertsRef.current = s.open;
            setOpenAlerts(s.open);
          }
        })
        .catch(() => undefined);
      system
        .status()
        .then((s) => alive && setStatus(s))
        .catch(() => undefined);
    };
    load();
    const t = setInterval(load, 60_000);
    const onFocus = () => load();
    window.addEventListener("fa:alerts-changed", onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener("fa:alerts-changed", onFocus);
    };
  }, [epoch]);

  useEffect(() => {
    const p = new URLSearchParams(loc.search).get("billing");
    if (p === "success") toast.success("Thanks! Your plan is being updated; it can take a few seconds to show.");
    if (p === "cancelled") toast.show("Checkout cancelled. Your plan hasn't changed.", "info");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mode = status?.active_mode || status?.data_mode || meta?.data_mode;
  const isMap = loc.pathname === "/app/map";

  return (
    <div className={`shell ${navOpen ? "nav-open" : ""} ${collapsed ? "nav-collapsed" : ""}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-brand">
          <Link to="/app" className="brand">
            <span className="logo">
              <FlameLogo size={20} />
            </span>
            <span className="nav-label">Firealerts</span>
          </Link>
          <button className="close-btn show-sm" onClick={() => setNavOpen(false)} aria-label="Close navigation">
            <IconX />
          </button>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} title={collapsed ? n.label : undefined}>
              <n.icon />
              <span className="nav-label grow">{n.label}</span>
              {n.to === "/app/alerts" && openAlerts ? <span className="nav-count">{openAlerts > 99 ? "99+" : openAlerts}</span> : null}
            </NavLink>
          ))}
          <div className="nav-section">
            <span className="nav-label">Settings</span>
          </div>
          {SETTINGS.filter((s) => !s.needsUser || me?.authenticated).map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} title={collapsed ? n.label : undefined}>
              <n.icon />
              <span className="nav-label grow">{n.label}</span>
            </NavLink>
          ))}
          {me?.user?.is_superuser && (
            <NavLink to="/app/admin" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} title={collapsed ? "Platform admin" : undefined}>
              <IconShield />
              <span className="nav-label grow">Platform admin</span>
            </NavLink>
          )}
        </nav>
        <div className="sidebar-foot">
          <button
            type="button"
            className="nav-item collapse-toggle hide-sm"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl/⌘ B)`}
          >
            <IconSidebar />
            <span className="nav-label grow">Collapse</span>
          </button>
          {status && (
            <div className="feed-status" title={collapsed ? `${mode === "live" ? "Live feeds" : mode === "demo" ? "Demo data" : "Feeds"} · synced ${timeAgo(status.runs[0]?.finished_at)}` : undefined}>
              <span className={`status-dot ${status.runs[0]?.errors?.length ? "warn" : "ok"}`} />
              <span className="nav-label grow">
                <span className="small">{mode === "live" ? "Live feeds" : mode === "demo" ? "Demo data" : "Feeds"}</span>
                <span className="tiny muted" style={{ display: "block" }}>
                  Synced {timeAgo(status.runs[0]?.finished_at)}
                </span>
              </span>
            </div>
          )}
          {!me?.authenticated && !me?.auth_required && <div className="nav-label tiny muted" style={{ padding: "8px 12px 0" }}>Single-user mode: no sign-in required.</div>}
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />
      <div className="main-col">
        <header className="topbar">
          <button className="btn icon ghost show-sm" onClick={() => setNavOpen(true)} aria-label="Open navigation">
            <IconMenu />
          </button>
          <OrgSwitcher />
          <button
            type="button"
            className="topbar-search-btn"
            onClick={() => setCmdOpen(true)}
            title="Quick search & command palette (⌘K or /)"
            aria-label="Quick search and commands"
          >
            <IconSearch size={14} />
            <span>Search forests, alerts, actions...</span>
            <span className="kbd-pill hide-sm">⌘K</span>
          </button>
          <div className="grow" />
          {mode && (
            <Badge kind={mode === "live" ? "live" : "warn"} title={mode === "demo" ? "Synthetic demo fires (DATA_MODE=demo or feeds unreachable)" : "Live satellite feeds"} dot>
              {mode === "live" ? "LIVE" : mode.toUpperCase()}
            </Badge>
          )}
          <button
            type="button"
            className={`topbar-btn ${soundEnabled ? "active" : ""}`}
            onClick={() => {
              const next = !soundEnabled;
              setSoundAlertEnabled(next);
              setSoundEnabled(next);
              if (next) testAlertChime();
              toast.show(next ? "Audible alert chime enabled" : "Audible alert chime muted", "info");
            }}
            title={soundEnabled ? "Audible alert chime active · Click to mute" : "Audible alert chime muted · Click to enable"}
            aria-label="Toggle alert chime"
          >
            {soundEnabled ? <IconVolume size={18} /> : <IconVolumeX size={18} />}
          </button>
          <Link to="/app/alerts?status=open" className="bell" aria-label={`Alerts${openAlerts ? `: ${openAlerts} open` : ""}`} title="Open alerts">
            <IconBell size={18} />
            {openAlerts ? <span className="bell-count">{openAlerts > 99 ? "99+" : openAlerts}</span> : null}
          </Link>
          <button
            type="button"
            className="topbar-btn hide-sm"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts guide (?)"
            aria-label="Keyboard shortcuts"
          >
            <IconHelp size={18} />
          </button>
          <UserMenu />
        </header>
        {sessionExpired && !me?.authenticated && (
          <div className="banner bad">
            <span className="grow">Your session has expired.</span>
            <Link className="btn sm" to={`/login?next=${encodeURIComponent(loc.pathname)}`}>
              Sign in again
            </Link>
          </div>
        )}
        <VerifyBanner />
        <main ref={mainRef} className={`main ${isMap ? "main-map" : ""}`} id="main">
          <Suspense
            fallback={
              <div className="page-loading">
                <Spinner size="lg" />
              </div>
            }
          >
            <Outlet key={epoch} />
          </Suspense>
        </main>
      </div>
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenShortcuts={() => {
          setCmdOpen(false);
          setShortcutsOpen(true);
        }}
        onToggleSidebar={() => setCollapsed((v) => !v)}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
