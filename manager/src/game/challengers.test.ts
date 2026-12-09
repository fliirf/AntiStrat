import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { REGIONS } from "./opens";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("Challengers and the VCT 2027 Opens", () => {
  it("runs the 2027 Opens (Open Qualifier, Qualifier Playoffs, LCQ) for Kickoff and every Cup", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7 });
    const rng = new Rng(g.rngSeed);
    expect(g.ruleset).toBe("2027");
    const names = g.challengers!.leagues.filter((l) => l.region === "pacific").map((l) => l.name);
    expect(names).toContain("Indonesia");
    expect(g.challengers!.leagues.every((l) => l.teams.length >= 4 && l.teams.length <= 10)).toBe(true);
    // VCT 2027 has no academy rosters: no academy side for the user, every academy side folded
    expect(g.teams[`${g.userTeamId}__academy`]).toBeUndefined();
    // youth and university teams for the Youth & Campus circuit, never in the Opens
    const youth = Object.values(g.teams).filter((t) => t.youth && t.region === g.region);
    expect(youth.length).toBe(8);
    // Cups start without a field
    const cups = g.comps.filter((c) => /stage[12]-/.test(c.id));
    expect(cups.length).toBe(8);
    expect(cups.every((c) => c.pending && c.short.startsWith("Cup"))).toBe(true);
    const before = new Set(Object.keys(g.teams));
    const academies = Object.values(g.teams).filter((t) => t.tier === 2 && /Academy/.test(t.name)).map((t) => t.id);
    let cupFields: Record<string, string[]> = {};
    const youthDone = new Set<string>();
    for (let day = 0; day < 450 && (g.season === 2027 || g.date < "2027-12-10"); day++) {
      const r = advanceDay(g, rng);
      for (const c of g.comps) if (/stage[12]-/.test(c.id) && c.field && !c.pending) cupFields[c.id] = [...c.field];
      for (const c of g.comps) if (c.tier2?.kind === "youth" && c.status === "done") youthDone.add(c.id);
      if (r.stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
      if (r.stop === "gameover") break;
    }
    expect(g.season).toBe(2028);
    // every Cup of 2027 was drawn with twelve teams; four places came from each region's Opens
    expect(Object.keys(cupFields)).toHaveLength(8);
    for (const f of Object.values(cupFields)) expect(new Set(f).size).toBe(12);
    // no Challengers league weeks in the 2027 rules: tier 2 is the Opens and the circuit
    expect(g.challengers!.leagues.every((l) => l.series.length === 0)).toBe(true);
    // the November Opens gave out the non-partner Kickoff places (China: 2)
    const st = g.opensState!;
    expect(st.season).toBe(2028);
    for (const r of REGIONS) {
      const q = st.qualified![`kickoff:${r}`]!;
      expect(q).toHaveLength(r === "china" ? 2 : 4);
      for (const id of q) expect(g.teams[id].tier).toBeUndefined();
      const vct = Object.values(g.teams).filter((t) => !t.tier && t.region === r);
      expect(vct).toHaveLength(12);
      // Kickoff 2028 is drawn from exactly that league
      const ko = g.comps.find((c) => c.id === (r === g.region ? "kickoff-2028" : `${r}-kickoff-2028`))!;
      expect(new Set(ko.seeds)).toEqual(new Set(vct.map((t) => t.id)));
      // sub-regional Qualifier Playoffs: 8 teams, double elimination, ten series
      const pos = g.comps.filter((c) => c.tier2?.kind === "po" && c.tier2.cycle === "kickoff" && c.region === r);
      expect(pos.length).toBe(r === "china" ? 1 : 3);
      for (const c of pos) {
        expect(c.seeds).toHaveLength(8);
        expect(g.fixtures.filter((f) => f.compId === c.id)).toHaveLength(10);
      }
    }
    const opensSeeds = g.comps.filter((c) => c.tier2 && c.tier2.kind !== "circuit" && c.tier2.kind !== "youth").flatMap((c) => c.seeds ?? []);
    // academies and youth teams never enter the Opens; the Youth & Campus Cups ran
    for (const id of opensSeeds) expect(academies).not.toContain(id);
    for (const id of opensSeeds) expect(g.teams[id]?.youth).toBeUndefined();
    expect(youthDone.size).toBe(4);
    expect(g.challengers!.season).toBe(2028);
    // the scene changes: some clubs fold, new organisations appear
    expect(Object.values(g.teams).filter((t) => t.tier === 3).length).toBeGreaterThan(0);
    const fresh = Object.values(g.teams).filter((t) => !before.has(t.id) && t.tier === 2);
    expect(fresh.length).toBeGreaterThan(0);
    for (const t of fresh) expect(t.playerIds.length).toBeGreaterThanOrEqual(5);
    expect(g.teams[`${g.userTeamId}__academy`]).toBeUndefined();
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
