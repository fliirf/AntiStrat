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
const SIZE = 1024;          // mask and layout fit
const ART = 1536;           // rendered miniature
const ART_KEY = (mapId: string) => `https://vm26.local/art/v2/${mapId}.png`;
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

async function loadBitmap(url: string): Promise<ImageBitmap | null> {
  const r = await cachedFetch(url);
  if (!r) return null;
  try { return await createImageBitmap(await r.blob()); } catch { return null; }
}

function pixels(bmp: ImageBitmap, size: number): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingQuality = "high";
  x.drawImage(bmp, 0, 0, size, size);
  return x.getImageData(0, 0, size, size).data;
}

/** Render in a worker when possible (keeps the match screen smooth), else on the main thread. */
function render(mapId: string, px: Uint8ClampedArray): Promise<Uint8ClampedArray> {
  return new Promise((res) => {
    const local = () => res(renderMiniature(px, ART, THEMES[mapId] ?? DEFAULT_THEME).rgba);
    try {
      const w = new Worker(new URL("./miniature.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<Uint8ClampedArray>) => { w.terminate(); res(e.data); };
      w.onerror = () => { w.terminate(); local(); };
      w.postMessage({ mapId, px, size: ART });
    } catch { local(); }
  });
}

/** The rendered miniature as an object URL; kept in Cache Storage so each map renders once. */
async function paint(mapId: string, bmp: ImageBitmap): Promise<string> {
  let cache: Cache | null = null;
  try { cache = typeof caches !== "undefined" ? await caches.open(CACHE) : null; } catch { cache = null; }
  const hit = cache ? await cache.match(ART_KEY(mapId)).catch(() => undefined) : undefined;
  if (hit) return URL.createObjectURL(await hit.blob());
  const rgba = await render(mapId, pixels(bmp, ART));
  const c = document.createElement("canvas");
  c.width = ART; c.height = ART;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), ART, ART), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
  if (!blob) return c.toDataURL("image/png");
  if (cache) await cache.put(ART_KEY(mapId), new Response(blob, { headers: { "content-type": "image/jpeg" } })).catch(() => undefined);
  return URL.createObjectURL(blob);
}

export function loadGeoView(mapId: string): Promise<GeoView | null> {
  let p = views.get(mapId);
  if (p) return p;
  p = (async () => {
    if (typeof document === "undefined") return null;
    const cat = await loadCatalog();
    const g = cat[mapId];
    if (!g) return null;
    const bmp = await loadBitmap(g.icon);
    if (!bmp) return null;
    const grid = buildMask(pixels(bmp, SIZE), SIZE, SIZE);
    if (grid.reduce((a, b) => a + b, 0) < GRID * GRID * 0.08) return null;
    const geo = { ...g, grid };
    const fit = fitLayout(layoutOf(mapId), geo);
    if (!fit || fit.matched < 4) return null;
    return { layout: fit.layout, art: await paint(mapId, bmp), geo };
  })().catch(() => null);
  views.set(mapId, p);
  p.then((v) => { if (!v) views.delete(mapId); });   // try again next time (e.g. back online)
  return p;
}

/** The real-map view for a map, or null while loading / when unavailable (schematic fallback),
 * and whether it is still loading. */
export function useMapGeo(mapId: string): GeoView | null {
  return useMapGeoState(mapId).geo;
}

export function useMapGeoState(mapId: string): { geo: GeoView | null; loading: boolean } {
  const [st, setSt] = useState<{ id: string; geo: GeoView | null; loading: boolean }>({ id: mapId, geo: null, loading: true });
  useEffect(() => {
    let live = true;
    setSt({ id: mapId, geo: null, loading: true });
    loadGeoView(mapId).then((x) => { if (live) setSt({ id: mapId, geo: x, loading: false }); });
    return () => { live = false; };
  }, [mapId]);
  return st.id === mapId ? st : { geo: null, loading: true };
}

/** Warm the cache for the map pool in the background (one map at a time), so the first replay of a
 * map does not wait for the download and the miniature render. */
export function prefetchMaps(ids: string[]) {
  if (typeof window === "undefined") return;
  const run = async () => { for (const id of ids) await loadGeoView(id).catch(() => null); };
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (idle) idle(() => { void run(); }); else setTimeout(() => { void run(); }, 3000);
}
