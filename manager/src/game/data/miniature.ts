// Miniature renderer for the 2D replay: turns a map's official top-down minimap (floor plan with its
// own shading: sites, raised ground, boxes, wall lines) into a little lit diorama in the game's own style.
// It builds a height field (floor relief, kerbs, crates from the minimap's boxes, buildings with hip or
// flat roofs around the corridors, trees outside), lights it with a low sun (soft cast shadows, sky light,
// ambient occlusion) and draws it in a slight oblique view. Each map has its own palette. Pure pixel work
// on RGBA arrays, so it runs in the browser and in tests.

export type RGB = [number, number, number];
export interface Theme {
  ground: RGB; ground2: RGB;           // terrain outside the playable area (two tones mixed by noise)
  floor: RGB; floorHi: RGB;            // corridor floor at the minimap's base grey and at raised ground
  site: RGB;                           // plant sites
  line: RGB;                           // wall lines and box edges drawn inside the floor
  roofs: RGB[];                        // roof colours, picked per building block
  wall: RGB;                           // building faces
  tree: RGB; tree2: RGB;               // foliage
  trees: number;                       // tree density 0-1
}

const T = (ground: RGB, ground2: RGB, floor: RGB, floorHi: RGB, site: RGB, line: RGB, roofs: RGB[], wall: RGB, tree: RGB, tree2: RGB, trees = 0.5): Theme =>
  ({ ground, ground2, floor, floorHi, site, line, roofs, wall, tree, tree2, trees });

/** Palettes per map, loosely after each map's setting. */
export const THEMES: Record<string, Theme> = {
  ascent: T([96, 104, 70], [120, 124, 84], [168, 156, 138], [196, 186, 166], [178, 160, 112], [236, 228, 214], [[176, 92, 62], [160, 82, 58], [190, 112, 76], [150, 140, 128]], [214, 196, 168], [58, 90, 52], [84, 118, 64], 0.6),
  bind: T([184, 154, 112], [200, 172, 128], [196, 172, 136], [216, 196, 160], [206, 166, 104], [240, 228, 204], [[200, 176, 140], [182, 150, 112], [214, 192, 158], [168, 126, 92]], [224, 204, 170], [92, 120, 64], [124, 146, 78], 0.35),
  haven: T([92, 108, 74], [114, 126, 88], [166, 158, 146], [192, 184, 170], [176, 146, 104], [232, 226, 216], [[142, 58, 50], [118, 74, 56], [96, 70, 60], [170, 160, 148]], [228, 220, 204], [52, 86, 54], [76, 108, 62], 0.7),
  split: T([66, 72, 82], [78, 84, 94], [134, 138, 146], [162, 166, 174], [150, 136, 110], [214, 218, 224], [[92, 98, 110], [70, 78, 92], [120, 112, 104], [150, 70, 64]], [176, 180, 188], [70, 104, 70], [96, 128, 84], 0.25),
  icebox: T([206, 216, 226], [226, 234, 240], [150, 162, 174], [182, 194, 204], [136, 158, 176], [236, 242, 248], [[214, 224, 232], [180, 74, 58], [96, 118, 140], [232, 238, 244]], [170, 182, 196], [66, 92, 80], [92, 118, 104], 0.2),
  breeze: T([206, 188, 140], [222, 206, 160], [204, 190, 158], [224, 212, 182], [190, 170, 112], [244, 238, 224], [[236, 232, 222], [70, 150, 160], [210, 196, 170], [190, 120, 86]], [240, 234, 220], [52, 124, 72], [94, 156, 80], 0.75),
  lotus: T([70, 96, 64], [90, 114, 74], [156, 150, 132], [182, 176, 156], [168, 148, 100], [226, 220, 204], [[120, 118, 100], [96, 104, 86], [150, 132, 104], [140, 90, 70]], [196, 186, 162], [44, 92, 52], [72, 122, 62], 0.85),
  pearl: T([46, 70, 90], [56, 84, 104], [150, 146, 140], [176, 172, 166], [160, 142, 108], [226, 222, 216], [[188, 106, 78], [214, 206, 190], [120, 140, 156], [170, 92, 70]], [222, 214, 200], [54, 104, 88], [74, 128, 104], 0.3),
  fracture: T([170, 140, 104], [186, 158, 120], [150, 146, 140], [176, 172, 166], [170, 150, 106], [222, 220, 214], [[120, 126, 134], [96, 102, 112], [168, 120, 82], [140, 146, 150]], [186, 188, 190], [110, 128, 74], [138, 150, 88], 0.3),
  sunset: T([150, 112, 86], [170, 130, 98], [176, 160, 146], [200, 186, 170], [196, 150, 100], [238, 228, 216], [[204, 120, 80], [186, 96, 70], [222, 200, 172], [120, 110, 108]], [232, 214, 192], [72, 116, 68], [110, 142, 74], 0.55),
  abyss: T([28, 34, 46], [36, 42, 56], [130, 136, 146], [156, 162, 172], [146, 130, 104], [210, 214, 222], [[88, 94, 108], [70, 78, 94], [120, 112, 100], [150, 156, 166]], [168, 172, 180], [62, 96, 86], [86, 122, 104], 0.15),
  corrode: T([110, 94, 80], [126, 108, 90], [146, 140, 132], [172, 166, 156], [170, 130, 92], [218, 212, 204], [[150, 86, 58], [110, 104, 98], [176, 120, 74], [90, 94, 100]], [182, 172, 160], [84, 104, 66], [108, 126, 78], 0.35),
  summit: T([150, 156, 160], [176, 182, 186], [160, 156, 150], [186, 182, 176], [168, 150, 112], [230, 228, 224], [[120, 92, 74], [150, 140, 128], [96, 104, 112], [184, 176, 164]], [206, 200, 190], [56, 86, 64], [84, 112, 80], 0.45),
};
export const DEFAULT_THEME = THEMES.ascent;

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const h32 = (a: number, b: number, s: number) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth value noise in 0-1. */
function noise(x: number, y: number, cell: number, seed: number) {
  const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = h32(x0, y0, seed), b = h32(x0 + 1, y0, seed), c = h32(x0, y0 + 1, seed), d = h32(x0 + 1, y0 + 1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/** Chamfer distance (in px) from every pixel to the nearest set pixel of m. */
export function distanceTo(m: Uint8Array, n: number): Float32Array {
  const d = new Float32Array(n * n);
  const INF = 1e9, a = 1, b = 1.4142;
  for (let i = 0; i < n * n; i++) d[i] = m[i] ? 0 : INF;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + a);
    if (y > 0) { v = Math.min(v, d[i - n] + a); if (x > 0) v = Math.min(v, d[i - n - 1] + b); if (x < n - 1) v = Math.min(v, d[i - n + 1] + b); }
    d[i] = v;
  }
  for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) {
    const i = y * n + x; let v = d[i];
    if (x < n - 1) v = Math.min(v, d[i + 1] + a);
    if (y < n - 1) { v = Math.min(v, d[i + n] + a); if (x < n - 1) v = Math.min(v, d[i + n + 1] + b); if (x > 0) v = Math.min(v, d[i + n - 1] + b); }
    d[i] = v;
  }
  return d;
}

/** Box blur (radius r) of a float field, two passes with running sums. */
function blur(src: Float32Array, n: number, r: number): Float32Array {
  r = Math.max(1, Math.round(r));
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * r + 1;
  for (let y = 0; y < n; y++) {
    let s = 0; const o = y * n;
    for (let x = -r; x <= r; x++) s += src[o + Math.min(n - 1, Math.max(0, x))];
    for (let x = 0; x < n; x++) { tmp[o + x] = s / w; s += src[o + Math.min(n - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < n; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(n - 1, Math.max(0, y)) * n + x];
    for (let y = 0; y < n; y++) { out[y * n + x] = s / w; s += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x]; }
  }
  return out;
}

// materials
const FLOOR = 1, SITE = 2, KERB = 3, CRATE = 4, ROOF = 5, TREE = 6, ALLEY = 7;

export interface Miniature { rgba: Uint8ClampedArray; floor: Uint8Array; building: Uint8Array }

/**
 * Render the diorama. src: the minimap as RGBA, n×n (square).
 * Builds a height field (floor relief, kerbs, crates, buildings with hip or flat roofs, trees), lights it
 * with a low sun from the west-south-west (soft cast shadows, sky light, ambient occlusion), then draws
 * it in a slight oblique view so the south faces of walls show.
 */
export function renderMiniature(src: Uint8ClampedArray | Uint8Array, n: number, theme: Theme = DEFAULT_THEME, seed = 7): Miniature {
  const k = n / 1024;                                   // tuned at 1024 px
  const N = n * n;
  const F = new Uint8Array(N), lum = new Float32Array(N), M = new Uint8Array(N), H = new Float32Array(N);
  const id = new Int32Array(N).fill(-1);                // building lot / crate / tree id
  // ---- read the minimap
  const hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (src[o + 3] <= 110) continue;
    F[i] = 1;
    const r = src[o], g = src[o + 1], b = src[o + 2];
    lum[i] = (r + g + b) / 3;
    if (r - b > 18 && g - b > 18) M[i] = SITE;
    else if (lum[i] > 182) M[i] = KERB;
    else { M[i] = FLOOR; hist[Math.round(lum[i])]++; }
  }
  let base = 118, best = 0;
  for (let v = 0; v < 256; v++) if (hist[v] > best) { best = hist[v]; base = v; }
  for (let i = 0; i < N; i++) if (F[i]) H[i] = M[i] === KERB ? 3.2 * k : Math.max(0, Math.min(1, (lum[i] - base) / 40)) * 3 * k;
  // ---- crates: small compact pieces of floor fenced by the minimap's white lines
  {
    const seen = new Uint8Array(N), q = new Int32Array(N);
    const maxSide = 46 * k, minArea = 30 * k * k;
    for (let s = 0; s < N; s++) {
      if (seen[s] || !F[s] || M[s] === KERB) continue;
      let qh = 0, qt = 0, x0 = n, x1 = 0, y0 = n, y1 = 0, touchesOut = false;
      q[qt++] = s; seen[s] = 1;
      while (qh < qt) {
        const i = q[qh++], x = i % n, y = (i / n) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const j of [i - 1, i + 1, i - n, i + n]) {
          if (j < 0 || j >= N || (j === i - 1 && x === 0) || (j === i + 1 && x === n - 1)) continue;
          if (!F[j]) { touchesOut = true; continue; }
          if (seen[j] || M[j] === KERB) continue;
          seen[j] = 1; q[qt++] = j;
        }
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1, area = qt;
      if (touchesOut || area < minArea || w > maxSide || h > maxSide || area / (w * h) < 0.55) continue;
      const ch = (6 + 4 * h32(x0, y0, seed + 41)) * k;
      for (let t = 0; t < qt; t++) { const i = q[t]; M[i] = CRATE; H[i] = ch; id[i] = s; }
      // the white outline of the crate is its edge, not a kerb
      for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) {
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const i = y * n + x;
        if (M[i] === KERB) { const nb = [i - 1, i + 1, i - n, i + n].some((j) => j >= 0 && j < N && M[j] === CRATE && id[j] === s); if (nb) { M[i] = CRATE; H[i] = ch; id[i] = s; } }
      }
    }
  }
  // ---- buildings: lots in a band around the floor, alleys between some of them
  const dist = distanceTo(F, n);
  const band = 62 * k;
  const B = new Uint8Array(N);
  const cw = Math.max(8, Math.round(50 * k)), chh = Math.max(8, Math.round(42 * k)), alley = Math.max(1, Math.round(4 * k));
  for (let y = 0; y < n; y++) {
    const row = Math.floor(y / chh), off = Math.floor(h32(row, 0, seed) * cw), ry = y - row * chh;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (F[i]) continue;
      const edge = band * (0.7 + 0.6 * noise(x, y, 70 * k, seed + 3));
      if (dist[i] > edge) continue;
      const col = Math.floor((x + off) / cw), rx = x + off - col * cw;
      // lots split further in two along x on some cells
      const split = h32(col, row, seed + 12) < 0.45 ? Math.round(cw * (0.35 + 0.3 * h32(col, row, seed + 13))) : -1;
      const sub = split > 0 && rx >= split ? 1 : 0;
      const lot = (row * 4096 + col) * 2 + sub;
      // alleys on some lot borders, kept away from the corridor walls
      if (dist[i] > 6 * k && ((ry < alley && h32(col, row, seed + 14) < 0.5) || (rx < alley && h32(col, row, seed + 15) < 0.4) || (split > 0 && Math.abs(rx - split) < alley / 2 + 0.5 && h32(col, row, seed + 16) < 0.3))) { M[i] = ALLEY; continue; }
      B[i] = 1; M[i] = ROOF; id[i] = lot;
    }
  }
  {
    // roofs: distance to the lot's own edge gives hip roofs (sloped faces meeting at a ridge)
    const edge = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!B[i]) { edge[i] = 1; continue; }
      const x = i % n;
      if ((x > 0 && id[i - 1] !== id[i]) || (x < n - 1 && id[i + 1] !== id[i]) || (i >= n && id[i - n] !== id[i]) || (i < N - n && id[i + n] !== id[i])) edge[i] = 1;
    }
    const de = distanceTo(edge, n);
    for (let i = 0; i < N; i++) {
      if (!B[i]) continue;
      const L = id[i];
      const wall = (15 + 22 * h32(L, 1, seed + 21)) * k;
      const flat = h32(L, 2, seed + 22) < 0.25;
      const d = de[i];
      H[i] = flat ? wall + (d < 2.2 * k ? 2 * k : 0) : wall + Math.min(d, 15 * k) * 0.62;
      if (flat) {
        // rooftop units on flat roofs
        const u = h32(L, 3, seed + 23), cx = (u * 7) | 0, cy = ((u * 13) | 0) % 5;
        if (d > 6 * k && ((((i % n) + cx * 3) / (7 * k)) | 0) % 3 === 0 && ((((i / n) | 0) + cy * 3) / (6 * k) | 0) % 3 === 0) H[i] += 4 * k;
      }
    }
  }
  // ---- terrain bumps and trees outside the town
  for (let i = 0; i < N; i++) if (!F[i] && !B[i]) H[i] = M[i] === ALLEY ? 0 : noise(i % n, (i / n) | 0, 40 * k, seed + 30) * 2.5 * k;
  const step = Math.max(6, Math.round(22 * k));
  for (let gy = 0; gy < n; gy += step) for (let gx = 0; gx < n; gx += step) {
    const cx = Math.floor(gx + h32(gx, gy, seed + 31) * step), cy = Math.floor(gy + h32(gx, gy, seed + 32) * step);
    if (cx >= n || cy >= n) continue;
    const c = cy * n + cx;
    if (F[c] || B[c] || M[c] === ALLEY || dist[c] < band * 0.72) continue;
    if (h32(gx, gy, seed + 33) > theme.trees * (0.3 + 0.95 * noise(cx, cy, 120 * k, seed + 34))) continue;
    const r = (7 + 9 * h32(gx, gy, seed + 35)) * k, top = (10 + 14 * h32(gx, gy, seed + 36)) * k;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const i = y * n + x;
      if (F[i] || B[i]) continue;
      const dd = Math.hypot(x - cx, y - cy) / r;
      const lobes = noise(x, y, 3.5 * k + 1, seed + 37);
      if (dd > 0.82 + 0.3 * lobes) continue;
      const h = top * Math.sqrt(Math.max(0, 1 - dd * dd)) * (0.8 + 0.4 * lobes) + top * 0.35;
      if (h > H[i]) { H[i] = h; M[i] = TREE; id[i] = c; }
    }
  }
  // ---- albedo
  const A = new Float32Array(N * 3);
  const tile = 13 * k;
  const setA = (i: number, r: number, g: number, b: number) => { A[i * 3] = r; A[i * 3 + 1] = g; A[i * 3 + 2] = b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, m = M[i];
    if (m === FLOOR || m === SITE) {
      // stone paving: per-stone tone, grout, wear
      const row = Math.floor(y / tile), off = row & 1 ? tile / 2 : 0, col = Math.floor((x + off) / (tile * 1.4));
      const tx = (x + off) - col * tile * 1.4, ty = y - row * tile;
      const grout = tx < 1.2 * k + 0.4 || ty < 1.2 * k + 0.4;
      const t = Math.max(0, Math.min(1, (lum[i] - base) / 40));
      const c = m === SITE ? theme.site : [0, 1, 2].map((j) => theme.floor[j] + (theme.floorHi[j] - theme.floor[j]) * t);
      let v = (h32(col, row, seed + 50) - 0.5) * 18 + (noise(x, y, 7 * k + 1, seed + 51) - 0.5) * 12 + (noise(x, y, 60 * k, seed + 52) - 0.5) * 16;
      if (grout) v -= 16;
      setA(i, c[0] + v, c[1] + v * 0.95, c[2] + v * 0.9);
    } else if (m === KERB) {
      const v = (noise(x, y, 5 * k + 1, seed + 53) - 0.5) * 10;
      setA(i, theme.line[0] * 0.88 + v, theme.line[1] * 0.88 + v, theme.line[2] * 0.88 + v);
    } else if (m === CRATE) {
      const metal = h32(id[i], 4, seed + 54) < 0.35;
      const plank = ((y / (3 * k + 0.6)) | 0) % 2 ? 8 : -6;
      if (metal) setA(i, 92 + plank, 104 + plank, 116 + plank);
      else setA(i, 156 + plank, 118 + plank, 76 + plank);
    } else if (m === ROOF) {
      const c = theme.roofs[Math.floor(h32(id[i], 7, seed + 31) * theme.roofs.length) % theme.roofs.length];
      const v = (h32(id[i], 9, seed + 33) - 0.5) * 22 + (noise(x, y, 4 * k + 1, seed + 55) - 0.5) * 14 + (((x + y * 0.5) / (3 * k + 0.7)) % 2 < 1 ? 5 : -5);
      setA(i, c[0] + v, c[1] + v, c[2] + v);
    } else if (m === TREE) {
      const c = noise(x, y, 3 * k + 1, seed + 56) > 0.5 ? theme.tree2 : theme.tree;
      const v = (noise(x, y, 2 * k + 1, seed + 57) - 0.5) * 30;
      setA(i, c[0] + v, c[1] + v, c[2] + v);
    } else if (m === ALLEY) {
      const v = (noise(x, y, 6 * k + 1, seed + 58) - 0.5) * 12;
      setA(i, theme.floor[0] * 0.8 + v, theme.floor[1] * 0.8 + v, theme.floor[2] * 0.8 + v);
    } else {
      const mm = noise(x, y, 90 * k, seed + 1) * 0.7 + noise(x, y, 23 * k, seed + 2) * 0.3;
      const v = (noise(x, y, 4 * k + 1, seed + 4) - 0.5) * 18;
      const g = theme.ground, g2 = theme.ground2;
      setA(i, g[0] + (g2[0] - g[0]) * mm + v, g[1] + (g2[1] - g[1]) * mm + v, g[2] + (g2[2] - g[2]) * mm + v);
    }
  }
  // ---- light: sun from the west-south-west, soft shadows, sky light with ambient occlusion
  let Lx = -0.62, Ly = 0.34, Lz = 0.7;
  { const l = Math.hypot(Lx, Ly, Lz); Lx /= l; Ly /= l; Lz /= l; }
  const lxy = Math.hypot(Lx, Ly), dx = Lx / lxy, dy = Ly / lxy, gain = Lz / lxy;
  let maxH = 0; for (let i = 0; i < N; i++) if (H[i] > maxH) maxH = H[i];
  const lit = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i];
    let s = 1;
    const steps = Math.ceil((maxH - h) / gain);
    for (let t = 1; t <= steps; t++) {
      const sx = Math.round(x + dx * t), sy = Math.round(y + dy * t);
      if (sx < 0 || sy < 0 || sx >= n || sy >= n) break;
      if (H[sy * n + sx] > h + t * gain + 0.4) { s = 0; break; }
    }
    lit[i] = s;
  }
  const soft = blur(blur(lit, n, 1.6 * k), n, 1.2 * k);
  const aoWide = blur(H, n, 12 * k), aoNear = blur(H, n, 3.5 * k);
  const top = new Uint8ClampedArray(N * 3);           // lit colour of each surface
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const gx = (H[y * n + Math.min(n - 1, x + 1)] - H[y * n + Math.max(0, x - 1)]) / 2;
    const gy = (H[Math.min(n - 1, y + 1) * n + x] - H[Math.max(0, y - 1) * n + x]) / 2;
    const nl = Math.hypot(gx, gy, 1), nx = -gx / nl, ny = -gy / nl, nz = 1 / nl;
    const dif = Math.max(0, nx * Lx + ny * Ly + nz * Lz) * soft[i];
    const occ = Math.max(0, Math.min(1, (aoWide[i] - H[i]) / (14 * k))) * 0.5 + Math.max(0, Math.min(1, (aoNear[i] - H[i]) / (4 * k))) * 0.35;
    const ao = 1 - Math.min(0.7, occ);
    const sky = 0.62 * ao * (0.75 + 0.25 * nz);
    // warm sun, cool sky
    const r = A[i * 3] * (sky * 0.86 + dif * 0.86), g = A[i * 3 + 1] * (sky * 0.93 + dif * 0.8), b = A[i * 3 + 2] * (sky * 1.08 + dif * 0.68);
    top[i * 3] = clamp(r * 1.06); top[i * 3 + 1] = clamp(g * 1.06); top[i * 3 + 2] = clamp(b * 1.06);
  }
  // ---- draw, back (north) to front (south): each column of a raised surface shows its south face
  const ob = 0.55;                                      // screen px per unit of height
  const out = new Uint8ClampedArray(N * 4);
  const face = 0.62 + Math.max(0, Ly) * 0.5;           // south faces catch some sun
  const W = theme.wall;
  const win = Math.max(2, Math.round(8 * k)), winH = Math.max(2, Math.round(9 * k));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i];
    const yt = Math.round(y - h * ob);
    // south face: only where the ground in front is lower
    const front = y < n - 1 ? H[i + n] : 0;
    if (h - front > 1.2 * k) {
      const yb = Math.min(n - 1, Math.round(y - front * ob));
      for (let yy = Math.max(0, yt + 1); yy <= yb; yy++) {
        const z = (y - yy) / ob + front;               // height of this face pixel
        const foot = 0.7 + 0.3 * Math.min(1, z / (8 * k));
        let r: number, g: number, b: number;
        const m = M[i];
        if (m === ROOF) {
          const wallH = h - Math.min(15 * k, 15 * k) * 0.62;
          const isWall = z < Math.max(front + 1, (15 + 22 * h32(id[i], 1, seed + 21)) * k);
          const window = isWall && x % win < Math.max(1, win * 0.4) && ((z / winH) | 0) % 2 === 1 && z > 5 * k && z < wallH;
          [r, g, b] = isWall ? (window ? [52, 60, 70] : W) : [A[i * 3] * 0.8, A[i * 3 + 1] * 0.8, A[i * 3 + 2] * 0.8];
        } else { r = A[i * 3] * 0.85; g = A[i * 3 + 1] * 0.85; b = A[i * 3 + 2] * 0.85; }
        const f = face * foot;
        const o = (yy * n + x) * 4;
        out[o] = clamp(r * f); out[o + 1] = clamp(g * f * 0.99); out[o + 2] = clamp(b * f * 0.98); out[o + 3] = 255;
      }
    }
    if (yt >= 0) { const o = (yt * n + x) * 4; out[o] = top[i * 3]; out[o + 1] = top[i * 3 + 1]; out[o + 2] = top[i * 3 + 2]; out[o + 3] = 255; }
  }
  // holes left by the shift at the very top: fill with the pixel below
  for (let y = n - 2; y >= 0; y--) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; if (!out[o + 3]) { const p = o + n * 4; out[o] = out[p]; out[o + 1] = out[p + 1]; out[o + 2] = out[p + 2]; out[o + 3] = 255; } }
  // gentle vignette
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x / n - 0.5, y / n - 0.5) / 0.71, f = 1 - 0.28 * d * d;
    const o = (y * n + x) * 4; out[o] *= f; out[o + 1] *= f; out[o + 2] *= f;
  }
  return { rgba: out, floor: F, building: B };
}
