// Player development from training, match experience and performance (design approved 2026-11-29).
// Weekly growth = age curve × room to PA × (0.5 training + 0.3 match XP + 0.2 performance) × morale/results.
// - Training: schedule, coaches, focus, load, facilities (the old GDD formula).
// - Match XP: maps played, weighted by level (Champions 2.0, Masters 1.6, league 1.0, Challengers 0.35, scrim 0.2).
// - Performance: per-map rating from the box score against what the player's CA predicts.
// Stats steer which attributes grow. PA is a ceiling that can drift at most ±5 over a career, only
// from sustained over/under-performance, shrunk by sample size n/(n+40) maps, because one hot
// event is mostly noise (season-to-season rating change correlates about -0.44 in the real data).
import { computeCA } from "./player";
import { clamp } from "./rng";
import type { AttrKey, BoxLine, Player } from "./types";

export const LEVEL = { champions: 2.0, masters: 1.6, league: 1.0, playoff: 1.15, challengers: 0.35, scrim: 0.2 };

export interface DevWeek { xp: number; maps: number; perfW: number; perfSum: number; wins: number; series: number; big: number; fk: number; fd: number; rounds: number; kast: number; clutch: number; deaths: number }

/** Map rating, about 1.0 for an average tier-1 map (0.4 to 1.8). */
export function mapRating(b: BoxLine, rounds: number): number {
  const r = Math.max(1, rounds);
  const kpr = b.k / r, dpr = b.d / r, kast = b.kast / r;
  return clamp(1 + 0.9 * (kpr - 0.72) - 0.6 * (dpr - 0.72) + 0.5 * (kast - 0.72) + 0.25 * (b.fk - b.fd) / r + 0.04 * b.clutchWon, 0.4, 1.8);
}

/** Rating a player of this CA is expected to post against tier-1 opposition. */
// calibrated on the real database: tier-1 median CA ~153 posts about 1.0
export const expectedRating = (ca: number) => clamp(1 + (ca - 151) / 196, 0.7, 1.3);

const week = (p: Player) => (p.devWeek ??= { xp: 0, maps: 0, perfW: 0, perfSum: 0, wins: 0, series: 0, big: 0, fk: 0, fd: 0, rounds: 0, kast: 0, clutch: 0, deaths: 0 });

/** Called for every map a player plays: official matches, Challengers and scrims, with their level. */
export function recordMap(p: Player, b: BoxLine | undefined, rounds: number, level: number) {
  if (!b) return;
  const w = week(p);
  const diff = mapRating(b, rounds) - expectedRating(computeCA(p));
  w.xp += level; w.maps++;
  w.perfW += level; w.perfSum += diff * level;
  w.rounds += rounds; w.fk += b.fk; w.fd += b.fd; w.kast += b.kast; w.clutch += b.clutchWon; w.deaths += b.d;
  if (level >= LEVEL.playoff) w.big++;
  if (level >= LEVEL.league) {
    (p.form ??= []).push(Math.round(mapRating(b, rounds) * 100) / 100);
    if (p.form.length > 10) p.form.shift();
    // PA drift sample: official maps only
    const s = (p.paSample ??= { n: 0, sum: 0, base: p.pa });
    s.n++; s.sum += diff;
  }
}

/** Experience without a box score (academy Challengers block): xp only. */
export function addXp(p: Player, maps: number, level: number) { const w = week(p); w.xp += maps * level; w.maps += maps; }

export function recordSeries(p: Player, won: boolean) {
  const w = week(p);
  w.series++; if (won) w.wins++;
}

/** Weekly factors. Each is about 1.0 for a regular starter playing at his level. */
export function devFactors(p: Player, starter: boolean) {
  const w = p.devWeek;
  const xpF = !w || !w.xp ? (starter ? 0.45 : 0.25) : clamp(0.55 + 0.3 * w.xp, 0.55, 1.9);   // ~1.0 for 1.5 league maps
  const perfAvg = w && w.perfW ? w.perfSum / w.perfW : null;
  const perfF = perfAvg === null ? 1 : clamp(1 + 2.5 * perfAvg, 0.5, 1.6);
  const result = w && w.series ? 1 + 0.06 * (w.wins / w.series) : 1;
  return { xpF, perfF, perfAvg, result };
}

/** Attribute weight multipliers from the week's stat profile. */
export function statBias(p: Player): Partial<Record<AttrKey, number>> {
  const w = p.devWeek;
  if (!w || !w.maps) return {};
  const r = Math.max(1, w.rounds);
  const out: Partial<Record<AttrKey, number>> = {};
  if ((w.fk + w.fd) / r > 0.2) Object.assign(out, { aim: 1.5, reaksi: 1.5, agresi: 1.3, movement: 1.2 });
  if (w.kast / r > 0.74) Object.assign(out, { positioning: 1.4, trading: 1.4, teamwork: 1.4, gameSense: 1.2 });
  if (w.deaths / r < 0.62) out.mapAwareness = 1.3;
  if (w.clutch > 0) Object.assign(out, { clutch: 1.3 + 0.2 * Math.min(w.clutch, 3), composure: 1.3 });
  if (w.big) out.composure = Math.max(out.composure ?? 1, 1.4);
  return out;
}

/** Morale from performing above/below expectation this week. */
export const perfMorale = (perfAvg: number | null) => (perfAvg === null ? 0 : clamp(perfAvg * 20, -4, 4));

/**
 * PA drift, applied weekly: the career-long over/under-performance, shrunk by n/(n+40), sets a target
 * within base ±5; PA moves toward it by at most 1 per week and never below current CA.
 * Returns the change (0 when nothing moved).
 */
export function paDrift(p: Player): number {
  const s = p.paSample;
  if (!s || s.n < 10) return 0;
  const shrink = s.n / (s.n + 40);
  const target = Math.round(clamp(s.base + (s.sum / s.n) * 40 * shrink, s.base - 5, s.base + 5));
  const ca = computeCA(p);
  const step = Math.sign(target - p.pa);
  if (!step) return 0;
  const next = Math.max(Math.ceil(ca), p.pa + step);
  const d = next - p.pa;
  p.pa = next;
  return d;
}

/** After a final or a deciding big-stage series: winners gain big-match nerve, low-temperament losers wobble. */
export function bigStageAftermath(p: Player, won: boolean, final: boolean, heavy: boolean) {
  if (won && final) {
    p.hidden.bigMatch = clamp(p.hidden.bigMatch + 0.5, 1, 20);
    p.attrs.composure = clamp(p.attrs.composure + 0.25, 1, 20);
  } else if (!won && heavy && p.hidden.temperamen < 9) {
    p.morale = clamp(p.morale - 6, 0, 100);
    p.attrs.composure = clamp(p.attrs.composure - 0.15, 1, 20);
  }
}

export const formAvg = (p: Player, n = 5) => {
  const f = (p.form ?? []).slice(-n);
  return f.length ? f.reduce((s, x) => s + x, 0) / f.length : null;
};
