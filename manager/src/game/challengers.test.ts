import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { REGIONS } from "./opens";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("Challengers and the VCT 2027 Opens", () => {
  it("plays Challengers, fills every Cup through the Open Playoffs and reopens Kickoff places in the offseason", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7 });
    const rng = new Rng(g.rngSeed);
    expect(g.ruleset).toBe("2027");
    const names = g.challengers!.leagues.filter((l) => l.region === "pacific").map((l) => l.name);
    expect(names).toContain("Indonesia");
    expect(g.challengers!.leagues.every((l) => l.teams.length >= 4 && l.teams.length <= 10)).toBe(true);
    // the user's academy is a real side in the Indonesian league
    const side = g.teams[`${g.userTeamId}__academy`];
    expect(side?.tier).toBe(2);
    expect(g.challengers!.leagues.some((l) => l.teams.includes(side.id))).toBe(true);
    // Cups start without a field
    const cups = g.comps.filter((c) => /stage[12]-/.test(c.id));
    expect(cups.length).toBe(8);
    expect(cups.every((c) => c.pending && c.short.startsWith("Cup"))).toBe(true);
    const before = new Set(Object.keys(g.teams));
    const academies = Object.values(g.teams).filter((t) => t.tier === 2 && /Academy/.test(t.name)).map((t) => t.id);
    let cupFields: Record<string, string[]> = {};
    for (let day = 0; day < 420 && g.season === 2027; day++) {
      const r = advanceDay(g, rng);
      for (const c of g.comps) if (/stage[12]-/.test(c.id) && c.field && !c.pending) cupFields[c.id] = [...c.field];
      if (r.stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
      if (r.stop === "gameover") break;
    }
    expect(g.season).toBe(2028);
    // every Cup of 2027 was drawn with twelve teams; Open Playoffs were played for each
    expect(Object.keys(cupFields)).toHaveLength(8);
    for (const f of Object.values(cupFields)) expect(new Set(f).size).toBe(12);
    const o27 = g.opens![2027];
    expect(o27.filter((b) => b.id.startsWith("op-"))).toHaveLength(8);
    for (const b of o27) expect(b.qualified).toHaveLength(4);
    // the offseason Open Qualifier gave out the non-partner Kickoff places
    const oq = g.opens![2028];
    expect(oq).toHaveLength(4);
    for (const r of REGIONS) {
      const vct = Object.values(g.teams).filter((t) => !t.tier && t.region === r);
      expect(vct).toHaveLength(12);
      const b = oq.find((x) => x.region === r)!;
      for (const id of b.qualified) expect(g.teams[id].tier).toBeUndefined();
      for (const id of b.entrants.filter((x) => !b.qualified.includes(x))) if (id !== g.userTeamId) expect(g.teams[id].tier).not.toBeUndefined();
      // Kickoff 2028 is drawn from exactly that league
      const ko = g.comps.find((c) => c.id === (r === g.region ? "kickoff-2028" : `${r}-kickoff-2028`))!;
      expect(new Set(ko.seeds)).toEqual(new Set(vct.map((t) => t.id)));
    }
    // academies never enter the Opens
    for (const b of [...o27, ...oq]) for (const id of b.entrants) expect(academies).not.toContain(id);
    expect(g.challengers!.season).toBe(2028);
    // the scene changes: some clubs fold, new organisations appear
    expect(Object.values(g.teams).filter((t) => t.tier === 3).length).toBeGreaterThan(0);
    const fresh = Object.values(g.teams).filter((t) => !before.has(t.id) && t.tier === 2);
    expect(fresh.length).toBeGreaterThan(0);
    for (const t of fresh) expect(t.playerIds.length).toBeGreaterThanOrEqual(5);
    for (const l of g.challengers!.leagues) for (const id of l.teams) expect(g.teams[id].tier).toBe(2);
    expect(g.challengers!.leagues.some((l) => l.teams.includes(side.id))).toBe(true);
    // awards: every finished VCT competition has an MVP; finals with one decider have a Final MVP
    const vctArc = g.archive!.filter((e) => e.season === 2027 && (e.kind === "event" || e.kind === "league"));
    expect(vctArc.length).toBeGreaterThanOrEqual(15);
    for (const e of vctArc) expect(e.awards?.mvp).toBeTruthy();
    expect(vctArc.filter((e) => e.awards?.finalMvp).length).toBeGreaterThanOrEqual(10);
    const sa = g.seasonAwards![2027];
    expect(sa.mvp).toBeTruthy();
    expect(sa.allPro).toHaveLength(5);
    expect(new Set(sa.allPro.map((a) => a.id)).size).toBe(5);
    expect(g.players[sa.mvp!.id].honours![0]).toBeTruthy();
    console.log("awards", sa.mvp?.name, sa.allPro.map((a) => a.name + ":" + a.note).join(","), sa.rookie?.name, vctArc.map((e) => e.short + "=" + e.awards?.mvp?.name + "/" + (e.awards?.finalMvp?.name ?? "-")).join(" "));
  }, 90_000);
});
