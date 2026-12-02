import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { gprRanking, stageK } from "./gpr";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("Global Power Ranking", () => {
  it("weights international playoffs above regional groups", () => {
    const f = (compId: string, round: string, group?: "A") => ({ id: "x", compId, round, date: "2027-01-01", home: "a", away: "b", bestOf: 3, ...(group ? { group } : {}) });
    expect(stageK(f("stage1-2027", "Grup A · Pekan 1", "A"))).toBeLessThan(stageK(f("masters1-2027", "Final")));
    expect(stageK(f("masters1-2027", "Final"))).toBeLessThan(stageK(f("champions-2027", "Final")));
  });

  it("moves with results through a season and keeps a weekly history", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 9 });
    const rng = new Rng(g.rngSeed);
    const start = Object.fromEntries(gprRanking(g).map((r) => [r.team.id, r.pts]));
    for (let d = 0; d < 260; d++) {
      const r = advanceDay(g, rng);
      if (r.stop === "match") {
        const fx = g.fixtures.find((x) => x.id === g.pendingMatch)!; const h = g.teams[fx.home], a = g.teams[fx.away];
        applySeries(g, fx, simulateSeriesLocal(g, rng, h, a, fx.bestOf, autoVeto(g, h, a, fx.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
    }
    const rank = gprRanking(g);
    expect(rank.length).toBeGreaterThanOrEqual(48); // a partner that missed a Cup stays in the VCT pool
    expect(rank.some((r) => Math.abs(r.pts - start[r.team.id]) > 15)).toBe(true);
    expect(rank[0].pts).toBeGreaterThan(rank[rank.length - 1].pts + 60);
    expect(g.gpr!.snaps.length).toBeGreaterThan(30);
    // international results moved the regions apart
    const reg = Object.values(g.gpr!.region);
    expect(Math.max(...reg) - Math.min(...reg)).toBeGreaterThan(5);
    // Masters winner sits near the top
    const m1 = g.comps.find((c) => c.id === "masters1-2027")!;
    expect(rank.findIndex((r) => r.team.id === m1.champion)).toBeLessThan(10);
    console.log(rank.slice(0, 8).map((r) => `${r.team.short} ${r.pts.toFixed(0)}`).join(" | "), g.gpr!.region);
  }, 60_000);
});
