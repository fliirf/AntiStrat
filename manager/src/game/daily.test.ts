import { beforeEach, describe, expect, it } from "vitest";
import { advanceDay, welcome } from "./advance";
import { answerItem, chooseProgram, chooseScrim, mustSee, openItems, settleDue, staffAnswer } from "./agenda";
import { daily, weekAhead } from "./daily";

import { delegated, dutyStaff } from "./delegate";
import { drillDay, fadeCards } from "./drills";
import { drillCards, masteryOf } from "./gameplan";
import { guide, phase, phaseTasks } from "./phase";
import { matchProgram, programOf, PROGRAMS } from "./programs";
import { Rng } from "./rng";
import { bookingView, partners, scrimLog } from "./scrims";
import { missionStaff, sendScout } from "./scoutmissions";
import { campNow, campToday, startCamp } from "./travel";
import type { GameState } from "./types";
import { newGame } from "./world";

const make = () => { const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 42 }); welcome(g); return g; };
const run = (g: GameState, rng: Rng, days: number, each?: () => void) => { for (let i = 0; i < days; i++) { advanceDay(g, rng); each?.(); } };
const starters = (g: GameState) => g.teams[g.userTeamId].starters.map((id) => g.players[id]);
const fatigue = (g: GameState) => starters(g).reduce((s, p) => s + p.fatigue, 0) / 5;

let g: GameState, rng: Rng;
beforeEach(() => { g = make(); rng = new Rng(7); });

describe("daily work", () => {
  it("opens with a training meeting and a scrim booking that a new manager can act on", () => {
    expect(openItems(g).map((x) => x.kind).sort()).toEqual(["rapat", "scrim"]);
    expect(mustSee(g)).toHaveLength(2);
    expect(guide(g)!.some((s) => !s.done)).toBe(true);
    expect(phase(g).key).toBe("offseason");
    expect(phaseTasks(g).length).toBeGreaterThan(2);
    const x = openItems(g).find((y) => y.kind === "rapat")!;
    answerItem(g, rng, x.id, x.d.keys!.indexOf("mekanik"));
    expect(matchProgram(g.teams[g.userTeamId].tactics.training)?.key).toBe("mekanik");
    expect(x.chosen).toBeDefined();
  });

  it("never blocks the calendar: staff settle what is left open", () => {
    settleDue(g, rng);
    expect(openItems(g)).toHaveLength(0);
    expect(daily(g).items.every((x) => x.auto && x.outcome)).toBe(true);
  });

  it("brings work most weeks of the offseason", { timeout: 20_000 }, () => {
    let quiet = 0, worst = 0;
    run(g, rng, 35, () => { const n = openItems(g).length; quiet = n ? 0 : quiet + 1; worst = Math.max(worst, quiet); });
    expect(worst).toBeLessThanOrEqual(6);
    expect(daily(g).log.length).toBeGreaterThan(20);
  });

  it("a heavy programme tires players, recovery rests them, and the forecast agrees", () => {
    const h = make(), rh = new Rng(7);
    for (const p of starters(g).concat(starters(h))) p.fatigue = 35;
    const keep = (x: GameState, key: "scrim" | "pemulihan") => { const p = programOf(key)!, t = x.teams[x.userTeamId].tactics.training; t.week = p.week.map((d) => [...d]); t.intensity = p.intensity; daily(x).items = []; daily(x).missions = []; };
    const heavy = weekAhead(g, programOf("scrim")!.week, 65, 35), light = weekAhead(g, programOf("pemulihan")!.week, 40, 35);
    run(g, rng, 7, () => keep(g, "scrim")); run(h, rh, 7, () => keep(h, "pemulihan"));
    expect(fatigue(g)).toBeGreaterThan(fatigue(h) + 10);
    expect(heavy).toBeGreaterThan(light + 10);
  });

  it("a light individual load keeps a player fresher than a heavy one", () => {
    const [a, b] = starters(g);
    a.fatigue = b.fatigue = 30; a.load = "ringan"; b.load = "berat";
    run(g, rng, 6);
    expect(b.fatigue).toBeGreaterThan(a.fatigue + 4);
  });

  it("scrims need a partner that agrees, and are played on their day", () => {
    chooseProgram(g, rng, "scrim");
    for (const p of partners(g)) if (!bookingView(g).partner) chooseScrim(g, rng, p.team.id);
    if (!bookingView(g).partner) chooseScrim(g, rng, "auto");
    expect(bookingView(g).partner).toBeTruthy();
    expect(openItems(g).some((x) => x.kind === "scrim")).toBe(false);
    run(g, rng, 3);
    expect(scrimLog(g).filter((l) => l.map !== "-").length).toBeGreaterThan(0);
  });

  it("drilled cards get sharp and others fade", () => {
    const t = g.teams[g.userTeamId];
    daily(g).drill = ["rush"];
    drillCards(t, ["agresif"], 30);
    const before = masteryOf(t, "rush"), other = masteryOf(t, "agresif");
    for (let w = 0; w < 6; w++) { for (let d = 0; d < 3; d++) drillDay(g, ["playbook", "utility"], 1); fadeCards(g); }
    expect(masteryOf(t, "rush")).toBeGreaterThan(before + 12);
    expect(masteryOf(t, "agresif")).toBeLessThan(other);
  });

  it("delegated duties run without the manager", () => {
    for (const k of ["latihan", "scrim", "evaluasi", "keuangan"] as const) if (dutyStaff(g, k)) daily(g).delegate[k] = true;
    for (const x of openItems(g)) staffAnswer(g, rng, x.id);
    expect(delegated(g, "latihan")).toBe(true);
    const kinds = new Set<string>();
    run(g, rng, 14, () => openItems(g).forEach((x) => kinds.add(x.kind)));
    expect(kinds.has("rapat") || kinds.has("scrim")).toBe(false);
    expect(PROGRAMS.some((p) => p.key === matchProgram(g.teams[g.userTeamId].tactics.training)?.key)).toBe(true);
  });

  it("a scout comes back with names", () => {
    const s = missionStaff(g).free[0];
    expect(s).toBeTruthy();
    const money = g.teams[g.userTeamId].balance;
    expect(sendScout(g, s.id, { brief: "bakat", area: g.region, deep: false })).toBeNull();
    expect(g.teams[g.userTeamId].balance).toBeLessThan(money);
    let leads = 0;
    run(g, rng, 16, () => openItems(g).forEach((x) => { leads = Math.max(leads, x.d.leads?.length ?? 0); }));
    expect(leads).toBeGreaterThan(0);
    expect(missionStaff(g).free.some((x) => x.id === s.id)).toBe(true);
  });

  it("a bootcamp replaces the week's sessions until it ends", () => {
    expect(startCamp(g, "markas", "mekanik", 5)).toBeNull();
    expect(campToday(g, g.date)).toEqual(["aim", "aim"]);
    run(g, rng, 5);
    expect(campNow(g)).toBeUndefined();
  });
});
