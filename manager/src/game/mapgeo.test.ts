import { describe, expect, it } from "vitest";
import { buildMask, fitAffine, fitLayout, GRID, matchCallout, parseMaps, route, snap, type MapGeo } from "./data/mapgeo";
import { MAP_LAYOUTS, type Pt } from "./data/maplayouts";
import { hudAt, scoreBefore } from "./replayhud";
import type { RoundLog } from "./types";

// A synthetic map: a U-shaped floor (two vertical corridors joined at the bottom) so the only way
// from the top of one corridor to the other goes around.
function uMask(): Uint8Array {
  const g = new Uint8Array(GRID * GRID);
  const set = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * GRID + x] = 1; };
  set(10, 10, 30, 118); set(98, 10, 118, 118); set(10, 98, 118, 118);
  return g;
}

describe("map geometry", () => {
  it("reads the public map list and converts callouts to minimap space", () => {
    const json = { data: [{
      displayName: "Ascent", displayIcon: "https://x/icon.png", xMultiplier: 0.00007, yMultiplier: -0.00007, xScalarToAdd: 0.8, yScalarToAdd: 0.5,
      callouts: [
        { regionName: "Main", superRegionName: "A", location: { x: 1000, y: -2000 } },
        { regionName: "Site", superRegionName: "A", location: { x: 2000, y: -6000 } },
        { regionName: "Site", superRegionName: "B", location: { x: 2000, y: 3000 } },
        { regionName: "Spawn", superRegionName: "Attacker Side", location: { x: -4000, y: 0 } },
      ],
    }, { displayName: "The Range", displayIcon: "x", xMultiplier: 1, callouts: [] }] };
    const maps = parseMaps(json);
    expect(Object.keys(maps)).toEqual(["ascent"]);
    const main = maps.ascent.callouts.find((c) => c.name === "A Main")!;
    expect(main.uv[0]).toBeCloseTo((-2000 * 0.00007 + 0.8) * 100, 5);
    expect(main.uv[1]).toBeCloseTo((1000 * -0.00007 + 0.5) * 100, 5);
    expect(parseMaps(null)).toEqual({});
    expect(parseMaps({ data: "nope" })).toEqual({});
  });

  it("turns the minimap's alpha into a floor mask", () => {
    const w = 64, h = 64, rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) rgba[(y * w + x) * 4 + 3] = 255;
    const m = buildMask(rgba, w, h, 16);
    expect(m[0]).toBe(1);
    expect(m[15]).toBe(0);
    expect(m.reduce((a, b) => a + b, 0)).toBe(16 * 8);
  });

  it("routes around walls instead of through them", () => {
    const g = uMask();
    const a: Pt = [15, 15], b: Pt = [85, 15];
    const p = route(g, a, b);
    expect(p.length).toBeGreaterThan(3);
    expect(Math.max(...p.map((q) => q[1]))).toBeGreaterThan(75);  // went down to the bottom corridor
    for (const q of p.slice(1, -1)) {
      const x = Math.floor((q[0] / 100) * GRID), y = Math.floor((q[1] / 100) * GRID);
      expect(g[y * GRID + x]).toBe(1);
    }
    const s = snap(g, [50, 20]);  // a point in the void lands on floor
    expect(g[Math.floor((s[1] / 100) * GRID) * GRID + Math.floor((s[0] / 100) * GRID)]).toBe(1);
  });

  it("fits the schematic layout onto real callouts", () => {
    const id = (p: Pt): Pt => [p[0] * 0.8 + 10, p[1] * 0.8 + 5];
    const f = fitAffine([[[0, 0], id([0, 0])], [[100, 0], id([100, 0])], [[0, 100], id([0, 100])], [[50, 50], id([50, 50])]])!;
    expect(f([30, 70])[0]).toBeCloseTo(id([30, 70])[0], 4);
    expect(f([30, 70])[1]).toBeCloseTo(id([30, 70])[1], 4);

    const L = MAP_LAYOUTS.ascent;
    const grid = new Uint8Array(GRID * GRID).fill(1);
    const mk = (sup: string, region: string, p: Pt) => ({ name: `${sup} ${region}`.trim(), sup, region, uv: id(p) });
    const geo: MapGeo = { id: "ascent", icon: "", grid, callouts: [
      mk("A", "Main", L.nodes.aMain), mk("Mid", "Courtyard", L.nodes.court), mk("B", "Main", L.nodes.bMain), mk("Mid", "Market", L.nodes.market),
      mk("A", "Site", L.sites.A.plant), mk("B", "Site", L.sites.B.plant), mk("Attacker Side", "Spawn", L.nodes.atk),
    ] };
    expect(matchCallout(geo, "Courtyard")?.name).toBe("Mid Courtyard");
    const fit = fitLayout(L, geo)!;
    expect(fit.matched).toBeGreaterThanOrEqual(6);
    for (const n of ["tree", "cat", "def", "heaven"]) {
      const want = id(L.nodes[n]);
      expect(Math.hypot(fit.layout.nodes[n][0] - want[0], fit.layout.nodes[n][1] - want[1])).toBeLessThan(1.5);
    }
    expect(fit.layout.sites.B.plant[0]).toBeCloseTo(id(L.sites.B.plant)[0], 0);
  });
});

describe("replay HUD", () => {
  const A = ["a1", "a2", "a3", "a4", "a5"], B = ["b1", "b2", "b3", "b4", "b5"];
  const rnd = (no: number, winner: 0 | 1, buys: [string, string], feed: [string, string][]): RoundLog => ({
    no, attacker: no <= 12 ? 0 : 1, buys, winner, how: "elim", planted: false, firstBlood: null, clutches: [],
    kills: feed.reduce<Record<string, number>>((m, [k]) => ((m[k] = (m[k] ?? 0) + 1), m), {}), feed,
  });
  const rounds = [
    rnd(1, 0, ["pistol", "pistol"], [["a1", "b1"], ["a1", "b2"], ["a2", "b3"], ["b4", "a3"], ["a4", "b4"], ["a1", "b5"]]),
    rnd(2, 0, ["full", "eco"], [["a1", "b1"]]),
    rnd(3, 1, ["full", "force"], []),
  ];

  it("tracks kills, deaths and the economy round by round", () => {
    const r1 = hudAt(rounds, 0, [A, B]);
    expect(r1.a1).toMatchObject({ k: 0, d: 0, wclass: "pistol" });
    expect(r1.a1.credits).toBe(300);
    const r2 = hudAt(rounds, 1, [A, B], { a2: "Jett" });
    expect(r2.a1.k).toBe(3);
    expect(r2.b1.d).toBe(1);
    expect(r2.a3.d).toBe(1);
    expect(["Vandal", "Phantom", "Operator"]).toContain(r2.a1.weapon);
    expect(r2.a2.weapon).toBe("Operator");
    expect(r2.b1.wclass).toBe("pistol");
    // loser of the pistol round got 1900, kept most of it on an eco
    expect(r2.b1.credits).toBe(300 + 1900 - 300);
    for (const l of Object.values(r2)) expect(l.credits).toBeGreaterThanOrEqual(0);
    expect(scoreBefore(rounds, 2)).toEqual([2, 0]);
  });
});
