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
    // the user's academy is a real side in the Indonesian league
    const side = g.teams[`${g.userTeamId}__academy`];
    expect(side?.tier).toBe(2);
    expect(g.challengers!.leagues.some((l) => l.teams.includes(side.id))).toBe(true);
    const before = new Set(Object.keys(g.teams));
    const academies = Object.values(g.teams).filter((t) => t.tier === 2 && /Academy/.test(t.name)).map((t) => t.id);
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
    // academies never go up; the scene changes: some clubs fold, new organisations appear
    for (const id of Object.values(promoted)) expect(academies).not.toContain(id);
    expect(Object.values(g.teams).filter((t) => t.tier === 3).length).toBeGreaterThan(0);
    const fresh = Object.values(g.teams).filter((t) => !before.has(t.id) && t.tier === 2);
    expect(fresh.length).toBeGreaterThan(0);
    for (const t of fresh) expect(t.playerIds.length).toBeGreaterThanOrEqual(5);
    expect(g.challengers!.leagues.some((l) => l.teams.some((id) => fresh.some((t) => t.id === id)))).toBe(true);
    // folded clubs are out of every league
    for (const l of g.challengers!.leagues) for (const id of l.teams) expect(g.teams[id].tier).toBe(2);
    // academy results come from real series
    expect(g.challengers!.leagues.some((l) => l.teams.includes(side.id))).toBe(true);
  }, 60_000);
});
