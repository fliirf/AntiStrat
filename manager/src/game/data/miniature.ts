// Miniature renderer for the 2D replay: turns a map's official top-down minimap (floor plan with its
// own shading: sites, raised ground, boxes, wall lines) into a little diorama in the game's own style.
// Floor keeps the minimap's real shapes and detail; the space around the corridors becomes blocks of
// buildings with roofs and south-facing walls (an oblique view, the viewer standing to the south),
// buildings cast shadows to the south-east, and open ground outside gets terrain and trees. Each map
// has its own palette. Pure pixel work on RGBA arrays, so it runs in the browser and in tests.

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

export interface Miniature { rgba: Uint8ClampedArray; floor: Uint8Array; building: Uint8Array }

/** Render the diorama. src: the minimap as RGBA, n×n (square). */
export function renderMiniature(src: Uint8ClampedArray | Uint8Array, n: number, theme: Theme = DEFAULT_THEME, seed = 7): Miniature {
  const k = n / 1024;                                   // tuned at 1024 px
  const N = n * n;
  const F = new Uint8Array(N), lum = new Float32Array(N), site = new Uint8Array(N), line = new Uint8Array(N);
  // base grey of the floor = the most common floor luminance
  const hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (src[o + 3] > 110) {
      F[i] = 1;
      const r = src[o], g = src[o + 1], bl = src[o + 2];
      lum[i] = (r + g + bl) / 3;
      if (r - bl > 18 && g - bl > 18) site[i] = 1;
      else if (lum[i] > 228) line[i] = 1;
      else hist[Math.round(lum[i])]++;
    }
  }
  let base = 118, best = 0;
  for (let v = 0; v < 256; v++) if (hist[v] > best) { best = hist[v]; base = v; }
  // buildings: a band of solid blocks around the floor, open terrain beyond it
  const dist = distanceTo(F, n);
  const band = 58 * k;
  const B = new Uint8Array(N), H = new Float32Array(N), blockId = new Int32Array(N).fill(-1);
  const cw = Math.max(8, Math.round(54 * k)), ch = Math.max(8, Math.round(46 * k));
  for (let y = 0; y < n; y++) {
    const row = Math.floor(y / ch), off = Math.floor(h32(row, 0, seed) * cw);
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (F[i]) continue;
      // ragged outer edge so the town does not look like an offset outline
      const edge = band * (0.7 + 0.6 * noise(x, y, 70 * k, seed + 3));
      if (dist[i] > edge) continue;
      B[i] = 1;
      const col = Math.floor((x + off) / cw), id = row * 4096 + col;
      blockId[i] = id;
      H[i] = Math.round((12 + 16 * h32(col, row, seed + 11)) * k);
    }
  }
  // terrain + floor base colours
  const out = new Uint8ClampedArray(N * 4);
  const put = (i: number, r: number, g: number, b: number) => { const o = i * 4; out[o] = clamp(r); out[o + 1] = clamp(g); out[o + 2] = clamp(b); out[o + 3] = 255; };
  const tile = Math.max(4, Math.round(16 * k));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (F[i]) {
      let c: RGB;
      if (site[i]) c = theme.site;
      else if (line[i]) c = theme.line;
      else {
        const t = Math.max(0, Math.min(1, (lum[i] - base) / 40));
        c = [theme.floor[0] + (theme.floorHi[0] - theme.floor[0]) * t, theme.floor[1] + (theme.floorHi[1] - theme.floor[1]) * t, theme.floor[2] + (theme.floorHi[2] - theme.floor[2]) * t];
      }
      // paving: faint tiles, wear noise, and relief from the minimap's own shading (light from the north-west)
      let v = ((((x / tile) | 0) + ((y / tile) | 0)) & 1 ? 4 : -2) + (noise(x, y, 9 * k + 1, seed + 5) - 0.5) * 14;
      if (x % tile === 0 || y % tile === 0) v -= 6;
      const a = y > 0 && x > 0 ? lum[i - n - 1] || base : base, b = y < n - 1 && x < n - 1 ? lum[i + n + 1] || base : base;
      v += Math.max(-30, Math.min(30, (b - a) * 1.4)) * -1;
      // floor next to the outside reads as kerb
      if (!line[i] && dist[i] === 0) {
        const near = (x > 0 && !F[i - 1]) || (x < n - 1 && !F[i + 1]) || (y > 0 && !F[i - n]) || (y < n - 1 && !F[i + n]);
        if (near) v -= 22;
      }
      put(i, c[0] + v, c[1] + v, c[2] + v);
    } else {
      const m = noise(x, y, 90 * k, seed + 1) * 0.7 + noise(x, y, 23 * k, seed + 2) * 0.3;
      const g = theme.ground, g2 = theme.ground2;
      const v = (noise(x, y, 5 * k + 1, seed + 4) - 0.5) * 12;
      // darken towards the image edge (out of the playable area)
      const fade = Math.min(1, dist[i] / (260 * k));
      const f = 1 - 0.28 * fade;
      put(i, (g[0] + (g2[0] - g[0]) * m + v) * f, (g[1] + (g2[1] - g[1]) * m + v) * f, (g[2] + (g2[2] - g[2]) * m + v) * f);
    }
  }
  // shadows cast to the south-east by buildings onto floor and terrain, and by wall lines onto floor
  const maxH = Math.ceil(28 * k) + 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (B[i]) continue;
    let s = 0;
    for (let d = 1; d <= maxH; d++) {
      const sx = x - d, sy = y - d;
      if (sx < 0 || sy < 0) break;
      const j = sy * n + sx;
      if (B[j] && H[j] * 1.1 >= d) { s = 1 - d / (maxH * 1.4); break; }
      if (F[i] && line[j] && d <= 3 * k + 1) { s = 0.35; break; }
    }
    if (s > 0) { const o = i * 4, f = 1 - 0.42 * s; out[o] *= f; out[o + 1] *= f; out[o + 2] *= f * 1.04; }
  }
  // trees on open terrain (drawn before buildings so near roofs cover them)
  const trees: [number, number, number][] = [];
  const step = Math.max(6, Math.round(26 * k));
  for (let gy = 0; gy < n; gy += step) for (let gx = 0; gx < n; gx += step) {
    const x = Math.floor(gx + h32(gx, gy, seed + 21) * step), y = Math.floor(gy + h32(gx, gy, seed + 22) * step);
    if (x >= n || y >= n) continue;
    const i = y * n + x;
    if (F[i] || B[i] || dist[i] < band * 0.75) continue;
    const want = theme.trees * (0.35 + 0.9 * noise(x, y, 120 * k, seed + 23));
    if (h32(gx, gy, seed + 24) > want) continue;
    trees.push([x, y, (7 + 8 * h32(gx, gy, seed + 25)) * k]);
  }
  for (const [cx, cy, r] of trees) {
    // shadow
    const sr = r * 1.05, so = r * 0.55;
    for (let y = Math.floor(cy - sr + so); y <= cy + sr + so; y++) for (let x = Math.floor(cx - sr + so); x <= cx + sr + so; x++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const i = y * n + x;
      if (F[i] || B[i]) continue;
      if ((x - cx - so) ** 2 + (y - cy - so) ** 2 <= sr * sr) { const o = i * 4; out[o] *= 0.66; out[o + 1] *= 0.66; out[o + 2] *= 0.7; }
    }
  }
  for (const [cx, cy, r] of trees) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const dd = Math.hypot(x - cx, y - cy);
      if (dd > r) continue;
      const i = y * n + x;
      if (F[i]) continue;
      const lit = ((cx - x) + (cy - y)) / (2 * r);   // light from the north-west
      const lobes = noise(x, y, 3 * k + 1.2, seed + 26);
      const c = lobes > 0.5 ? theme.tree2 : theme.tree;
      const v = lit * 40 + (dd > r - 1.5 ? -25 : 0);
      put(i, c[0] + v, c[1] + v, c[2] + v);
    }
  }
  // buildings, back to front: wall face from the footprint up, roof lifted by the block height
  const roofs = theme.roofs, W = theme.wall;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (!B[i]) continue;
    const h = H[i], id = blockId[i];
    const top = y - h;
    for (let yy = Math.max(0, Math.ceil(top) + 1); yy <= y; yy++) {
      const f = 0.5 + 0.32 * ((y - yy) / Math.max(1, h));             // darker at the foot
      const win = (x % Math.max(3, Math.round(9 * k)) < 2 && (y - yy) % Math.max(3, Math.round(6 * k)) === 2) ? -26 : 0;   // small windows
      put(yy * n + x, W[0] * f + win, W[1] * f + win, W[2] * f + win);
    }
    const ty = Math.round(top);
    if (ty < 0) continue;
    const c = roofs[Math.floor(h32(id, 7, seed + 31) * roofs.length) % roofs.length];
    // roof: tile rows, ridge, and a dark rim where the block ends
    const edge = (j: number) => j < 0 || j >= N || !B[j] || blockId[j] !== id;
    const rim = (x > 0 && edge(i - 1)) || (x < n - 1 && edge(i + 1)) || edge(i - n) || edge(i + n);
    // pitched roof: two slopes either side of a ridge, along x or y per block
    const row = Math.floor(id / 4096), col = id - row * 4096, off = Math.floor(h32(row, 0, seed) * cw);
    const alongX = h32(id, 5, seed + 34) < 0.5;
    const u = alongX ? (y - row * ch) / ch : (x + off - col * cw) / cw;
    let v = (u < 0.5 ? 14 : -16) + (Math.abs(u - 0.5) < 0.03 ? 22 : 0);
    v += ((alongX ? x : y) % Math.max(2, Math.round(4 * k)) === 0 ? -12 : 0) + (noise(x, y, 6 * k + 1, seed + 32) - 0.5) * 12;
    v += (h32(id, 9, seed + 33) - 0.5) * 24;
    // a few flat roofs with rooftop units
    if (h32(id, 13, seed + 35) < 0.22) { v = (h32(id, 9, seed + 33) - 0.5) * 20; const ux = (x + off - col * cw) / cw, uy = (y - row * ch) / ch; if (Math.abs(ux - 0.35) < 0.12 && Math.abs(uy - 0.4) < 0.14) v += 30; }
    if (rim) v -= 40;
    put(ty * n + x, c[0] + v, c[1] + v, c[2] + v);
  }
  return { rgba: out, floor: F, building: B };
}
