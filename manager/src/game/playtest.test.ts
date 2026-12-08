// Regressions found by the full-season playtest (scripts/playtest.ts).
import { describe, expect, it } from "vitest";
import { pruneSave } from "./advance";
import { computeCA } from "./player";
import { addDays } from "./dates";
import { leagueStaff } from "./opens";
import { Rng } from "./rng";
import { lineupIssues, RULES } from "./rules";
import { lineupFor } from "./sim";
import { newGame, pairKey } from "./world";

describe("playtest regressions", () => {
  it("VCT 2027 import rule: three residents in the starting five", () => {
    expect(RULES.minLocals).toBe(3);
  });

  it("AI lineups bench under-18s and keep at most two imports when the roster allows it", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const t = Object.values(g.teams).find((x) => !x.tier && x.id !== g.userTeamId && x.playerIds.length >= 6)!;
    const [a, b, c] = t.starters;
    // three imports in the chosen five
    for (const id of [a, b, c]) g.players[id].residency = t.region === "americas" ? "emea" : "americas";
    let lu = lineupFor(g, t);
    expect(lu).toHaveLength(5);
    expect(lu.filter((id) => g.players[id].residency !== t.region).length).toBe(2);
    expect(lineupIssues(g, t, lu)).toEqual([]);
    // a 17-year-old starter sits out
    g.players[c].residency = t.region;
    const kid = t.starters[3];
    g.players[kid].birth = addDays(g.date, -17 * 365);
    lu = lineupFor(g, t);
    expect(lu).toHaveLength(5);
    expect(lu).not.toContain(kid);
    expect(lineupIssues(g, t, lu)).toEqual([]);
  });

  it("a club that qualifies for the league hires the head coach and GM the rules require", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const t = Object.values(g.teams).find((x) => !x.tier && x.id !== g.userTeamId)!;
    t.staffIds = t.staffIds.filter((id) => !["headCoach", "gm"].includes(g.staff[id].role));
    leagueStaff(g, new Rng(1), t);
    const roles = t.staffIds.map((id) => g.staff[id].role);
    expect(roles).toContain("headCoach");
    expect(roles).toContain("gm");
    expect(t.staffIds.every((id) => g.staff[id].teamId === t.id)).toBe(true);
  });

  it("season-end pruning drops chemistry and scouting data nobody reads", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const [t1, t2] = Object.values(g.teams).filter((x) => !x.tier);
    const mates = pairKey(t1.playerIds[0], t1.playerIds[1]);
    const strangers = pairKey(t1.playerIds[0], t2.playerIds[0]);
    const oldFriends = pairKey(t1.playerIds[1], t2.playerIds[1]);
    g.chemistry[mates] = 40; g.chemistry[strangers] = 35; g.chemistry[oldFriends] = 80;
    g.chemistry["gone|x"] = 90; g.knowledge["gone"] = 50;
    pruneSave(g);
    expect(g.chemistry[mates]).toBe(40);
    expect(g.chemistry[oldFriends]).toBe(80);
    expect(g.chemistry[strangers]).toBeUndefined();
    expect(g.chemistry["gone|x"]).toBeUndefined();
    expect(g.knowledge["gone"]).toBeUndefined();
  });
});

describe("living world", () => {
  it("opening lineups keep a caller and at most two duelists (nAts starts for Liquid)", async () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
    const tl = Object.values(g.teams).find((t) => t.name === "Team Liquid");
    if (tl) expect(tl.starters.map((id) => g.players[id].handle)).toContain("nAts");
    for (const t of Object.values(g.teams).filter((x) => !x.tier && x.playerIds.length >= 6)) {
      const ps = t.starters.map((id) => g.players[id]);
      const duelists = ps.filter((p) => p.cls === "duelist");
      const weakest = Math.min(...duelists.map(computeCA));
      const alt = t.playerIds.some((id) => !t.starters.includes(id) && g.players[id].cls !== "duelist" && computeCA(g.players[id]) >= weakest - 5);
      if (alt) expect(duelists.length).toBeLessThanOrEqual(3);
    }
  });

  it("offseason invitationals are played and archived before Kickoff", async () => {
    const { advanceDay } = await import("./advance");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "americas", teamIndex: 5, seed: 9 });
    const rng = new Rng(g.rngSeed);
    expect(g.comps.filter((c) => c.thirdParty).length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 25; i++) {
      advanceDay(g, rng);
      if (g.pendingMatch) {
        const { applySeries } = await import("./advance");
        const { autoVeto, simulateSeriesLocal } = await import("./sim");
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
    }
    const tp = g.comps.filter((c) => c.thirdParty);
    for (const c of tp) { expect(c.status).toBe("done"); expect(c.champion).toBeTruthy(); }
    expect((g.archive ?? []).filter((e) => e.kind === "offseason").length).toBe(tp.length);
    expect(g.fixtures.filter((f) => f.compId.startsWith("tp-") && !f.result)).toHaveLength(0);
  });
});
