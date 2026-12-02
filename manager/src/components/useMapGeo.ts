// Browser side of mapgeo.ts: fetch the public map data once, turn each minimap into a floor mask,
// and paint the game's own top-down art from that mask. Results are cached per session (memory)
// and the small mask per browser (localStorage), so the network is only needed the first time.
import { useEffect, useState } from "react";
import { buildMask, fitLayout, GEO_API, GRID, parseMaps, type MapGeo } from "../game/data/mapgeo";
import { layoutOf, type MapLayout } from "../game/data/maplayouts";

export interface GeoView { layout: MapLayout; art: string; geo: MapGeo }

let catalog: Promise<Record<string, MapGeo>> | null = null;
const views = new Map<string, Promise<GeoView | null>>();

const LS = "vm26-mapgeo-v1";
const lsGet = (): Record<string, { icon: string; mask: string; callouts: MapGeo["callouts"] }> => { try { return JSON.parse(localStorage.getItem(LS) ?? "{}"); } catch { return {}; } };
const lsSet = (id: string, g: MapGeo) => {
  try {
    const all = lsGet();
    let bin = ""; const m = g.grid!; for (let i = 0; i < m.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b |= (m[i + k] ?? 0) << k; bin += String.fromCharCode(b); }
    all[id] = { icon: g.icon, mask: btoa(bin), callouts: g.callouts };
    localStorage.setItem(LS, JSON.stringify(all));
  } catch { /* storage full or blocked: fine, we just refetch next time */ }
};
const unpack = (b64: string) => { const bin = atob(b64), m = new Uint8Array(GRID * GRID); for (let i = 0; i < m.length; i++) m[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1; return m; };

function loadCatalog() {
  catalog ??= fetch(GEO_API).then((r) => (r.ok ? r.json() : null)).then(parseMaps).catch(() => ({}));
  return catalog;
}

function loadMask(icon: string): Promise<Uint8Array | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const S = 512, c = document.createElement("canvas");
        c.width = S; c.height = S;
        const x = c.getContext("2d")!;
        x.drawImage(img, 0, 0, S, S);
        res(buildMask(x.getImageData(0, 0, S, S).data, S, S));
      } catch { res(null); }
    };
    img.onerror = () => res(null);
    img.src = icon;
  });
}

/** The game's own rendering of a floor mask: smooth floor shape (bilinear upscale of the grid),
 *  a light wall rim around it, a soft drop shadow and a faint tile pattern. */
export function paintArt(grid: Uint8Array, px = 1024): string {
  const c = document.createElement("canvas");
  c.width = px; c.height = px;
  const x = c.getContext("2d")!;
  const s = px / GRID;
  const at = (gx: number, gy: number) => (gx >= 0 && gy >= 0 && gx < GRID && gy < GRID ? grid[gy * GRID + gx] : 0);
  // smooth floor mask at full resolution
  const F = new Uint8Array(px * px);
  for (let y = 0; y < px; y++) {
    const fy = y / s - 0.5, y0 = Math.floor(fy), ty = fy - y0;
    for (let xx = 0; xx < px; xx++) {
      const fx = xx / s - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const v = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      F[y * px + xx] = v >= 0.5 ? 1 : 0;
    }
  }
  // wall rim: floor grown by r pixels (separable max filter), minus the floor
  const r = Math.max(2, Math.round(px / 280));
  const H = new Uint8Array(px * px), D = new Uint8Array(px * px);
  for (let y = 0; y < px; y++) { let run = -1e9; for (let xx = 0; xx < px; xx++) { if (F[y * px + xx]) run = xx; if (xx - run <= r) H[y * px + xx] = 1; } run = 1e9; for (let xx = px - 1; xx >= 0; xx--) { if (F[y * px + xx]) run = xx; if (run - xx <= r) H[y * px + xx] = 1; } }
  for (let xx = 0; xx < px; xx++) { let run = -1e9; for (let y = 0; y < px; y++) { if (H[y * px + xx]) run = y; if (y - run <= r) D[y * px + xx] = 1; } run = 1e9; for (let y = px - 1; y >= 0; y--) { if (H[y * px + xx]) run = y; if (run - y <= r) D[y * px + xx] = 1; } }
  const img = x.createImageData(px, px), d = img.data;
  const sh = Math.round(px / 120), tile = Math.round(px / 32);
  for (let y = 0; y < px; y++) for (let xx = 0; xx < px; xx++) {
    const i = y * px + xx, o = i * 4;
    let R = 18, G = 24, B = 33;                                   // void
    if ((xx % (tile * 2) === 0 || y % (tile * 2) === 0)) { R += 4; G += 6; B += 8; }   // blueprint grid outside
    if (F[i]) {
      const v = (((xx / tile) | 0) + ((y / tile) | 0)) & 1 ? 3 : 0;   // tiles
      R = 52 + v; G = 62 + v; B = 75 + v;
      if (xx % tile === 0 || y % tile === 0) { R -= 4; G -= 4; B -= 4; }
    } else if (D[i]) { R = 168; G = 183; B = 200; }               // wall rim
    else if (y >= sh && xx >= sh && D[(y - sh) * px + xx - sh]) { R = 8; G = 11; B = 16; }   // shadow
    d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

export function loadGeoView(mapId: string): Promise<GeoView | null> {
  let p = views.get(mapId);
  if (p) return p;
  p = (async () => {
    if (typeof document === "undefined") return null;
    const cached = lsGet()[mapId];
    let geo: MapGeo | undefined;
    if (cached) geo = { id: mapId, icon: cached.icon, callouts: cached.callouts, grid: unpack(cached.mask) };
    else {
      const cat = await loadCatalog();
      const g = cat[mapId];
      if (!g) return null;
      const grid = await loadMask(g.icon);
      if (!grid || grid.reduce((a, b) => a + b, 0) < GRID * GRID * 0.08) return null;
      geo = { ...g, grid };
      lsSet(mapId, geo);
    }
    const fit = fitLayout(layoutOf(mapId), geo);
    if (!fit || fit.matched < 4) return null;
    return { layout: fit.layout, art: paintArt(geo.grid!), geo };
  })();
  views.set(mapId, p);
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
