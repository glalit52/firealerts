/* OpenLayers map with a basemap / imagery-overlay switcher. */
import "ol/ol.css";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { storage } from "../api/client";
import { IconLayers } from "../components/Icons";
import { FireMap } from "./FireMap";
import { BASEMAPS, DEFAULT_BASEMAP, LABEL_LAYERS, imageryOverlays } from "./layers";

export interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  /** Sync position with the URL hash (#lat,lon,zoom). */
  hash?: boolean;
  onReady?: (map: FireMap) => void;
  children?: ReactNode;
  className?: string;
  /** Position of the layer switcher. */
  switcher?: "top-right" | "top-left" | false;
  ariaLabel?: string;
  interactive?: boolean;
}

function parseHash(): { center: [number, number]; zoom: number } | null {
  const parts = window.location.hash.slice(1).split(",").map(Number);
  if (parts.length === 3 && parts.every(Number.isFinite) && Math.abs(parts[0]!) <= 90 && Math.abs(parts[1]!) <= 180) {
    return { center: [parts[1]!, parts[0]!], zoom: parts[2]! };
  }
  return null;
}

export function MapView({ center = [-30, 5], zoom = 2.2, hash, onReady, children, className, switcher = "top-right", ariaLabel = "Map", interactive = true }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<FireMap | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const [basemap, setBasemap] = useState<string>(() => storage.get("fa_basemap") || DEFAULT_BASEMAP);
  const [overlays, setOverlays] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const fromHash = hash ? parseHash() : null;
    let map: FireMap;
    try {
      map = new FireMap({
        target: el.current,
        center: fromHash?.center ?? center,
        zoom: fromHash?.zoom ?? zoom,
        interactive,
        basemaps: BASEMAPS,
        overlays: imageryOverlays(),
        labels: LABEL_LAYERS,
      });
    } catch (err) {
      setFailed((err as Error).message || "The map could not be created in this browser.");
      return;
    }
    mapRef.current = map;
    if (hash) {
      map.onMoveEnd(() => {
        const [lon, lat] = map.getCenter();
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${lat.toFixed(4)},${lon.toFixed(4)},${map.getZoom().toFixed(1)}`);
      });
    }
    applyLayers(map, basemap, overlays);
    onReadyRef.current?.(map);
    return () => {
      map.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basemap & overlay visibility
  useEffect(() => {
    if (mapRef.current) applyLayers(mapRef.current, basemap, overlays);
    storage.set("fa_basemap", basemap);
  }, [basemap, overlays]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.(".layer-switcher")) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const overlayDefs = imageryOverlays();

  return (
    <div className={`map-box ${className ?? ""}`}>
      <div ref={el} style={{ position: "absolute", inset: 0 }} role="region" aria-label={ariaLabel} />
      {failed && (
        <div className="loading-block" style={{ position: "absolute", inset: 0, flexDirection: "column" }}>
          <b>Map unavailable</b>
          <span className="small">{failed}</span>
        </div>
      )}
      {switcher && (
        <div className="layer-switcher" style={switcher === "top-right" ? { top: 12, right: 12 } : { top: 12, left: 12 }}>
          <button className="btn icon map-overlay" style={{ background: "rgba(18,21,28,.92)" }} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Map layers" title="Map layers">
            <IconLayers />
          </button>
          {open && (
            <div className="panel map-overlay" style={switcher === "top-left" ? { left: 0, right: "auto" } : undefined} role="dialog" aria-label="Map layers">
              <div className="section-title" style={{ margin: 0 }}>
                Basemap
              </div>
              {BASEMAPS.map((b) => (
                <label key={b.id} className="opt">
                  <input type="radio" name="basemap" checked={basemap === b.id} onChange={() => setBasemap(b.id)} />
                  <span>
                    {b.label}
                    <small>{b.description}</small>
                  </span>
                </label>
              ))}
              <div className="section-title" style={{ margin: "6px 0 0" }}>
                Daily satellite imagery
              </div>
              {overlayDefs.map((o) => (
                <label key={o.id} className="opt">
                  <input type="checkbox" checked={overlays.includes(o.id)} onChange={(e) => setOverlays((xs) => (e.target.checked ? [...xs, o.id] : xs.filter((x) => x !== o.id)))} />
                  <span>
                    {o.label}
                    <small>{o.description} · zoom ≤ 9</small>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function applyLayers(map: FireMap, basemap: string, overlays: string[]) {
  const active = BASEMAPS.find((b) => b.id === basemap) ?? BASEMAPS[0]!;
  for (const b of BASEMAPS) map.setVisible(`base-${b.id}`, b.id === active.id);
  for (const l of LABEL_LAYERS) map.setVisible(`labels-${l.id}`, l.id === active.labels);
  for (const o of imageryOverlays()) map.setVisible(`overlay-${o.id}`, overlays.includes(o.id));
}
