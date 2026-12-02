// Real map geometry for the 2D replay. In the player's browser we read the public map data (callout
// positions and the minimap's walkable area) from valorant-api.com at runtime, the same way team
// logos are loaded; nothing from it is bundled. The minimap is only used as a mask: which cells are
// floor. The game then draws its own art from that mask, places the schematic layout's callouts on
// the real ones, and moves players along real corridors with A*. Without network (or if the data
// changes shape) the replay keeps the schematic layout from maplayouts.ts.
import { MAP_NAMES } from "./agents";
import type { MapLayout, Pt } from "./maplayouts";

export const GEO_API = "https://valorant-api.com/v1/maps";
export const GRID = 128;

export interface Callout { name: string; region: string; sup: string; uv: Pt }   // uv: 0-100 on the minimap
export interface MapGeo { id: string; icon: string; callouts: Callout[]; grid?: Uint8Array }

interface ApiMap {
  displayName?: string; displayIcon?: string | null; xMultiplier?: number; yMultiplier?: number; xScalarToAdd?: number; yScalarToAdd?: number;
  callouts?: { regionName?: string; superRegionName?: string; location?: { x: number; y: number } }[] | null;
}

/** Map ids by API display name (only maps the game knows). */
const ID_BY_NAME = Object.fromEntries(Object.entries(MAP_NAMES).map(([id, n]) => [n.toLowerCase(), id]));

/** World position to minimap uv (0-100). The API's axes are swapped on the minimap. */
export function toUv(m: ApiMap, loc: { x: number; y: number }): Pt {
  return [(loc.y * (m.xMultiplier ?? 0) + (m.xScalarToAdd ?? 0)) * 100, (loc.x * (m.yMultiplier ?? 0) + (m.yScalarToAdd ?? 0)) * 100];
}

export function parseMaps(json: unknown): Record<string, MapGeo> {
  const out: Record<string, MapGeo> = {};
  const data = (json as { data?: ApiMap[] })?.data;
  if (!Array.isArray(data)) return out;
  for (const m of data) {
    const id = ID_BY_NAME[(m.displayName ?? "").toLowerCase()];
    if (!id || !m.displayIcon || !m.callouts?.length || !m.xMultiplier) continue;
    const callouts = m.callouts.filter((c) => c.location && c.regionName).map((c) => ({
      name: `${c.superRegionName ?? ""} ${c.regionName}`.trim(), region: c.regionName!, sup: c.superRegionName ?? "", uv: toUv(m, c.location!),
    })).filter((c) => c.uv.every((v) => v > -5 && v < 105));
    if (callouts.length >= 4) out[id] = { id, icon: m.displayIcon, callouts };
  }
  return out;
}

/** Floor cells from the minimap's alpha channel (RGBA, w×h) on an N×N grid. */
export function buildMask(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, n = GRID): Uint8Array {
  const g = new Uint8Array(n * n);
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
    let a = 0, c = 0;
    const x0 = Math.floor((gx * w) / n), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / n));
    const y0 = Math.floor((gy * h) / n), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / n));
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { a += rgba[(y * w + x) * 4 + 3]; c++; }
    g[gy * n + gx] = c && a / c > 110 ? 1 : 0;
  }
  return g;
}

const cellOf = (p: Pt, n = GRID): [number, number] => [Math.max(0, Math.min(n - 1, Math.floor((p[0] / 100) * n))), Math.max(0, Math.min(n - 1, Math.floor((p[1] / 100) * n)))];
const ptOf = (x: number, y: number, n = GRID): Pt => [((x + 0.5) / n) * 100, ((y + 0.5) / n) * 100];

/** Nearest floor point (spiral search). */
export function snap(grid: Uint8Array, p: Pt, n = GRID): Pt {
  const [cx, cy] = cellOf(p, n);
  if (grid[cy * n + cx]) return p;
  for (let r = 1; r < n; r++) {
    let best: [number, number] | null = null, bd = 1e9;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= n || y >= n || !grid[y * n + x]) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = [x, y]; }
    }
    if (best) return ptOf(best[0], best[1], n);
  }
  return p;
}

/** A* over floor cells (8-neighbour, no corner cutting). Returns points in 0-100, simplified. */
export function route(grid: Uint8Array, a: Pt, b: Pt, n = GRID): Pt[] {
  const [sx, sy] = cellOf(snap(grid, a, n), n), [tx, ty] = cellOf(snap(grid, b, n), n);
  const S = sy * n + sx, T = ty * n + tx;
  if (S === T) return [a, b];
  const gS = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), closed = new Uint8Array(n * n);
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const hh = (i: number) => Math.hypot((i % n) - tx, Math.floor(i / n) - ty);
  gS[S] = 0; push(hh(S), S);
  let found = false;
  while (heap.length) {
    const [, i] = pop();
    if (closed[i]) continue;
    if (i === T) { found = true; break; }
    closed[i] = 1;
    const x = i % n, y = Math.floor(i / n);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const j = ny * n + nx;
      if (!grid[j] || closed[j]) continue;
      if (dx && dy && (!grid[y * n + nx] || !grid[ny * n + x])) continue;
      const c = gS[i] + (dx && dy ? 1.4142 : 1);
      if (c < gS[j]) { gS[j] = c; from[j] = i; push(c + hh(j), j); }
    }
  }
  if (!found) return [a, b];
  const cells: number[] = [];
  for (let i = T; i !== -1; i = from[i]) cells.push(i);
  cells.reverse();
  // keep a point every few cells and at turns
  const pts: Pt[] = [a];
  for (let k = 1; k < cells.length - 1; k++) {
    const p = cells[k - 1], c = cells[k], q = cells[k + 1];
    const turn = (c % n) - (p % n) !== (q % n) - (c % n) || Math.floor(c / n) - Math.floor(p / n) !== Math.floor(q / n) - Math.floor(c / n);
    if (turn || k % 6 === 0) pts.push(ptOf(c % n, Math.floor(c / n), n));
  }
  pts.push(b);
  return pts;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Find the callout a schematic label stands for. */
export function matchCallout(geo: MapGeo, label: string): Callout | undefined {
  const l = norm(label);
  const exact = geo.callouts.find((c) => norm(c.name) === l);
  if (exact) return exact;
  const reg = geo.callouts.filter((c) => norm(c.region) === l);
  if (reg.length === 1) return reg[0];
  // "Courtyard" -> "Mid Courtyard", "Mid Window" -> "Mid Window"
  const part = geo.callouts.filter((c) => norm(c.name).includes(l) || (l.length > 4 && l.includes(norm(c.region)) && l.includes(norm(c.sup))));
  return part.length === 1 ? part[0] : undefined;
}

const spawnOf = (geo: MapGeo, side: "attacker" | "defender") =>
  geo.callouts.find((c) => norm(c.name).includes(side) && norm(c.name).includes("spawn")) ?? geo.callouts.find((c) => norm(c.sup).includes(side));

/** Least-squares affine map from schematic points to real ones (needs 3+ pairs). */
export function fitAffine(pairs: [Pt, Pt][]): ((p: Pt) => Pt) | null {
  if (pairs.length < 3) return null;
  // solve [x y 1] * M = X and = Y via normal equations (3x3)
  const solve = (k: 0 | 1) => {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (const [s, d] of pairs) { const r = [s[0], s[1], 1]; for (let i = 0; i < 3; i++) { v[i] += r[i] * d[k]; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } }
    const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A);
    if (Math.abs(D) < 1e-6) return null;
    return [0, 1, 2].map((c) => det(A.map((row, i) => row.map((x, j) => (j === c ? v[i] : x)))) / D);
  };
  const mx = solve(0), my = solve(1);
  if (!mx || !my) return null;
  return (p) => [mx[0] * p[0] + mx[1] * p[1] + mx[2], my[0] * p[0] + my[1] * p[1] + my[2]];
}

/** The schematic layout moved onto the real map: callouts where they really are, the rest by fit. */
export function fitLayout(L: MapLayout, geo: MapGeo): { layout: MapLayout; matched: number } | null {
  if (!geo.grid) return null;
  const real: Record<string, Pt> = {};
  for (const [n, lab] of Object.entries(L.labels)) { const c = matchCallout(geo, lab); if (c) real[n] = c.uv; }
  const atk = spawnOf(geo, "attacker"), def = spawnOf(geo, "defender");
  if (atk) real[L.atk] = atk.uv;
  if (def) real[L.def] = def.uv;
  for (const k of Object.keys(L.sites)) {
    const c = geo.callouts.find((x) => norm(x.sup) === norm(k) && norm(x.region) === "site");
    const n = Object.keys(L.nodes).find((id) => L.nodes[id][0] === L.sites[k].plant[0] && L.nodes[id][1] === L.sites[k].plant[1]);
    if (c && n) real[n] = c.uv;
  }
  const pairs = Object.entries(real).map(([n, uv]) => [L.nodes[n], uv] as [Pt, Pt]);
  const f = fitAffine(pairs);
  if (!f) return null;
  const grid = geo.grid;
  const mv = (p: Pt) => snap(grid, f(p));
  const nodes = Object.fromEntries(Object.entries(L.nodes).map(([n, p]) => [n, real[n] ? snap(grid, real[n]) : mv(p)])) as Record<string, Pt>;
  const sites = Object.fromEntries(Object.entries(L.sites).map(([k, s]) => {
    const plantNode = Object.keys(L.nodes).find((id) => L.nodes[id][0] === s.plant[0] && L.nodes[id][1] === s.plant[1]);
    const plant = plantNode ? nodes[plantNode] : mv(s.plant);
    const box: [number, number, number, number] = [plant[0] - 8, plant[1] - 8, 16, 16];
    return [k, { plant, box, chokes: s.chokes.map(mv), holds: s.holds.map(mv) }];
  }));
  return { layout: { ...L, nodes, sites }, matched: pairs.length };
}
