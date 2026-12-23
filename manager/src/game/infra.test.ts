import { describe, expect, it } from "vitest";
import { academyCandidates, academyPlayers, capacity, holdTrial, joinAcademy, openAcademy, trialBlock, trialPlayers } from "./academy";
import { advanceDay } from "./advance";
import { askBoard } from "./board";
import { addDays } from "./dates";
import { FIN } from "./finance";
import { advice, buildBlock, cancelProject, clubFx, clubPays, EQUIP, fxOf, giveGrant, infraDaily, infraMonthly, infraOf, infraTodos, infraUpkeep, infraWeekly, itemCost, levelOf, rating, renew, repair, seedInfra, sell, startProject, SAFE_MONTHS, wageMonthsAfter } from "./infra";
import { Rng } from "./rng";
import type { Team } from "./types";
import { newGame } from "./world";

const game = () => newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 2, seed: 7, world: "asli" });
const finish = (g: ReturnType<typeof game>) => { g.date = infraOf(g.teams[g.userTeamId]).projects.reduce((d, p) => (p.end > d ? p.end : d), g.date); infraDaily(g); };

describe("facilities", () => {
  it("items worked out from a rating keep that rating, its effects and roughly its running cost", () => {
    for (let f = 1; f <= 5; f++) for (const id of ["a", "prx", "rrq", "loud", "x9"]) {
      const x = seedInfra(id, f);
      expect(rating(x)).toBe(f);
      for (const k of EQUIP) { expect(x.cond[k]).toBeGreaterThanOrEqual(50); expect(x.equip[k]).toBeGreaterThanOrEqual(1); }
      const fx = fxOf(x), old = 0.94 + 0.03 * f;
      expect(Math.abs((fx.mech + fx.tact) / 2 - old)).toBeLessThan(0.03);
      expect(Math.abs(fx.daily - (1 + 0.08 * f))).toBeLessThan(0.09);
      const up = infraUpkeep({ id, facilities: f, infra: x } as Team);
      expect(Math.abs(up / (FIN.facilityMonthly * f) - 1)).toBeLessThan(0.2);
    }
  });

  it("a project costs money now, takes its days, and then raises just that item", () => {
    const g = game(), t = g.teams[g.userTeamId];
    t.balance = 3e6;
    const before = levelOf(g, "pc"), bal = t.balance, fx = clubFx(g, t), cost = clubPays(g, "pc", before + 1);
    startProject(g, "pc");
    expect(t.balance).toBe(bal - cost);
    expect(levelOf(g, "pc")).toBe(before);
    expect(buildBlock(g, "pc")).toBeTruthy();
    finish(g);
    expect(levelOf(g, "pc")).toBe(before + 1);
    expect(clubFx(g, t).mech).toBeGreaterThan(fx.mech);
    expect(clubFx(g, t).tact).toBe(fx.tact);
    expect(t.facilities).toBe(rating(t.infra!));
  });

  it("the building limits rooms, and a bigger one makes space", () => {
    const g = game(), t = g.teams[g.userTeamId];
    t.balance = 1e8; t.facilities = 1; t.infra = undefined;
    startProject(g, "vod"); finish(g);
    expect(buildBlock(g, "gym")?.structural).toBe(true);
    startProject(g, "gedung"); finish(g);
    expect(buildBlock(g, "gym")).toBeNull();
    // at most two at a time; a cancelled one gives half back
    startProject(g, "gym"); startProject(g, "santai");
    expect(buildBlock(g, "pc")).toBeTruthy();
    const bal = t.balance, cost = itemCost(g, "gym", 1);
    cancelProject(g, "gym");
    expect(t.balance).toBe(bal + cost / 2);
    expect(sell(g, "vod")).toContain("dibongkar");
    expect(levelOf(g, "vod")).toBe(0);
  });

  it("worn equipment breaks, counts for less until fixed, and the GM can take over", () => {
    const g = game(), t = g.teams[g.userTeamId], rng = new Rng(3);
    t.balance = 3e6; t.infra = infraOf(t);
    t.infra.cond.kursi = 5;
    for (let i = 0; i < 60 && !t.infra.issues.length; i++) infraWeekly(g, rng);
    expect(t.infra.issues[0].key).toBe("kursi");
    expect(infraTodos(g).some((x) => x.key === "fac-kursi")).toBe(true);
    const worn = clubFx(g, t).injury;
    repair(g, "kursi"); renew(g, "kursi");
    expect(t.infra.cond.kursi).toBe(100);
    expect(clubFx(g, t).injury).toBeLessThan(worn);
    t.infra.auto = true; t.infra.cond.pc = 10;
    if (t.staffIds.some((id) => g.staff[id]?.role === "gm")) { infraWeekly(g, rng); expect(t.infra.cond.pc).toBe(100); }
  });

  it("the owner's help covers one project, up to its cap", () => {
    const g = game(), t = g.teams[g.userTeamId];
    t.balance = 1e7;
    const cost = itemCost(g, "gedung", levelOf(g, "gedung") + 1);
    giveGrant(g);
    expect(clubPays(g, "gedung", levelOf(g, "gedung") + 1)).toBeLessThan(cost);
    startProject(g, "gedung");
    expect(t.infra!.grant).toBeUndefined();
    g.owner.trust = 100;
    let ok = false;
    for (let i = 0; i < 30 && !ok; i++) { g.board = { asked: {}, fanMood: 60 }; ok = askBoard(g, new Rng(i), "facilities").ok; }
    expect(ok).toBe(true);
    expect(t.infra!.grant).toBeTruthy();
  });

  it("a player's request pays off when it is built and hurts when ignored", () => {
    const g = game(), t = g.teams[g.userTeamId], rng = new Rng(5);
    t.balance = 1e7;
    for (let i = 0; i < 40 && !t.infra?.request; i++) infraMonthly(g, rng);
    const r = t.infra!.request!, p = g.players[r.playerId];
    p.morale = 50;
    startProject(g, r.key); finish(g);
    expect(p.morale).toBe(60);
    t.infra!.request = { playerId: p.id, key: "pc", until: g.date };
    g.date = addDays(g.date, 1); infraDaily(g);
    expect(p.morale).toBe(54);
  });

  it("staff advice only names things that can be started", () => {
    const g = game();
    g.teams[g.userTeamId].balance = 3e6;
    const a = advice(g);
    expect(a.length).toBeGreaterThan(0);
    for (const x of a) expect(buildBlock(g, x.key)).toBeNull();
    // and nothing that would leave the club unable to pay wages
    g.teams[g.userTeamId].balance = 150000;
    for (const x of advice(g)) expect(wageMonthsAfter(g, clubPays(g, x.key, levelOf(g, x.key) + 1))).toBeGreaterThanOrEqual(SAFE_MONTHS);
  });

  it("a club the AI ran in between is read from its rating again", () => {
    const g = game(), t = g.teams[g.userTeamId];
    t.infra = infraOf(t); t.facilities = t.facilities === 5 ? 4 : t.facilities + 1;
    expect(rating(infraOf(t))).toBe(t.facilities);
  });
});

describe("academy facilities", () => {
  it("an old save's level carries over, the dorm adds places and a trial offers a choice", () => {
    const g = game(), t = g.teams[g.userTeamId], rng = new Rng(2);
    t.balance = 1e7;
    openAcademy(g, rng);
    g.academy!.level = 2;
    expect(capacity(g)).toBe(8);
    expect(levelOf(g, "kelas")).toBe(2);
    startProject(g, "asrama"); finish(g);
    expect(capacity(g)).toBe(10);
    expect(levelOf(g, "kelas")).toBe(2);
    g.academy!.source = "kampus"; g.academy!.cls = "sentinel";
    holdTrial(g, rng);
    expect(trialPlayers(g)).toHaveLength(4);
    expect(trialBlock(g)).toBeTruthy();
    const n = academyPlayers(g).length, pick = trialPlayers(g)[0];
    joinAcademy(g, pick);
    expect(academyPlayers(g)).toHaveLength(n + 1);
    expect(trialPlayers(g)).toHaveLength(3);
    expect(academyCandidates(g).length).toBeGreaterThan(0);
    for (let i = 0; i < 15; i++) { advanceDay(g, rng); g.pendingMatch = undefined; }
    expect(g.academy!.trial).toBeUndefined();
  });
});
