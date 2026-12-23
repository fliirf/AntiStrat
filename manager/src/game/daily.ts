// The manager's daily work: state, the training day, and what the club spends on running it.
// The user's team trains day by day: today's two sessions, a day off, a match or a bootcamp day each
// change fatigue, map familiarity and chemistry on that day, and the week's real sessions (not the
// template) decide how much the players grow on Monday (advance.ts weeklyTraining).
import { MAP_NAMES, MAP_POOL } from "./data/agents";
import type { Duty } from "./delegate";
import { addDays, ageOn, weekday } from "./dates";
import { drillDay, fadeCards } from "./drills";
import { ledger } from "./inbox";
import { planOf, type WeekPlan } from "./programs";
import { clamp, type Rng } from "./rng";
import { teamChemistry } from "./sim";
import { clubFx } from "./infra";
import { sponsorHours } from "./sponsors";
import { playScrim, scrimsLeftThisWeek } from "./scrims";
import { SESSION_LABEL } from "./tactics";
import { campToday } from "./travel";
import type { AttrKey, GameState, Player, SessionKind, Team } from "./types";
import { pairKey } from "./world";

export type LoadLevel = "ringan" | "normal" | "berat";
export const LOAD: Record<LoadLevel, { label: string; fatigue: number; dev: number; help: string }> = {
  ringan: { label: "Ringan", fatigue: 0.6, dev: 0.85, help: "Kelelahan jauh lebih kecil, perkembangan 15% lebih lambat." },
  normal: { label: "Normal", fatigue: 1, dev: 1, help: "Ikut program tim apa adanya." },
  berat: { label: "Berat", fatigue: 1.3, dev: 1.12, help: "Perkembangan 12% lebih cepat, kelelahan 30% lebih besar." },
};

export type BudgetLine = "fisik" | "scrim" | "scouting";
export type BudgetLevel = 0 | 1 | 2;
export const BUDGET: Record<BudgetLine, { label: string; levels: [string, string, string] }> = {
  fisik: { label: "Kebugaran", levels: ["Pemulihan harian 20% lebih lambat", "Pemulihan normal", "Fisio dan gizi: pemulihan 25% lebih cepat"] },
  scrim: { label: "Scrim & analisis", levels: ["Partner lebih sering menolak, hasil scrim 15% lebih kecil", "Akses scrim normal", "Partner lebih sering mau, hasil scrim 20% lebih besar"] },
  scouting: { label: "Scouting", levels: ["Misi 30% lebih lama", "Misi normal", "Misi 30% lebih cepat dan satu nama tambahan"] },
};

export interface DayLog { date: string; text: string; tone?: "good" | "bad" | "warn" }
export interface Snap { date: string; mek: number; tak: number; men: number; chem: number; fam: number; fat: number }

export interface DailyState {
  team: string;                                   // club this state belongs to
  delegate: Partial<Record<Duty, boolean>>;
  pace: "harian" | "kerja" | "penting";           // when Lanjut stops: every day, when there is work, only big things
  items: import("./agenda").WorkItem[];           // newest first
  log: DayLog[];                                  // newest first
  done: SessionKind[];                            // sessions held since Monday
  days: number;                                   // days counted since Monday
  last?: { load: number; hours: number; rest: number };   // the finished week, for wellbeing
  rate: Record<string, [number, number]>;         // training rating this week: sum, days
  lastRate: Record<string, number>;               // last week's average
  rest: Record<string, string>;                   // player -> last day of individual leave
  mapFocusUntil?: string;                         // set by a decision: the focus ends by itself
  mapFocus?: string;                              // map the playbook sessions work on; absent = all maps
  drill?: import("./gameplan").CardKey[];                               // round cards the playbook sessions drill
  fix?: { attrs: AttrKey[]; label: string; until: string };  // what the match review set out to improve
  scrim?: import("./scrims").ScrimBooking;
  budget: Record<BudgetLine, BudgetLevel>;
  missions: import("./scoutmissions").Mission[];
  snap?: Snap; prevSnap?: Snap;
  seen?: string[];                                // beginner guide: pages opened
  guideOff?: boolean;
  lastEvent?: string; recent: string[];           // situations: last date and recent templates
  marks: Record<string, string>;                  // one-off meetings already held
}

export function daily(g: GameState): DailyState {
  if (!g.daily || g.daily.team !== g.userTeamId) {
    const old = g.daily;
    g.daily = { team: g.userTeamId, delegate: old?.delegate ?? {}, pace: old?.pace ?? "kerja", items: [], log: [], done: [], days: 0, rate: {}, lastRate: {}, rest: {},
      budget: { fisik: 1, scrim: 1, scouting: 1 }, missions: [], recent: [], marks: {}, guideOff: old?.guideOff, seen: old?.seen };
  }
  return g.daily;
}

export function log(g: GameState, text: string, tone?: DayLog["tone"]) {
  const d = daily(g);
  d.log.unshift({ date: g.date, text, ...(tone ? { tone } : {}) });
  if (d.log.length > 40) d.log.length = 40;
}

export const me = (g: GameState): Team => g.teams[g.userTeamId];
export const squad = (g: GameState): Player[] => me(g).playerIds.map((id) => g.players[id]).filter(Boolean);
export const isOut = (g: GameState, p: Player) => !!(p.injuryUntil && p.injuryUntil > g.date);
export const onLeave = (g: GameState, p: Player) => (g.daily?.rest[p.id] ?? "") >= g.date;
export const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

/** Smaller clubs pay and save less on day-to-day operations. */
export const opsScale = (t: Team) => (t.tier ? 0.3 : 1);
export const budgetCost = (t: Team, b: DailyState["budget"]) => Math.round((Object.values(b) as BudgetLevel[]).reduce<number>((s, l) => s + (l === 0 ? -4000 : l === 2 ? 8000 : 0), 0) * opsScale(t));

/** Monthly: the operations budget is charged (or saved) against the normal running costs. */
export function chargeBudget(g: GameState) {
  const t = me(g), c = budgetCost(t, daily(g).budget);
  if (!c) return;
  t.balance -= c;
  ledger(g, "Anggaran operasional", -c, c > 0 ? "Tambahan kebugaran, scrim, scouting" : "Penghematan operasional");
}

/** How fast the squad recovers: budget multiplier, performance coach, and the club's facilities. */
export function recovery(g: GameState) {
  const t = me(g);
  const perf = t.staffIds.map((id) => g.staff[id]).find((s) => s?.role === "performanceCoach");
  return { mul: [0.8, 1, 1.25][g.daily?.budget.fisik ?? 1], coach: ((perf?.attrs.kebugaran ?? 5) - 10) * 0.05, club: clubFx(g, t).daily, room: clubFx(g, t).weekly / 7 };
}

/**
 * One training day's change in fatigue, without the club's own daily recovery (advanceDay applies
 * that to everybody). Tired bodies recover faster, so a week's load has a level it settles at:
 * about 30 for a balanced week, 45 for a scrim-heavy one, under 15 for match preparation.
 */
export const fatigueDay = (f: number, load: number, r: ReturnType<typeof recovery>) => load * 1.54 - (3 + 0.1 * f) * r.mul - r.coach - r.room;

/** Fatigue a week from now for a normal-load player who starts at f0. */
export function weekAhead(g: GameState, week: SessionKind[][], intensity: number, f0: number): number {
  const r = recovery(g);
  let f = f0;
  for (let i = 0, x = g.date; i < 7; i++, x = addDays(x, 1)) f = clamp(f + fatigueDay(f, playsOn(g, x) ? 0 : planOf(week[weekday(x)], intensity).load, r) + (playsOn(g, x) ? 6 : 0) - r.club, 0, 100);
  return f;
}

/** Shared language and starters together speed chemistry up. */
export function bond(g: GameState, a: Player, b: Player, x: number) {
  const share = a.languages.some((l) => b.languages.includes(l));
  const fLang = share ? (a.languages.includes("en") && b.languages.includes("en") && !a.languages.some((l) => l !== "en" && b.languages.includes(l)) ? 0.7 : 1) : 0.4;
  const k = pairKey(a.id, b.id);
  g.chemistry[k] = clamp((g.chemistry[k] ?? 30) + x * fLang, 0, 100);
}

function dayRating(rng: Rng, p: Player) {
  return clamp(6.6 + (p.hidden.profesionalisme - 11) * 0.12 + (p.morale - 60) * 0.012 - Math.max(0, p.fatigue - 55) * 0.03 - Math.max(0, (p.stress ?? 20) - 55) * 0.02 + rng.gauss(0, 0.7), 3, 9.8);
}

/** The sessions planned for a date, before leave and injuries. */
export function sessionsOn(g: GameState, date: string): SessionKind[] {
  const camp = campToday(g, date);
  return camp ? camp : [...me(g).tactics.training.week[weekday(date)]];
}

export const playsOn = (g: GameState, date: string) => g.fixtures.some((f) => f.date === date && (f.home === g.userTeamId || f.away === g.userTeamId));

/** Familiarity lost per day: little on a half-known map, a lot at the top, so 90+ needs upkeep. */
export const fade = (f: number) => (0.6 + 5.5 * Math.pow(f / 100, 2.5)) / 7;

/** Hold today's sessions. Called when the manager moves on from the day. */
export function trainingDay(g: GameState, rng: Rng) {
  const d = daily(g), t = me(g), tr = t.tactics.training;
  const match = playsOn(g, g.date);
  const camp = campToday(g, g.date);
  const slots: SessionKind[] = match ? [] : sessionsOn(g, g.date);
  const intensity = camp ? 75 : tr.intensity;
  const k = intensity / 60;
  const plan = planOf(slots, intensity);
  const ps = squad(g);
  const fx = clubFx(g, t), r = recovery(g), oblig = (sponsorHours(g) * 0.5) / 7;
  const active: Player[] = [];
  for (const p of ps) {
    if (isOut(g, p)) { p.fatigue = clamp(p.fatigue - 15 / 7, 0, 100); continue; }
    if (onLeave(g, p)) { p.fatigue = clamp(p.fatigue + fatigueDay(p.fatigue, 0, r) - 4, 0, 100); p.stress = clamp((p.stress ?? 20) - 2.5, 0, 100); continue; }
    p.fatigue = clamp(p.fatigue + fatigueDay(p.fatigue, plan.load * LOAD[p.load ?? "normal"].fatigue, r) + oblig, 0, 100);
    active.push(p);
  }
  d.days++;
  // familiarity fades a little every day and grows with playbook work
  const books = slots.filter((s) => s === "playbook").length;
  const pool = MAP_POOL as readonly string[];
  const focus = d.mapFocus && pool.includes(d.mapFocus) ? d.mapFocus : undefined;
  for (const m of pool) {
    const f = t.tactics.familiarity[m] ?? 50;
    t.tactics.familiarity[m] = clamp(f + books * k * fx.playbook * (focus ? (m === focus ? 3 : 0.35) : 1.1) - fade(f), 0, 100);
  }
  if (match) return;
  drillDay(g, slots, k * fx.playbook);
  d.done.push(...slots);
  const work = slots.filter((s) => s !== "istirahat");
  if (!work.length || !active.length) { log(g, camp ? "Hari istirahat di bootcamp." : "Hari istirahat. Pemain memulihkan diri."); return; }
  const rated = active.map((p) => { const r = dayRating(rng, p); const x = (d.rate[p.id] ??= [0, 0]); x[0] += r; x[1]++; return [p, r] as const; }).sort((a, b) => b[1] - a[1]);
  const [best, worst] = [rated[0], rated[rated.length - 1]];
  const parts = [...new Set(work)].map((s) => SESSION_LABEL[s] + (s === "playbook" && focus ? ` ${MAP_NAMES[focus]}` : ""));
  log(g, `${parts.join(" dan ")}. ${best[0].handle} paling bagus (${best[1].toFixed(1)})${worst[1] < 5.4 ? `, ${worst[0].handle} kurang fokus (${worst[1].toFixed(1)})` : ""}.`, worst[1] < 5.4 ? "warn" : undefined);
  const scrims = slots.filter((s) => s === "scrim").length;
  for (let i = 0; i < scrims; i++) {
    const r = playScrim(g, rng, camp ? "camp" : "week");
    if (r) log(g, r.text, r.won ? "good" : undefined);
  }
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const both = t.starters.includes(active[i].id) && t.starters.includes(active[j].id) ? 1 : 0.5;
    if (scrims) bond(g, active[i], active[j], 0.28 * fx.scrim * scrims * both * (d.scrim?.goal === "serius" ? 1.4 : 1));
  }
  if (scrims && !camp && !scrimsLeftThisWeek(g)) d.marks.scrimReview = mondayOf(g.date);
}

/** The week that just ended, from the sessions really held; resets the counters. */
export function closeWeek(g: GameState): WeekPlan & { vol: number } {
  const d = daily(g), t = me(g);
  // a save from before daily training, or a week without a single counted day: use the template
  const slots = d.days ? d.done : t.tactics.training.week.flat();
  const plan = planOf(slots, t.tactics.training.intensity);
  d.last = { load: plan.load, hours: Math.round(plan.load * 1.4), rest: plan.rest };
  d.lastRate = Object.fromEntries(Object.entries(d.rate).filter(([id, [, n]]) => n > 0 && t.playerIds.includes(id)).map(([id, [s, n]]) => [id, Math.round((s / n) * 10) / 10]));
  d.done = []; d.days = 0; d.rate = {};
  fadeCards(g);
  if (d.mapFocusUntil && d.mapFocusUntil <= g.date) { d.mapFocus = undefined; d.mapFocusUntil = undefined; }
  for (const [id, until] of Object.entries(d.rest)) if (until < g.date) delete d.rest[id];
  // too little work and the squad stands still; more helps only up to a point
  return { ...plan, vol: clamp(0.5 + (0.5 * plan.load) / 32, 0.5, 1.12) };
}

/** Growth multiplier from the player's own week: how well he trained and how hard he was pushed. */
export function trainFactor(g: GameState, p: Player): number {
  const r = g.daily?.lastRate[p.id];
  return LOAD[p.load ?? "normal"].dev * (r === undefined ? 1 : clamp(1 + (r - 6.6) * 0.06, 0.85, 1.15));
}

const avgOf = (ps: Player[], keys: AttrKey[]) => ps.reduce((s, p) => s + keys.reduce((x, k) => x + p.attrs[k], 0) / keys.length, 0) / Math.max(1, ps.length);
export function snapshot(g: GameState): Snap {
  const t = me(g);
  const ps = t.starters.map((id) => g.players[id]).filter(Boolean);
  const top = t.tactics.mapPriority.filter((m) => (MAP_POOL as readonly string[]).includes(m)).slice(0, 5);
  return { date: g.date, mek: avgOf(ps, ["aim", "reaksi", "spray", "headshot", "movement"]), tak: avgOf(ps, ["gameSense", "positioning", "utility", "trading", "timing", "mapAwareness"]),
    men: avgOf(ps, ["composure", "clutch", "teamwork", "komunikasi"]), chem: teamChemistry(g, t.starters), fam: top.reduce((s, m) => s + (t.tactics.familiarity[m] ?? 50), 0) / Math.max(1, top.length),
    fat: ps.reduce((s, p) => s + p.fatigue, 0) / Math.max(1, ps.length) };
}

export const isYoung = (g: GameState, p: Player) => ageOn(p.birth, g.date) <= 21;

/** Playbook work goes to one map for two weeks. */
export function focusMap(g: GameState, m: string) { const d = daily(g); d.mapFocus = m; d.mapFocusUntil = addDays(g.date, 14); }
