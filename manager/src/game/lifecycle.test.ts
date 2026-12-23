import { describe, expect, it } from "vitest";
import { isProspect, openCircuitMonthly, persuade, prospectDropouts, retireBase, retireChance, seasonRegens, seasonRetirements } from "./lifecycle";
import { computeCA } from "./player";
import { Rng } from "./rng";
import { newGame } from "./world";

describe("retirement and regens", () => {
  it("retirement chance follows the real-data age table and the player's situation", () => {
    expect(retireBase(21)).toBe(0);
    expect(retireBase(24)).toBeCloseTo(0.06);
    expect(retireBase(26)).toBeCloseTo(0.19);
    expect(retireBase(28)).toBeCloseTo(0.34);
    expect(retireBase(33)).toBeCloseTo(0.55);
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 31 });
    const p = Object.values(g.players).find((x) => x.teamId === g.userTeamId)!;
    p.birth = "1998-01-01"; // 28
    const base = retireChance(g, p).p;
    p.retireThinking = true;
    persuade(g, new Rng(1), p);
    if (p.retireTalk === "bujuk") expect(retireChance(g, p).p).toBeLessThan(base);
    p.retireTalk = "kontrak";
    expect(retireChance(g, p).p).toBeLessThan(base);
  });

  it("regens top up every region so the world keeps its size", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 32 });
    const rng = new Rng(5);
    const before = Object.keys(g.players).length;
    for (let y = 0; y < 3; y++) {
      for (const p of Object.values(g.players)) p.birth = `${Number(p.birth.slice(0, 4)) - 1}${p.birth.slice(4)}`; // everyone a year older
      const out = seasonRetirements(g, rng);
      seasonRegens(g, rng, out);
    }
    const after = Object.keys(g.players).length;
    // no signings or development in this test, so the prospect pool runs a little high; the crowding rule keeps it bounded
    expect(Math.abs(after - before) / before).toBeLessThan(0.45);
    for (const r of ["americas", "emea", "china"]) expect(Object.values(g.players).some((p) => p.residency === r && p.story?.length && p.tier === "challengers")).toBe(true);
    expect(Object.values(g.staff).some((s) => s.name.includes('"'))).toBe(true); // a retired player became staff
  });

  it("prospects form open qualifier squads, and the ones who stall drop out", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 33 });
    const rng = new Rng(9);
    openCircuitMonthly(g, rng);
    for (const r of ["americas", "emea", "pacific", "china"]) {
      const pool = Object.values(g.players).filter((p) => p.residency === r && isProspect(p));
      const squads = new Set(pool.map((p) => p.oqTeam).filter(Boolean));
      expect(squads.size).toBeGreaterThanOrEqual(3);
      for (const s of squads) expect(pool.filter((p) => p.oqTeam === s).length).toBeLessThanOrEqual(5);
    }
    // old prospects who stopped improving: most give up; young improving ones mostly stay
    const pool = Object.values(g.players).filter(isProspect);
    const stalled = pool.slice(0, 30), young = pool.slice(30, 60);
    for (const p of stalled) { p.birth = "2001-03-01"; p.regenSeason = g.season - 3; p.caHistory = Array.from({ length: 12 }, () => ({ date: g.date, ca: computeCA(p) })); }
    for (const p of young) { p.birth = "2009-03-01"; p.regenSeason = g.season; p.caHistory = Array.from({ length: 12 }, (_, i) => ({ date: g.date, ca: computeCA(p) - 12 + i })); }
    prospectDropouts(g, rng);
    const gone = (xs: typeof pool) => xs.filter((p) => !g.players[p.id] || p.inactiveUntil).length;
    expect(gone(stalled)).toBeGreaterThan(20);
    expect(gone(young)).toBeLessThan(10);
  });
});
