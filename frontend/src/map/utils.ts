/* Shared map layers and helpers (OpenLayers styles via FireMap). Zoom levels are OpenLayers zooms (256 px tiles). */
import type { FeatureLike } from "ol/Feature";
import { Circle, Fill, Stroke, Style } from "ol/style";
import type { FeatureCollection } from "geojson";
import type { AssetListItem } from "../api/types";
import type { FireMap } from "./FireMap";

export const EMPTY_FC: FeatureCollection = { type: "FeatureCollection", features: [] };

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Styles are immutable and reused: one per distinct look, so thousands of points stay cheap to draw. */
const cache = new Map<string, Style>();
function cached(key: string, make: () => Style): Style {
  let s = cache.get(key);
  if (!s) {
    s = make();
    cache.set(key, s);
  }
  return s;
}

export function fillStyle(color: string, opacity: number): Style {
  return cached(`fill|${color}|${opacity}`, () => new Style({ fill: new Fill({ color: withAlpha(color, opacity) }) }));
}

export function lineStyle(color: string, width: number, opts: { dash?: number[]; opacity?: number } = {}): Style {
  return cached(`line|${color}|${width}|${opts.dash ?? ""}|${opts.opacity ?? 1}`, () => new Style({ stroke: new Stroke({ color: withAlpha(color, opts.opacity ?? 1), width, lineDash: opts.dash, lineCap: "round", lineJoin: "round" }) }));
}

export function circleStyle(radius: number, fill: string, stroke?: string, strokeWidth = 0): Style {
  return cached(`circle|${radius}|${fill}|${stroke}|${strokeWidth}`, () => new Style({ image: new Circle({ radius, fill: new Fill({ color: fill }), stroke: stroke && strokeWidth ? new Stroke({ color: stroke, width: strokeWidth }) : undefined }) }));
}

/** "#rrggbb" + opacity → "rgba(...)"; other colour strings pass through. */
export function withAlpha(color: string, opacity: number): string {
  if (opacity >= 1 || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`;
}

/** Linear interpolation over [stop, value] pairs. */
export function lerpStops(x: number, stops: [number, number][]): number {
  if (x <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, y1] = stops[i]!;
    const [x0, y0] = stops[i - 1]!;
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return stops[stops.length - 1]![1];
}

export const prop = (f: FeatureLike, k: string) => f.get(k) as unknown;

/** Asset polygons as a FeatureCollection (requires geometry). */
export function assetsToFC(items: AssetListItem[]): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: items
      .filter((a) => a.geometry)
      .map((a) => ({ type: "Feature", geometry: a.geometry!, properties: { id: a.id, name: a.name, kind: a.kind, open_alerts: a.open_alerts, danger: a.risk_today?.danger ?? "" } })),
  };
}

/** Standard asset layers: `${source}-fill` (clickable) and `${source}-line` (orange when the asset has open alerts). */
export function addAssetLayers(map: FireMap, source = "assets") {
  map.addVector(`${source}-fill`, { source, style: fillStyle("#5aa9ff", 0.08) });
  map.addVector(`${source}-line`, { source, style: (f) => lineStyle(Number(prop(f, "open_alerts") ?? 0) > 0 ? "#ff9a3c" : "#5aa9ff", 1.8) });
}

const AGE_STEPS: [number, string][] = [
  [12, "#b3263b"],
  [6, "#ff6a2b"],
  [1, "#ffb02b"],
  [-Infinity, "#fff3b0"],
];

/** Detection point: colour by age, size by FRP and zoom, white ring for geostationary pixels. */
export function detectionStyle(f: FeatureLike, zoom: number): Style {
  const frp = Number(prop(f, "frp") ?? 5) || 5;
  const age = Number(prop(f, "age_h") ?? 0);
  const geo = prop(f, "kind") === "geo";
  const small = lerpStops(frp, [[0, 2], [200, 5]]);
  const large = lerpStops(frp, [[0, 4], [200, 11]]);
  const r = Math.round(lerpStops(zoom, [[6, small], [13, large]]) * 2) / 2;
  const color = AGE_STEPS.find(([h]) => age >= h)![1];
  return circleStyle(r, color, geo ? "#ffffff" : "rgba(0,0,0,0.6)", geo ? 1 : 0.5);
}

/** Detections: heatmap when zoomed out, age-coloured points when zoomed in. Layers: `${source}-heat`, `${source}-pts`. */
export function addDetectionLayers(map: FireMap, source = "dets", opts: { heat?: boolean } = {}) {
  const heat = opts.heat !== false;
  if (heat) {
    map.addHeatmap(`${source}-heat`, {
      source,
      maxZoom: 8,
      gradient: ["rgba(0,0,0,0)", "#7a1f2b", "#e0442a", "#ff9f43", "#fff3b0"],
      radius: ["interpolate", ["linear"], ["zoom"], 1, 4, 8, 18],
      blur: ["interpolate", ["linear"], ["zoom"], 1, 6, 8, 16],
      weight: (p) => Math.min(1, Math.max(0.2, (Number(p.frp ?? 5) || 5) / 100)),
    });
  }
  const view = map.ol.getView();
  map.addVector(`${source}-pts`, { source, minZoom: heat ? 5.5 : undefined, style: (f, res) => detectionStyle(f, view.getZoomForResolution(res) ?? 6) });
}

export function annotateDetections<T extends FeatureCollection>(fc: T, now = Date.now()): T {
  for (const f of fc.features) {
    const p = f.properties as Record<string, unknown>;
    p.age_h = (now - new Date(String(p.acq_time)).getTime()) / 3.6e6;
    p.kind = /^(GOES|HIMAWARI|METEOSAT)/.test(String(p.source)) ? "geo" : "polar";
  }
  return fc;
}
