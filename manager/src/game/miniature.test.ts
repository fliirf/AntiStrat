import { describe, expect, it } from "vitest";
import { distanceTo, renderMiniature, THEMES } from "./data/miniature";
import { MAP_NAMES } from "./data/agents";

// a plus-shaped floor plan on a transparent background, like a tiny minimap
function plus(n: number) {
  const px = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const inside = (Math.abs(x - n / 2) < n / 10 && y > n * 0.2 && y < n * 0.8) || (Math.abs(y - n / 2) < n / 10 && x > n * 0.2 && x < n * 0.8);
    if (!inside) continue;
    const o = (y * n + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = 118; px[o + 3] = 255;
  }
  return px;
}

describe("miniature renderer", () => {
  it("keeps the floor plan, surrounds it with buildings and leaves terrain outside", () => {
    const n = 256, src = plus(n);
    const m = renderMiniature(src, n, THEMES.ascent);
    let floor = 0, both = 0;
    for (let i = 0; i < n * n; i++) { if (m.floor[i]) floor++; if (m.floor[i] && m.building[i]) both++; }
    expect(floor).toBeGreaterThan(n * n * 0.1);
    expect(both).toBe(0);
    // right next to a corridor is a building, the image corner is open ground
    const nextTo = Math.round(n * 0.5 - n / 10 - 3) + Math.round(n * 0.3) * n;
    expect(m.building[nextTo]).toBe(1);
    expect(m.building[0]).toBe(0);
    for (let i = 3; i < m.rgba.length; i += 4) expect(m.rgba[i]).toBe(255);
  });

  it("is deterministic and has a palette for every map", () => {
    const a = renderMiniature(plus(96), 96), b = renderMiniature(plus(96), 96);
    expect(Array.from(a.rgba)).toEqual(Array.from(b.rgba));
    for (const id of Object.keys(MAP_NAMES)) expect(THEMES[id]).toBeDefined();
  });

  it("measures distance to the nearest set pixel", () => {
    const m = new Uint8Array(25); m[12] = 1;
    const d = distanceTo(m, 5);
    expect(d[12]).toBe(0); expect(d[13]).toBe(1); expect(d[0]).toBeCloseTo(2.83, 1);
  });
});
