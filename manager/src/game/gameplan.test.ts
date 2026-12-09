import { describe, expect, it } from "vitest";
import type { MapPlan } from "./gameplan";
import { Rng } from "./rng";
import { lineupFor, simTeam, simulateMap } from "./sim";
import { newGame } from "./world";

describe("game plans", () => {
  const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
  const [A, B] = Object.values(g.teams).filter((t) => !t.tier && t.region === "emea");
  /** A's attack-round win rate with these plans (pistols excluded). */
  const rate = (pa: Partial<MapPlan["atk"]>, pd: Partial<MapPlan["def"]>, maps = 600) => {
    let w = 0, tot = 0;
    for (let i = 0; i < maps; i++) {
      const rng = new Rng(500 + i);
      const a = simTeam(g, A, lineupFor(g, A), "ascent"), b = simTeam(g, B, lineupFor(g, B), "ascent");
      a.plan = { atk: { approach: "split", sites: { A: 50, B: 50 }, call: "tengah", ...pa }, def: { setup: "standar", rotate: "sabar", adapt: false } };
      b.plan = { atk: { approach: "split", sites: { A: 50, B: 50 }, call: "tengah" }, def: { setup: "standar", rotate: "sabar", adapt: false, ...pd } };
      for (const r of simulateMap(rng, a, b, "ascent").rounds) if (r.attacker === 0 && r.no !== 1 && r.no !== 13) { tot++; if (r.winner === 0) w++; }
    }
    return w / tot;
  };
  it("every approach has a counter, and predictable attacks get stacked", () => {
    const rushAgg = rate({ approach: "rush" }, { setup: "agresif" }), defAgg = rate({ approach: "default" }, { setup: "agresif" });
    expect(defAgg).toBeGreaterThan(rushAgg + 0.03);
    const rushRet = rate({ approach: "rush" }, { setup: "retake" }), defRet = rate({ approach: "default" }, { setup: "retake" });
    expect(rushRet).toBeGreaterThan(defRet + 0.01);
    const fakeFast = rate({ approach: "fake" }, { rotate: "cepat" }), fakeSlow = rate({ approach: "fake" }, { rotate: "sabar" });
    expect(fakeFast).toBeGreaterThan(fakeSlow + 0.01);
    const oneSite = rate({ sites: { A: 100, B: 0 } }, { adapt: true }), mixed = rate({ sites: { A: 50, B: 50 } }, { adapt: true });
    expect(mixed).toBeGreaterThan(oneSite + 0.01);
    console.log({ rushAgg, defAgg, rushRet, defRet, fakeFast, fakeSlow, oneSite, mixed });
  }, 120_000);
});
