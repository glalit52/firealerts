/* Global command palette & quick search (Cmd+K / Ctrl+K). */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { alerts as alertsApi, assets as assetsApi, data as dataApi, system } from "../api/endpoints";
import type { Alert, AssetListItem } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import {
  IconBell, IconBuilding, IconDashboard, IconDatabase, IconDownload,
  IconFlame, IconHelp, IconKey, IconMap, IconPlug, IconPlus, IconSearch,
  IconShield, IconSidebar, IconTree, IconUser, IconUsers, IconVolume, IconVolumeX,
} from "./Icons";
import { useToast } from "./Toast";
import { Badge, DangerPill, SeverityChip } from "./ui";
import { fmtHa } from "../lib/format";
import { isSoundAlertEnabled, setSoundAlertEnabled, testAlertChime } from "../lib/audio";

interface Item {
  id: string;
  category: "Navigation" | "Forests & Assets" | "Alerts" | "Actions";
  title: string;
  sub?: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  shortcut?: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onOpenShortcuts,
  onToggleSidebar,
}: {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts?: () => void;
  onToggleSidebar?: () => void;
}) {
  const { me, can } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [assets, setAssets] = useState<AssetListItem[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [soundOn, setSoundOn] = useState(isSoundAlertEnabled);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load assets and recent alerts when opened
  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIndex(0);
      return;
    }
    assetsApi.list(true).then(setAssets).catch(() => undefined);
    alertsApi.list({ limit: 15, days: 30 }).then((r) => setAlerts(r.items)).catch(() => undefined);
    setSoundOn(isSoundAlertEnabled());
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  // Construct items
  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();

    // 1. Navigation
    const navItems: Item[] = [
      { id: "nav-overview", category: "Navigation", title: "Overview", sub: "Mission control dashboard", icon: <IconDashboard size={16} />, shortcut: "G O", onSelect: () => navigate("/app") },
      { id: "nav-map", category: "Navigation", title: "Live map", sub: "Real-time fire detections & spread forecasts", icon: <IconMap size={16} />, shortcut: "G M", onSelect: () => navigate("/app/map") },
      { id: "nav-assets", category: "Navigation", title: "Forests & assets", sub: "Monitored perimeters, risk & vegetation", icon: <IconTree size={16} />, shortcut: "G A", onSelect: () => navigate("/app/assets") },
      { id: "nav-alerts", category: "Navigation", title: "Alerts inbox", sub: "Fire detection, threat ETA & risk notifications", icon: <IconBell size={16} />, shortcut: "G L", onSelect: () => navigate("/app/alerts") },
      { id: "nav-integrations", category: "Navigation", title: "Integrations & notifications", sub: "Slack, Teams, Discord, Webhooks, Twilio", icon: <IconPlug size={16} />, shortcut: "G I", onSelect: () => navigate("/app/integrations") },
      { id: "nav-data", category: "Navigation", title: "Data feeds & exports", sub: "Satellite feeds, FIRMS, GOES, Sentinel-2 catalogue", icon: <IconDatabase size={16} />, shortcut: "G D", onSelect: () => navigate("/app/data") },
    ];

    if (me?.authenticated) {
      navItems.push(
        { id: "nav-profile", category: "Navigation", title: "User profile", sub: "Account settings & credentials", icon: <IconUser size={16} />, onSelect: () => navigate("/app/settings/profile") },
        { id: "nav-org", category: "Navigation", title: "Organisation", sub: "Plan, usage & organisation profile", icon: <IconBuilding size={16} />, onSelect: () => navigate("/app/settings/organization") },
        { id: "nav-team", category: "Navigation", title: "Team members", sub: "Roles, invites & permissions", icon: <IconUsers size={16} />, onSelect: () => navigate("/app/settings/team") },
        { id: "nav-apikeys", category: "Navigation", title: "API keys", sub: "Programmatic access tokens", icon: <IconKey size={16} />, onSelect: () => navigate("/app/settings/api-keys") },
      );
    }
    if (me?.user?.is_superuser) {
      navItems.push({
        id: "nav-admin",
        category: "Navigation",
        title: "Platform admin",
        sub: "System status, organisations & users",
        icon: <IconShield size={16} />,
        badge: <Badge kind="accent">Admin</Badge>,
        onSelect: () => navigate("/app/admin"),
      });
    }

    // 2. Forests & Assets
    const assetItems: Item[] = assets.map((a) => ({
      id: `asset-${a.id}`,
      category: "Forests & Assets",
      title: a.name,
      sub: `${a.kind} · ${fmtHa(a.area_ha)}${a.open_alerts ? ` · ${a.open_alerts} open alert${a.open_alerts === 1 ? "" : "s"}` : ""}`,
      icon: <IconTree size={16} />,
      badge: a.risk_today ? <DangerPill danger={a.risk_today.danger} /> : undefined,
      onSelect: () => navigate(`/app/assets/${a.id}`),
    }));

    // 3. Alerts
    const alertItems: Item[] = alerts.map((al) => ({
      id: `alert-${al.id}`,
      category: "Alerts",
      title: al.title,
      sub: `${al.type}${al.asset_name ? ` · ${al.asset_name}` : ""} · ${al.status}`,
      icon: <IconFlame size={16} />,
      badge: <SeverityChip severity={al.severity} />,
      onSelect: () => navigate(`/app/alerts/${al.id}`),
    }));

    // 4. Quick Actions
    const actionItems: Item[] = [
      {
        id: "action-sync",
        category: "Actions",
        title: "Sync satellites now",
        sub: "Fetch latest NASA FIRMS & geostationary detections",
        icon: <IconFlame size={16} />,
        onSelect: async () => {
          try {
            toast.show("Syncing satellite feeds...", "info");
            const r = await system.ingest();
            toast.success(`Sync finished: ${r.inserted} new detections.`);
            window.dispatchEvent(new Event("fa:alerts-changed"));
          } catch (err) {
            toast.error(err);
          }
        },
      },
    ];

    if (can("member")) {
      actionItems.push({
        id: "action-add-asset",
        category: "Actions",
        title: "Add forest / monitored asset",
        sub: "Draw on map or upload GeoJSON / KML / Shapefile",
        icon: <IconPlus size={16} />,
        onSelect: () => navigate("/app/assets?new=1"),
      });
    }

    actionItems.push(
      {
        id: "action-export-alerts",
        category: "Actions",
        title: "Export alerts CSV",
        sub: "Download recent alerts log as spreadsheet",
        icon: <IconDownload size={16} />,
        onSelect: () => {
          dataApi.exportAlerts(90).catch((e) => toast.error(e));
        },
      },
      {
        id: "action-toggle-sound",
        category: "Actions",
        title: soundOn ? "Mute alert audio chime" : "Enable alert audio chime",
        sub: soundOn ? "Silence mission-control audible alert chime" : "Play pleasant dual-tone chime on new fire alerts",
        icon: soundOn ? <IconVolumeX size={16} /> : <IconVolume size={16} />,
        badge: soundOn ? <Badge kind="ok">Active</Badge> : <Badge>Muted</Badge>,
        onSelect: () => {
          const next = !soundOn;
          setSoundAlertEnabled(next);
          setSoundOn(next);
          if (next) testAlertChime();
          toast.success(next ? "Alert chime enabled (sound preview played)" : "Alert chime muted");
        },
      },
      {
        id: "action-toggle-sidebar",
        category: "Actions",
        title: "Toggle sidebar collapse",
        sub: "Collapse or expand sidebar navigation",
        icon: <IconSidebar size={16} />,
        shortcut: "⌘ B",
        onSelect: () => onToggleSidebar?.(),
      },
      {
        id: "action-shortcuts",
        category: "Actions",
        title: "Keyboard shortcuts guide",
        sub: "View all quick keys and power-user shortcuts",
        icon: <IconHelp size={16} />,
        shortcut: "?",
        onSelect: () => onOpenShortcuts?.(),
      },
    );

    // Combine with search filtering
    const all = [...navItems, ...actionItems, ...assetItems, ...alertItems];
    if (!q) return all;

    return all.filter((item) =>
      item.title.toLowerCase().includes(q) ||
      (item.sub && item.sub.toLowerCase().includes(q)) ||
      item.category.toLowerCase().includes(q)
    );
  }, [query, me, can, assets, alerts, soundOn, navigate, toast, onToggleSidebar, onOpenShortcuts]);

  // Keep selected index within bounds
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keyboard navigation inside palette
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1 < items.length ? i + 1 : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 >= 0 ? i - 1 : Math.max(0, items.length - 1)));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const sel = items[selectedIndex];
        if (sel) {
          sel.onSelect();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, items, selectedIndex, onClose]);

  // Scroll active item into view
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, open]);

  if (!open) return null;

  // Group items by category
  const categories = ["Navigation", "Forests & Assets", "Alerts", "Actions"] as const;

  return (
    <div className="cmd-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command Palette">
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-header">
          <IconSearch size={18} className="cmd-search-icon" />
          <input
            ref={inputRef}
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, forest, alert, or page..."
            aria-label="Search command palette"
          />
          <kbd className="cmd-kbd">Esc</kbd>
        </div>

        <div className="cmd-list" ref={listRef} role="listbox">
          {items.length === 0 ? (
            <div className="cmd-empty">
              No matching results for &ldquo;{query}&rdquo;
            </div>
          ) : (
            categories.map((cat) => {
              const catItems = items.filter((it) => it.category === cat);
              if (catItems.length === 0) return null;
              return (
                <div key={cat} className="cmd-group">
                  <div className="cmd-group-title">{cat}</div>
                  {catItems.map((item) => {
                    const globalIdx = items.indexOf(item);
                    const isSelected = globalIdx === selectedIndex;
                    return (
                      <div
                        key={item.id}
                        data-index={globalIdx}
                        role="option"
                        aria-selected={isSelected}
                        className={`cmd-item ${isSelected ? "selected" : ""}`}
                        onMouseEnter={() => setSelectedIndex(globalIdx)}
                        onClick={() => {
                          item.onSelect();
                          onClose();
                        }}
                      >
                        <div className="cmd-item-icon">{item.icon}</div>
                        <div className="cmd-item-content">
                          <div className="cmd-item-title">{item.title}</div>
                          {item.sub && <div className="cmd-item-sub">{item.sub}</div>}
                        </div>
                        {item.badge && <div className="cmd-item-badge">{item.badge}</div>}
                        {item.shortcut && <kbd className="cmd-item-shortcut">{item.shortcut}</kbd>}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="cmd-footer">
          <span className="cmd-tip">
            <kbd className="cmd-mini-kbd">↑</kbd> <kbd className="cmd-mini-kbd">↓</kbd> to navigate
          </span>
          <span className="cmd-tip">
            <kbd className="cmd-mini-kbd">↵</kbd> to select
          </span>
          <span className="cmd-tip">
            <kbd className="cmd-mini-kbd">Esc</kbd> to exit
          </span>
        </div>
      </div>
    </div>
  );
}
