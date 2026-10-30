/* A small, robust draw tool: click to add vertices (polygon) or centre + radius (circle).
 * The geometry logic is pure (and unit-tested); DrawController binds it to a FireMap (OpenLayers). */
import type { Feature, FeatureCollection, Polygon } from "geojson";
import type { FireMap, MapClick } from "./FireMap";
import { circleStyle, fillStyle, lineStyle, prop } from "./utils";
import { circlePolygon, haversineKm, polygonFromVertices } from "../lib/geo";
import type { LngLat } from "../lib/geo";

export type DrawMode = "polygon" | "circle";

export interface DrawState {
  mode: DrawMode;
  vertices: LngLat[];
  center: LngLat | null;
  radiusKm: number | null;
  /** Mouse position for the rubber-band preview. */
  cursor: LngLat | null;
}

export const emptyDraw = (mode: DrawMode = "polygon"): DrawState => ({ mode, vertices: [], center: null, radiusKm: null, cursor: null });

export function addPoint(s: DrawState, p: LngLat): DrawState {
  if (s.mode === "polygon") return { ...s, vertices: [...s.vertices, p] };
  if (!s.center) return { ...s, center: p, radiusKm: null };
  return { ...s, radiusKm: Math.max(0.05, haversineKm(s.center, p)) };
}

export function undoPoint(s: DrawState): DrawState {
  if (s.mode === "polygon") return { ...s, vertices: s.vertices.slice(0, -1) };
  if (s.radiusKm != null) return { ...s, radiusKm: null };
  return { ...s, center: null };
}

export function setRadius(s: DrawState, km: number): DrawState {
  return { ...s, radiusKm: km > 0 ? km : null };
}

export type DrawResult = { ok: true; polygon: Polygon; areaHa: number; center?: LngLat; radiusKm?: number } | { ok: false; reason: string };

/** Validate the current drawing and produce a polygon. */
export function drawResult(s: DrawState): DrawResult {
  if (s.mode === "polygon") return polygonFromVertices(s.vertices);
  if (!s.center) return { ok: false, reason: "Click the map to place the centre." };
  if (!s.radiusKm) return { ok: false, reason: "Click again (or enter a radius) to set the size." };
  if (s.radiusKm > 200) return { ok: false, reason: "The radius can be at most 200 km." };
  const polygon = circlePolygon(s.center, s.radiusKm);
  return { ok: true, polygon, areaHa: Math.PI * (s.radiusKm * 1000) ** 2 / 10_000, center: s.center, radiusKm: s.radiusKm };
}

/** GeoJSON for rendering the in-progress drawing. */
export function drawFeatures(s: DrawState): FeatureCollection {
  const feats: Feature[] = [];
  if (s.mode === "polygon") {
    const v = s.vertices;
    const pts = s.cursor && v.length ? [...v, s.cursor] : v;
    if (pts.length >= 3) feats.push({ type: "Feature", properties: { role: "fill" }, geometry: { type: "Polygon", coordinates: [[...pts, pts[0]!]] } });
    if (pts.length >= 2) feats.push({ type: "Feature", properties: { role: "line" }, geometry: { type: "LineString", coordinates: pts.length >= 3 ? [...pts, pts[0]!] : pts } });
    v.forEach((p, i) => feats.push({ type: "Feature", properties: { role: "vertex", first: i === 0 }, geometry: { type: "Point", coordinates: p } }));
  } else if (s.center) {
    const r = s.radiusKm ?? (s.cursor ? haversineKm(s.center, s.cursor) : 0);
    if (r > 0) {
      const poly = circlePolygon(s.center, r);
      feats.push({ type: "Feature", properties: { role: "fill" }, geometry: poly });
      feats.push({ type: "Feature", properties: { role: "line" }, geometry: { type: "LineString", coordinates: poly.coordinates[0]! } });
    }
    feats.push({ type: "Feature", properties: { role: "vertex", first: true }, geometry: { type: "Point", coordinates: s.center } });
  }
  return { type: "FeatureCollection", features: feats };
}

const SRC = "fa-draw";

/** Binds the draw state to a map: click adds points, double-click / Enter finishes, Backspace undoes, Escape cancels. */
export class DrawController {
  private map: FireMap;
  private state: DrawState;
  private active = false;
  private off: (() => void)[] = [];
  private onChange: (s: DrawState) => void;
  private onFinish?: (r: DrawResult) => void;

  constructor(map: FireMap, onChange: (s: DrawState) => void, onFinish?: (r: DrawResult) => void) {
    this.map = map;
    this.onChange = onChange;
    this.onFinish = onFinish;
    this.state = emptyDraw();
    map.addVector(SRC, {
      style: (f) => {
        const role = prop(f, "role");
        if (role === "fill") return fillStyle("#ffb02b", 0.14);
        if (role === "line") return lineStyle("#ffb02b", 2, { dash: [6, 5] });
        return circleStyle(prop(f, "first") ? 6 : 4.5, "#0b0d12", "#ffb02b", 2);
      },
    });
  }

  get current(): DrawState {
    return this.state;
  }

  private set(s: DrawState) {
    this.state = s;
    this.map.setData(SRC, drawFeatures(s));
    this.onChange(s);
  }

  private onClick = (e: MapClick) => {
    // Clicking the first vertex closes the polygon.
    if (this.state.mode === "polygon" && this.state.vertices.length >= 3) {
      const first = this.map.pixelOf(this.state.vertices[0]!);
      const here = this.map.pixelOf(e.lngLat);
      if (Math.hypot(first[0] - here[0], first[1] - here[1]) < 10) {
        this.finish();
        return;
      }
    }
    this.set(addPoint(this.state, e.lngLat));
    if (this.state.mode === "circle" && this.state.radiusKm) this.finish();
  };

  private onMove = (p: LngLat) => {
    if (this.state.mode === "polygon" ? this.state.vertices.length : this.state.center && !this.state.radiusKm) {
      this.set({ ...this.state, cursor: p });
    }
  };

  private onDbl = () => {
    // The double-click also fired two clicks: drop the duplicate vertex.
    if (this.state.mode === "polygon" && this.state.vertices.length > 3) {
      const v = this.state.vertices;
      const a = v[v.length - 1]!, b = v[v.length - 2]!;
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) this.state = { ...this.state, vertices: v.slice(0, -1) };
    }
    this.finish();
  };

  private onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "Escape") this.cancel();
    else if (e.key === "Backspace" || (e.key === "z" && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      this.undo();
    } else if (e.key === "Enter") this.finish();
  };

  start(mode: DrawMode) {
    this.stopListening();
    this.active = true;
    this.map.setDoubleClickZoom(false);
    this.map.element.classList.add("picking");
    this.off = [this.map.onClick(this.onClick), this.map.onPointerMove(this.onMove), this.map.onDoubleClick(this.onDbl)];
    window.addEventListener("keydown", this.onKey);
    this.set(emptyDraw(mode));
  }

  undo() {
    this.set({ ...undoPoint(this.state), cursor: null });
  }

  setRadius(km: number) {
    this.set(setRadius(this.state, km));
  }

  /** Validate; on success stop listening and keep the shape displayed. */
  finish(): DrawResult {
    const r = drawResult(this.state);
    if (r.ok) {
      this.stopListening();
      this.set({ ...this.state, cursor: null });
    }
    this.onFinish?.(r);
    return r;
  }

  cancel() {
    this.stopListening();
    this.set(emptyDraw(this.state.mode));
  }

  /** Show an existing polygon (e.g. after finishing) without editing. */
  clear() {
    this.set(emptyDraw(this.state.mode));
  }

  private stopListening() {
    if (!this.active) return;
    this.active = false;
    this.off.forEach((fn) => fn());
    this.off = [];
    window.removeEventListener("keydown", this.onKey);
    this.map.element.classList.remove("picking");
    setTimeout(() => this.map.setDoubleClickZoom(true), 300);
  }

  get isActive() {
    return this.active;
  }

  destroy() {
    this.stopListening();
    this.map.removeLayer(SRC);
  }
}
