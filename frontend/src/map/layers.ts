/* Basemaps, label overlays and imagery overlays: all tile endpoints live here so they are easy to change.
 * Every source is a public XYZ tile service that needs no API key or account (checked October 2026;
 * CARTO's basemaps were dropped because they started requiring a key). */

export interface RasterLayerDef {
  id: string;
  label: string;
  description: string;
  tiles: string[];
  tileSize: number;
  maxzoom?: number;
  attribution: string;
  /** Id of the label layer (from LABEL_LAYERS) drawn on top of this basemap. */
  labels?: string;
  opacity?: number;
}

const esri = (service: string) => [`https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`];
// Exact copyright text published by each Esri service (…/MapServer?f=json → copyrightText).
const ESRI_CANVAS = "Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS user community";

export const BASEMAPS: RasterLayerDef[] = [
  {
    id: "dark",
    label: "Dark",
    description: "Esri dark gray canvas",
    tiles: esri("Canvas/World_Dark_Gray_Base"),
    tileSize: 256,
    maxzoom: 16,
    attribution: ESRI_CANVAS,
    labels: "dark-labels",
  },
  {
    id: "imagery",
    label: "Satellite",
    description: "Esri World Imagery",
    tiles: esri("World_Imagery"),
    tileSize: 256,
    maxzoom: 18,
    attribution: "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community",
    labels: "places",
  },
  {
    id: "s2cloudless",
    label: "Sentinel-2",
    description: "EOX Sentinel-2 cloudless 2023",
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    maxzoom: 15,
    attribution: 'Sentinel-2 cloudless 2023 by <a href="https://s2maps.eu">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2023)',
    labels: "places",
  },
];

/** Transparent label tiles drawn above the basemap (and below the data layers). */
export const LABEL_LAYERS: RasterLayerDef[] = [
  { id: "dark-labels", label: "Labels", description: "Place names (dark)", tiles: esri("Canvas/World_Dark_Gray_Reference"), tileSize: 256, maxzoom: 16, attribution: ESRI_CANVAS },
  { id: "places", label: "Labels", description: "Boundaries and places", tiles: esri("Reference/World_Boundaries_and_Places"), tileSize: 256, maxzoom: 18, attribution: ESRI_CANVAS },
];

/** Yesterday (UTC) as YYYY-MM-DD: GIBS daily mosaics are complete for the previous day. */
export function gibsDate(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  return d.toISOString().slice(0, 10);
}

function gibs(layer: string, date: string): string {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
}

/** Daily true-colour overlays from NASA GIBS (max zoom 9). */
export function imageryOverlays(date: string = gibsDate()): RasterLayerDef[] {
  return [
    {
      id: "gibs-modis",
      label: "MODIS Terra true colour",
      description: `NASA GIBS daily · ${date}`,
      tiles: [gibs("MODIS_Terra_CorrectedReflectance_TrueColor", date)],
      tileSize: 256,
      maxzoom: 9,
      attribution: "NASA EOSDIS GIBS",
      opacity: 0.85,
    },
    {
      id: "gibs-viirs",
      label: "VIIRS S-NPP true colour",
      description: `NASA GIBS daily · ${date}`,
      tiles: [gibs("VIIRS_SNPP_CorrectedReflectance_TrueColor", date)],
      tileSize: 256,
      maxzoom: 9,
      attribution: "NASA EOSDIS GIBS",
      opacity: 0.85,
    },
  ];
}

export const DEFAULT_BASEMAP = "dark";
