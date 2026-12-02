// Browser side of mapgeo.ts: load the public map data and each map's official minimap once, then
// draw the replay background as a miniature diorama of the real floor plan (miniature.ts) and take
// the walkable mask from the same image. The map list and the minimap images are kept in the
// browser's Cache Storage (the desktop app keeps it between runs), so after the first online visit
// to a map the replay works offline. Falls back to the schematic layout when nothing is available.
import { useEffect, useState } from "react";
import { buildMask, fitLayout, GEO_API, GRID, parseMaps, type MapGeo } from "../game/data/mapgeo";
import { layoutOf, type MapLayout } from "../game/data/maplayouts";
import { renderMiniature, THEMES, DEFAULT_THEME } from "../game/data/miniature";

export interface GeoView { layout: MapLayout; art: string; geo: MapGeo }

const CACHE = "vm26-maps-v1";
const SIZE = 1024;
try { localStorage.removeItem("vm26-mapgeo-v1"); } catch { /* old mask cache from the previous version */ }
const views = new Map<string, Promise<GeoView | null>>();
let catalog: Promise<Record<string, MapGeo>> | null = null;

/** Network first (fresh data when online), cache as fallback; every good response is stored. */
async function cachedFetch(url: string): Promise<Response | null> {
  let cache: Cache | null = null;
  try { cache = typeof caches !== "undefined" ? await caches.open(CACHE) : null; } catch { cache = null; }
  const hit = cache ? await cache.match(url).catch(() => undefined) : undefined;
  // images never change for a given map id: use the cached copy right away
  if (hit && !url.endsWith("/maps")) return hit;
  try {
    const r = await fetch(url, { mode: "cors" });
    if (r.ok) { if (cache) await cache.put(url, r.clone()).catch(() => undefined); return r; }
  } catch { /* offline */ }
  return hit ?? null;
}

function loadCatalog() {
  catalog ??= cachedFetch(GEO_API).then((r) => (r ? r.json() : null)).then(parseMaps).catch(() => ({}));
  return catalog;
}

async function loadPixels(url: string): Promise<Uint8ClampedArray | null> {
  const r = await cachedFetch(url);
  if (!r) return null;
  try {
    const bmp = await createImageBitmap(await r.blob());
    const c = document.createElement("canvas");
    c.width = SIZE; c.height = SIZE;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(bmp, 0, 0, SIZE, SIZE);
    return x.getImageData(0, 0, SIZE, SIZE).data;
  } catch { return null; }
}

async function paint(mapId: string, px: Uint8ClampedArray): Promise<string> {
  const { rgba } = renderMiniature(px, SIZE, THEMES[mapId] ?? DEFAULT_THEME);
  const c = document.createElement("canvas");
  c.width = SIZE; c.height = SIZE;
  c.getContext("2d")!.putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  return blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
}

export function loadGeoView(mapId: string): Promise<GeoView | null> {
  let p = views.get(mapId);
  if (p) return p;
  p = (async () => {
    if (typeof document === "undefined") return null;
    const cat = await loadCatalog();
    const g = cat[mapId];
    if (!g) return null;
    const px = await loadPixels(g.icon);
    if (!px) return null;
    const grid = buildMask(px, SIZE, SIZE);
    if (grid.reduce((a, b) => a + b, 0) < GRID * GRID * 0.08) return null;
    const geo = { ...g, grid };
    const fit = fitLayout(layoutOf(mapId), geo);
    if (!fit || fit.matched < 4) return null;
    return { layout: fit.layout, art: await paint(mapId, px), geo };
  })().catch(() => null);
  views.set(mapId, p);
  p.then((v) => { if (!v) views.delete(mapId); });   // try again next time (e.g. back online)
  return p;
}

/** The real-map view for a map, or null while loading / when unavailable (schematic fallback). */
export function useMapGeo(mapId: string): GeoView | null {
  const [v, setV] = useState<GeoView | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    loadGeoView(mapId).then((x) => { if (live) setV(x); });
    return () => { live = false; };
  }, [mapId]);
  return v;
}
