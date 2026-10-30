/* OpenLayers map with a small, page-friendly API: named GeoJSON sources and layers,
 * georeferenced images, popups, click hit-testing and camera helpers.
 * All coordinates in and out of this module are [lon, lat] (EPSG:4326); the view is Web Mercator. */
import OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import View from "ol/View";
import { Attribution, ScaleLine, Zoom } from "ol/control";
import { boundingExtent } from "ol/extent";
import type { Extent } from "ol/extent";
import type Feature from "ol/Feature";
import GeoJSON from "ol/format/GeoJSON";
import type { Geometry as OlGeometry } from "ol/geom";
import { Point } from "ol/geom";
import { DoubleClickZoom, defaults as defaultInteractions } from "ol/interaction";
import HeatmapLayer from "ol/layer/Heatmap";
import ImageLayer from "ol/layer/Image";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import type BaseLayer from "ol/layer/Base";
import type MapBrowserEvent from "ol/MapBrowserEvent";
import { fromLonLat, toLonLat, transformExtent } from "ol/proj";
import ImageStatic from "ol/source/ImageStatic";
import VectorSource from "ol/source/Vector";
import XYZ from "ol/source/XYZ";
import type { StyleLike } from "ol/style/Style";
import type { FeatureCollection, Geometry } from "geojson";
import type { ImageCoordinates } from "../api/types";
import { bboxOf, flatCoords } from "../lib/geo";
import type { BBox, LngLat } from "../lib/geo";
import type { RasterLayerDef } from "./layers";

export type Padding = number | { top: number; bottom: number; left: number; right: number };
export type Props = Record<string, unknown>;

/** A feature found under the pointer: its properties and, for points, its own position. */
export interface Hit {
  layer: string;
  props: Props;
  point: LngLat | null;
}

export interface MapClick {
  lngLat: LngLat;
  /** First feature of the given layer under the pointer, if any. */
  hit: (layer: string) => Hit | null;
}

export interface VectorLayerOptions {
  /** Source id; several layers can share one source (e.g. fill + outline). Defaults to the layer id. */
  source?: string;
  style: StyleLike;
  minZoom?: number;
  maxZoom?: number;
  visible?: boolean;
  opacity?: number;
}

export interface HeatmapOptions {
  source: string;
  maxZoom?: number;
  gradient: string[];
  radius: number | unknown[];
  blur?: number | unknown[];
  weight: (props: Props) => number;
}

const geojson = new GeoJSON({ dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });

/** Data layers stack above basemaps (0–2) in the order they are added. */
const DATA_Z = 100;

function toPadding(p: Padding | undefined, fallback: number): [number, number, number, number] {
  if (p === undefined) return [fallback, fallback, fallback, fallback];
  if (typeof p === "number") return [p, p, p, p];
  return [p.top, p.right, p.bottom, p.left];
}

export class FireMap {
  readonly ol: OlMap;
  private sources = new Map<string, VectorSource<Feature<OlGeometry>>>();
  private layers = new Map<string, BaseLayer>();
  private nextZ = DATA_Z;
  private popupEl: HTMLDivElement;
  private popupOverlay: Overlay;

  constructor(opts: { target: HTMLElement; center: LngLat; zoom: number; interactive: boolean; basemaps: RasterLayerDef[]; overlays: RasterLayerDef[]; labels: RasterLayerDef[] }) {
    const tile = (def: RasterLayerDef, z: number, visible: boolean, opacity = 1) => {
      const layer = new TileLayer({
        source: new XYZ({
          urls: def.tiles,
          maxZoom: def.maxzoom,
          attributions: def.attribution,
        }),
        zIndex: z,
        visible,
        opacity,
      });
      this.layers.set(`base-${def.id}`, layer);
      return layer;
    };
    const base = [
      ...opts.basemaps.map((b) => tile(b, 0, false)),
      ...opts.overlays.map((o) => tile(o, 1, false, o.opacity ?? 1)),
      ...opts.labels.map((l) => tile(l, 2, false)),
    ];
    // Overlays and label layers get their own prefixes so callers can toggle them independently of basemaps.
    for (const l of opts.labels) {
      this.layers.set(`labels-${l.id}`, this.layers.get(`base-${l.id}`)!);
      this.layers.delete(`base-${l.id}`);
    }
    for (const o of opts.overlays) {
      this.layers.set(`overlay-${o.id}`, this.layers.get(`base-${o.id}`)!);
      this.layers.delete(`base-${o.id}`);
    }

    this.popupEl = document.createElement("div");
    this.popupEl.className = "ol-popup";
    this.popupOverlay = new Overlay({ element: this.popupEl, positioning: "bottom-center", offset: [0, -10], stopEvent: true, autoPan: { animation: { duration: 200 } } });

    this.ol = new OlMap({
      target: opts.target,
      layers: base,
      overlays: [this.popupOverlay],
      view: new View({ center: fromLonLat(opts.center), zoom: opts.zoom, enableRotation: false, maxZoom: 19, constrainResolution: false }),
      controls: opts.interactive ? [new Zoom(), new ScaleLine({ units: "metric" }), new Attribution({ collapsible: true, collapsed: true })] : [new Attribution({ collapsible: true, collapsed: true })],
      interactions: opts.interactive ? defaultInteractions({ altShiftDragRotate: false, pinchRotate: false }) : [],
    });
    // Registered first, so a page's click handler can open a new popup after this closes the old one.
    this.ol.on("click", () => this.closePopup());
  }

  // ---------------------------------------------------------------- sources & layers

  private source(id: string) {
    let s = this.sources.get(id);
    if (!s) {
      s = new VectorSource();
      this.sources.set(id, s);
    }
    return s;
  }

  /** Replace a source's features with a GeoJSON FeatureCollection. */
  setData(id: string, fc: FeatureCollection) {
    const s = this.source(id);
    s.clear(true);
    s.addFeatures(geojson.readFeatures(fc) as Feature<OlGeometry>[]);
  }

  addVector(id: string, opts: VectorLayerOptions) {
    if (this.layers.has(id)) return;
    const layer = new VectorLayer({
      source: this.source(opts.source ?? id),
      style: opts.style,
      zIndex: this.nextZ++,
      minZoom: opts.minZoom,
      maxZoom: opts.maxZoom,
      visible: opts.visible ?? true,
      opacity: opts.opacity ?? 1,
      updateWhileAnimating: true,
      updateWhileInteracting: true,
    });
    layer.set("fa-id", id);
    this.layers.set(id, layer);
    this.ol.addLayer(layer);
  }

  addHeatmap(id: string, opts: HeatmapOptions) {
    if (this.layers.has(id)) return;
    const layer = new HeatmapLayer({
      source: this.source(opts.source) as VectorSource<Feature<Point>>,
      gradient: opts.gradient,
      radius: opts.radius as number,
      blur: (opts.blur ?? 12) as number,
      weight: (f) => opts.weight(f.getProperties()),
      maxZoom: opts.maxZoom,
      zIndex: this.nextZ++,
    });
    this.layers.set(id, layer);
    this.ol.addLayer(layer);
  }

  has(id: string) {
    return this.layers.has(id);
  }

  setVisible(id: string, on: boolean) {
    this.layers.get(id)?.setVisible(on);
  }

  setOpacity(id: string, opacity: number) {
    this.layers.get(id)?.setOpacity(opacity);
  }

  /** Add or replace a georeferenced image (forecast rasters, Sentinel-2 indices). `below` puts it under another layer. */
  setImage(id: string, url: string, corners: ImageCoordinates, opts: { opacity?: number; below?: string; visible?: boolean } = {}) {
    const lons = corners.map((c) => c[0]);
    const lats = corners.map((c) => c[1]);
    const extent = transformExtent([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], "EPSG:4326", "EPSG:3857");
    const source = new ImageStatic({ url, imageExtent: extent, projection: "EPSG:3857", interpolate: false });
    const existing = this.layers.get(id) as ImageLayer<ImageStatic> | undefined;
    if (existing) {
      existing.setSource(source);
      if (opts.opacity !== undefined) existing.setOpacity(opts.opacity);
      if (opts.visible !== undefined) existing.setVisible(opts.visible);
      return;
    }
    const below = opts.below ? this.layers.get(opts.below) : undefined;
    const layer = new ImageLayer({ source, opacity: opts.opacity ?? 0.85, visible: opts.visible ?? true, zIndex: below ? (below.getZIndex() ?? DATA_Z) - 0.5 : this.nextZ++ });
    this.layers.set(id, layer);
    this.ol.addLayer(layer);
  }

  removeLayer(id: string) {
    const layer = this.layers.get(id);
    if (!layer) return;
    this.ol.removeLayer(layer);
    this.layers.delete(id);
  }

  // ---------------------------------------------------------------- camera

  getZoom() {
    return this.ol.getView().getZoom() ?? 0;
  }

  getCenter(): LngLat {
    return toLonLat(this.ol.getView().getCenter() ?? [0, 0]) as LngLat;
  }

  /** Visible area as [west, south, east, north], clamped to the valid range. */
  getBounds(): BBox {
    const [w, s, e, n] = transformExtent(this.ol.getView().calculateExtent(this.ol.getSize()), "EPSG:3857", "EPSG:4326");
    return [Math.max(-180, w!), Math.max(-85, s!), Math.min(180, e!), Math.min(85, n!)];
  }

  flyTo(center: LngLat, zoom: number, duration = 900) {
    this.ol.getView().animate({ center: fromLonLat(center), zoom, duration });
  }

  fitPoints(points: LngLat[], opts: { padding?: Padding; maxZoom?: number; duration?: number } = {}) {
    if (!points.length) return;
    const extent: Extent = boundingExtent(points.map((p) => fromLonLat(p)));
    this.ol.getView().fit(extent, { padding: toPadding(opts.padding, 40), maxZoom: opts.maxZoom ?? 13, duration: opts.duration ?? 0 });
  }

  fitGeometry(geoms: Geometry[], opts: { padding?: Padding; maxZoom?: number; duration?: number } = {}) {
    const b = bboxOf(geoms.flatMap((g) => flatCoords(g)));
    if (b) this.fitPoints([[b[0], b[1]], [b[2], b[3]]], opts);
  }

  pixelOf(p: LngLat): [number, number] {
    return this.ol.getPixelFromCoordinate(fromLonLat(p)) as [number, number];
  }

  get element(): HTMLElement {
    return this.ol.getTargetElement() as HTMLElement;
  }

  get width() {
    return this.ol.getSize()?.[0] ?? 0;
  }

  // ---------------------------------------------------------------- events

  private hitAt(pixel: number[], layer: string): Hit | null {
    let found: Hit | null = null;
    this.ol.forEachFeatureAtPixel(
      pixel,
      (f) => {
        const { geometry, ...props } = f.getProperties();
        const g = f.getGeometry();
        found = { layer, props, point: g instanceof Point ? (toLonLat(g.getCoordinates()) as LngLat) : null };
        void geometry;
        return true;
      },
      { layerFilter: (l) => l === this.layers.get(layer), hitTolerance: 3 },
    );
    return found;
  }

  private toClick(e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>): MapClick {
    return { lngLat: toLonLat(e.coordinate) as LngLat, hit: (layer) => this.hitAt(e.pixel, layer) };
  }

  /** Map clicks; returns an unsubscribe function. */
  onClick(fn: (e: MapClick) => void): () => void {
    const h = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>) => fn(this.toClick(e));
    this.ol.on("click", h);
    return () => this.ol.un("click", h);
  }

  onDoubleClick(fn: (e: MapClick) => void): () => void {
    const h = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>) => {
      e.preventDefault();
      fn(this.toClick(e));
    };
    this.ol.on("dblclick", h);
    return () => this.ol.un("dblclick", h);
  }

  onPointerMove(fn: (p: LngLat) => void): () => void {
    const h = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>) => !e.dragging && fn(toLonLat(e.coordinate) as LngLat);
    this.ol.on("pointermove", h);
    return () => this.ol.un("pointermove", h);
  }

  onMoveEnd(fn: () => void): () => void {
    this.ol.on("moveend", fn);
    return () => this.ol.un("moveend", fn);
  }

  /** Pointer cursor over clickable layers (unless `enabled()` says otherwise). */
  hoverCursor(layers: string[], enabled: () => boolean = () => true) {
    this.ol.on("pointermove", (e) => {
      if (e.dragging) return;
      const hit = enabled() && this.ol.hasFeatureAtPixel(e.pixel, { layerFilter: (l) => layers.some((id) => this.layers.get(id) === l), hitTolerance: 3 });
      this.element.style.cursor = hit ? "pointer" : "";
    });
  }

  setDoubleClickZoom(on: boolean) {
    this.ol.getInteractions().forEach((i) => i instanceof DoubleClickZoom && i.setActive(on));
  }

  // ---------------------------------------------------------------- popup

  /** Show a popup with trusted HTML (escape values with `esc`). Clicking elsewhere on the map closes it. */
  popup(at: LngLat, html: string) {
    this.popupEl.innerHTML = `<button class="ol-popup-close" aria-label="Close">×</button><div class="ol-popup-content">${html}</div>`;
    this.popupEl.querySelector("button")!.onclick = () => this.closePopup();
    this.popupOverlay.setPosition(fromLonLat(at));
  }

  closePopup() {
    this.popupOverlay.setPosition(undefined);
  }

  destroy() {
    this.ol.setTarget(undefined);
    this.ol.dispose();
  }
}
