import { beforeAll, describe, expect, it } from "vitest";
import { hireStaffFor, staffContractsDaily, staffRespond } from "./loans";
import { migrate } from "./migrate";
import { realTier2Teams } from "./realworld";
import { Rng } from "./rng";
import { isRealStaff, staffAsk, staffCompensation, staffInterest, staffLevel, staffTier } from "./staffing";
import { staffMonthly } from "./staffmarket";
import { canHire } from "./transfers";
import type { GameState, Staff, StaffRole } from "./types";
import { newGame, STAFF_ROLE_LABEL } from "./world";

const ROLES = Object.keys(STAFF_ROLE_LABEL) as StaffRole[];
const free = (g: GameState) => Object.values(g.staff).filter((s) => !s.teamId);
const opts = { managerName: "Tes", nationality: "ID", region: "pacific" as const, teamIndex: 3, seed: 7 };
const clone = (g: GameState) => structuredClone(g);

describe("staff market", () => {
  let vct: GameState, org: GameState;
  beforeAll(() => {
    vct = newGame(opts);
    org = newGame({ ...opts, newOrg: { name: "Tes Org", short: "TES", colors: ["#111111", "#eeeeee"], homePool: "Indonesia" } });
  });

  it("opens with hundreds of free staff: every role in every tier, real ones included", () => {
    const f = free(vct);
    expect(f.length).toBeGreaterThan(400);
    for (const r of ROLES) for (const t of [1, 2, 3]) expect(f.filter((s) => s.role === r && staffTier(s) === t).length).toBeGreaterThan(1);
    expect(f.filter(isRealStaff).length).toBeGreaterThan(10);
    expect(Object.values(vct.staff).filter(isRealStaff).length).toBeGreaterThan(400);
  });

  it("a new organisation can hire tier-3 staff in every role, cheaply, but not a VCT-class name", () => {
    for (const s of free(org).filter((x) => staffTier(x) === 3)) expect(["antusias", "tertarik"]).toContain(staffInterest(org, s).mood);
    for (const r of ROLES.filter((x) => x !== "headCoach")) {
      const ok = free(org).filter((s) => s.role === r && !canHire(org, s));
      expect(ok.length).toBeGreaterThan(20);
      expect(Math.min(...ok.map((s) => staffAsk(org, s)))).toBeLessThan(8000);
    }
    const star = free(org).sort((a, b) => b.reputation - a.reputation)[0];
    expect(staffInterest(org, star).mood).toBe("tolak");
    expect(staffInterest(vct, star).gap).toBeLessThan(staffInterest(org, star).gap);
    // its first coach is a beginner
    const hc = org.teams[org.userTeamId].staffIds.map((id) => org.staff[id]).find((s) => s.role === "headCoach")!;
    expect(staffTier(hc)).toBe(3);
  });

  it("better staff ask for more, and doubt costs a premium", () => {
    const avg = (t: number) => { const l = free(vct).filter((s) => staffTier(s) === t).map((s) => staffAsk(vct, s)); return l.reduce((a, b) => a + b, 0) / l.length; };
    expect(avg(1)).toBeGreaterThan(avg(2) * 1.7);
    expect(avg(2)).toBeGreaterThan(avg(3) * 1.7);
  });

  it("buying a real coach out of a contract costs compensation and his club replaces him", () => {
    const g = clone(vct), me = g.teams[g.userTeamId];
    const s = Object.values(g.staff).find((x) => isRealStaff(x) && x.teamId && g.teams[x.teamId].tier === 2 && x.role === "headCoach" && staffInterest(g, x).mood !== "tolak")!;
    const from = g.teams[s.teamId!], fee = staffCompensation(g, s), bal = me.balance;
    expect(fee).toBeGreaterThan(0);
    hireStaffFor(g, new Rng(1), s, staffAsk(g, s), 2);
    expect(me.staffIds).toContain(s.id);
    expect(from.staffIds).not.toContain(s.id);
    expect(me.balance).toBe(bal - fee);
    expect(s.past!.at(-1)).toContain(from.name);
    expect(from.staffIds.some((id) => g.staff[id].role === "headCoach" && g.staff[id].teamId === from.id)).toBe(true);
  });

  it("a contract signed in December covers the coming season", () => {
    const g = clone(vct);
    const s = free(g).find((x) => x.role === "psychologist" && staffTier(x) === 3)!;
    expect(staffRespond(g, s, staffAsk(g, s), 2, 3).accept).toBe(true);
    hireStaffFor(g, new Rng(1), s, 9000, 1);
    expect(s.contractEnd).toBe("2027-11-30");
  });

  it("stays the same size over years and keeps every club's staff list consistent", () => {
    const g = clone(vct), rng = new Rng(3), n0 = free(g).length;
    for (let m = 0; m < 48; m++) {
      const y = 2027 + Math.floor(m / 12), mo = String((m % 12) + 1).padStart(2, "0");
      g.date = `${y}-${mo}-01`;
      if (mo === "12") staffContractsDaily(g, rng);
      staffMonthly(g, rng);
    }
    expect(Math.abs(free(g).length - n0) / n0).toBeLessThan(0.3);
    const listed = new Set<string>();
    for (const t of Object.values(g.teams)) for (const id of t.staffIds) { expect(g.staff[id]?.teamId).toBe(t.id); expect(listed.has(id)).toBe(false); listed.add(id); }
    for (const s of Object.values(g.staff) as Staff[]) { if (s.teamId) expect(listed.has(s.id)).toBe(true); expect(staffLevel(s)).toBeLessThanOrEqual(20); }
  });

  it("older saves get the new market once, and own staff keep their wage", () => {
    const g = clone(vct);
    delete g.staffMarket;
    for (const s of free(g).slice(20)) delete g.staff[s.id];
    const mine = g.teams[g.userTeamId].staffIds.map((id) => g.staff[id].wage);
    migrate(g);
    const n = free(g).length;
    expect(n).toBeGreaterThan(400);
    expect(g.teams[g.userTeamId].staffIds.map((id) => g.staff[id].wage)).toEqual(mine);
    migrate(g);
    expect(free(g).length).toBe(n);
  });

  it("an established tier-2 club has tier-2 staff within reach", () => {
    const g = newGame({ ...opts, tier2Team: realTier2Teams("pacific")[0].id });
    expect(free(g).filter((s) => staffTier(s) === 2 && staffInterest(g, s).mood !== "tolak").length).toBeGreaterThan(40);
  });
});
