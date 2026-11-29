import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("Challengers and promotion", () => {
  it("runs both splits and Ascension, then swaps one team per region with the VCT league", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7 });
    const rng = new Rng(g.rngSeed);
    const names = g.challengers!.leagues.filter((l) => l.region === "pacific").map((l) => l.name);
    expect(names).toContain("Indonesia");
    expect(g.challengers!.leagues.every((l) => l.teams.length >= 4 && l.teams.length <= 10)).toBe(true);
    let promoted: Record<string, string | undefined> = {};
    for (let day = 0; day < 420 && g.season === 2027; day++) {
      const r = advanceDay(g, rng);
      if (g.challengers?.promoted) promoted = { ...g.challengers.promoted };
      if (r.stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
      if (r.stop === "gameover") break;
    }
    expect(g.season).toBe(2028);
    expect(Object.keys(promoted).length).toBeGreaterThanOrEqual(3);
    for (const [r, id] of Object.entries(promoted)) {
      expect(g.teams[id!].tier).toBeUndefined();
      expect(Object.values(g.teams).filter((t) => !t.tier && t.region === r)).toHaveLength(12);
    }
    expect(g.challengers!.season).toBe(2028);
    expect(g.challengers!.history!.length).toBeGreaterThan(0);
  }, 60_000);
});
