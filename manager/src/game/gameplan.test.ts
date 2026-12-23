import { describe, expect, it } from "vitest";
import { drillCards, masteryOf, postsFor, postSite, toDefCall, verdict, type AtkCall, type DefCall } from "./gameplan";
import { Rng } from "./rng";
import { lineupFor, MapSim, simTeam } from "./sim";
import { newGame } from "./world";

describe("round cards", () => {
  const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
  const [A, B] = Object.values(g.teams).filter((t) => !t.tier && t.region === "emea");
  const sim = (rng: Rng, map = "ascent") => new MapSim(rng, simTeam(g, A, lineupFor(g, A), map), simTeam(g, B, lineupFor(g, B), map), map);
  /** Attack-round win rate when both sides always play these cards. */
  const rate = (atk: AtkCall, def: DefCall, maps = 250) => {
    let w = 0, n = 0;
    for (let i = 0; i < maps; i++) {
      const rng = new Rng(500 + i), s = sim(rng);
      for (const c of s.calls) { c.atk = atk; c.def = def; }
      while (s.step(rng)) { /* play */ }
      for (const r of s.rounds) { n++; if (r.winner === r.attacker) w++; }
    }
    return w / n;
  };
  it("the called card is exactly what is played, and the log carries the defenders' posts", () => {
    const rng = new Rng(4), s = sim(rng);
    for (let i = 0; i < 24 && !s.done; i++) {
      s.calls[0] = i % 2 ? { atk: { approach: "rush", site: "B" }, def: { setup: "stack", stackSite: "B" } } : { atk: { approach: "fake", site: "A" }, def: { setup: "retake" } };
      const r = s.step(rng)!;
      if (r.attacker === 0) expect([r.plan![0], r.site]).toEqual(i % 2 ? ["rush", "B"] : ["fake", "A"]);
      else {
        expect(r.plan![1]).toBe(i % 2 ? "stack" : "retake");
        if (i % 2) { expect(r.stack).toBe("B"); expect(r.posts!.filter((p) => p === "B")).toHaveLength(4); expect(r.read).toBe(r.site === "B"); }
      }
      expect(verdict(r, 0)).not.toBeNull();
    }
  });
  it("before the plant only defenders who are at the site fight", () => {
    const rng = new Rng(6);
    for (let i = 0; i < 30; i++) {
      const s = sim(rng);
      while (s.step(rng)) { /* play */ }
      for (const r of s.rounds) {
        const def = s.teams[1 - r.attacker].ids;
        r.feed!.forEach(([k, v], j) => {
          if (r.plantAfter != null && j >= r.plantAfter) return;
          const id = def.includes(k) ? k : v;
          expect(r.arr![def.indexOf(id)]).toBeLessThanOrEqual(j);
        });
      }
    }
  });
  it("cards counter each other, and a stack lives or dies by the guess", () => {
    const std = rate({ approach: "split", site: "A" }, { setup: "standar" });
    const right = rate({ approach: "split", site: "A" }, { setup: "stack", stackSite: "A" }), wrong = rate({ approach: "split", site: "A" }, { setup: "stack", stackSite: "B" });
    expect(right).toBeLessThan(std - 0.08);
    expect(wrong).toBeGreaterThan(std + 0.05);
    expect(rate({ approach: "default", site: "A" }, { setup: "agresif" })).toBeGreaterThan(rate({ approach: "rush", site: "A" }, { setup: "agresif" }) + 0.08);
    expect(rate({ approach: "rush", site: "A" }, { setup: "retake" })).toBeGreaterThan(rate({ approach: "default", site: "A" }, { setup: "retake" }) + 0.03);
  }, 60_000);
  it("posts always place five players and a stack fills its site", () => {
    for (const m of ["ascent", "haven"]) for (const c of ["standar", "stackA", "stackB", "agresif", "retake"] as const) {
      const p = postsFor(toDefCall(c), m);
      expect(p).toHaveLength(5);
      if (c.startsWith("stack")) expect(p.filter((x) => postSite(x) === c.slice(5)).length).toBeGreaterThanOrEqual(3);
    }
  });
  it("drilling raises a card's level", () => {
    const before = masteryOf(A, "fake");
    drillCards(A, ["fake"], 5);
    expect(masteryOf(A, "fake")).toBeGreaterThan(before);
  });
});
