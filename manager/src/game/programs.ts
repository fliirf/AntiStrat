// Weekly training programmes as ready-made cards, and what a week does to the squad. The manager
// picks a programme or edits single sessions; both end up in tactics.training.week.
import { SESSION_LOAD } from "./tactics";
import { clamp } from "./rng";
import type { GameState, SessionKind, TrainingPlan } from "./types";

export type ProgramKey = "seimbang" | "mekanik" | "taktik" | "scrim" | "lawan" | "dasar" | "pemulihan";

export interface Program { key: ProgramKey; label: string; when: string; help: string; intensity: number; week: SessionKind[][] }

const I = "istirahat" as const;
/** Sunday first, two sessions a day (afternoon, evening). */
export const PROGRAMS: Program[] = [
  { key: "seimbang", label: "Seimbang", when: "Minggu biasa", help: "Sedikit dari semuanya. Aman kalau belum yakin mau fokus ke mana.", intensity: 60,
    week: [[I, I], ["scrim", "vod"], ["scrim", "aim"], ["playbook", "utility"], ["scrim", "vod"], ["aim", "playbook"], ["scrim", I]] },
  { key: "mekanik", label: "Asah mekanik", when: "Jauh dari match", help: "Aim, spray, dan reaksi. Cocok buat pemain muda dan tim yang sering kalah duel.", intensity: 65,
    week: [[I, I], ["aim", "aim"], ["aim", "scrim"], ["aim", "utility"], ["aim", I], ["aim", "scrim"], ["aim", I]] },
  { key: "taktik", label: "Bangun strategi", when: "Playbook masih lemah", help: "Playbook, lineup, dan VOD. Tim makin hafal map dan kartu strategi.", intensity: 60,
    week: [[I, I], ["playbook", "utility"], ["playbook", "vod"], ["scrim", "playbook"], ["playbook", "utility"], ["scrim", "vod"], ["playbook", I]] },
  { key: "scrim", label: "Padat scrim", when: "Tim belum kompak", help: "Banyak main bareng tim lain. Chemistry cepat naik, tapi paling melelahkan.", intensity: 65,
    week: [[I, I], ["scrim", "scrim"], ["scrim", "vod"], ["scrim", "aim"], ["scrim", "scrim"], ["scrim", "vod"], [I, I]] },
  { key: "lawan", label: "Persiapan match", when: "Ada match minggu ini", help: "VOD lawan, playbook, dan scrim ringan. Pemain tetap segar.", intensity: 50,
    week: [[I, I], ["vod", "playbook"], ["scrim", "vod"], ["playbook", "utility"], ["scrim", I], ["vod", "aim"], ["playbook", I]] },
  { key: "dasar", label: "Bangun fondasi", when: "Offseason", help: "Aim dan utility individu, scrim santai. Perkembangan paling cepat waktu tidak ada match.", intensity: 70,
    week: [[I, I], ["aim", "utility"], ["aim", "vod"], ["utility", "aim"], ["scrim", "aim"], ["playbook", "utility"], [I, I]] },
  { key: "pemulihan", label: "Pemulihan", when: "Tim kelelahan", help: "Latihan ringan dan banyak istirahat. Kebugaran dan mental pulih, perkembangan melambat.", intensity: 40,
    week: [[I, I], ["vod", I], ["aim", I], [I, I], ["playbook", I], ["aim", I], [I, I]] },
];
export const programOf = (k: string) => PROGRAMS.find((p) => p.key === k);

/** The programme a plan matches exactly, if it has not been edited. */
export const matchProgram = (p: TrainingPlan) => PROGRAMS.find((x) => JSON.stringify(x.week) === JSON.stringify(p.week) && x.intensity === p.intensity);

export function applyProgram(g: GameState, key: ProgramKey) {
  const p = programOf(key)!;
  const tr = g.teams[g.userTeamId].tactics.training;
  tr.week = p.week.map((d) => [...d]);
  tr.intensity = p.intensity;
}

export interface WeekPlan { mech: number; tact: number; ment: number; load: number; rest: number; scrims: number; playbook: number; utility: number }

export function planOf(slots: SessionKind[], intensity: number): WeekPlan {
  const c = { scrim: 0, vod: 0, aim: 0, utility: 0, playbook: 0, istirahat: 0 };
  for (const s of slots) c[s]++;
  const k = intensity / 60;
  const load = (Object.keys(c) as SessionKind[]).reduce((s, x) => s + SESSION_LOAD[x] * c[x], 0) * k;
  return { mech: c.aim * 1.0 + c.scrim * 0.3, tact: c.utility + c.playbook * 0.6 + c.vod * 0.8 + c.scrim * 0.3, ment: c.vod * 0.4 + c.scrim * 0.4,
    load, rest: c.istirahat, scrims: c.scrim, playbook: c.playbook, utility: c.utility };
}

export interface Forecast { mekanik: number; taktik: number; kompak: number; strategi: number; hours: number }

/** What a week like this gives, on 0-5 scales. */
export function forecast(week: SessionKind[][], intensity: number): Forecast {
  const p = planOf(week.flat(), intensity);
  const s = (x: number) => clamp(Math.round(x * 2) / 2, 0, 5);
  return { mekanik: s(p.mech * 0.62), taktik: s(p.tact * 0.85), kompak: s(p.scrims * 0.62), strategi: s((p.playbook * 0.8 + p.scrims * 0.4) * (intensity / 60) * 0.85),
    hours: Math.round(p.load * 1.4) };
}
