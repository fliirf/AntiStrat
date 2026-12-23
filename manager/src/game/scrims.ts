// Scrims as small matches. Every scrim session plays one practice map with the real lineups on the
// day it is planned. Each week the manager looks for a partner and gives the scrims a purpose:
// partners can turn the club down, a strong one teaches more, and a side we meet soon learns about
// us as much as we learn about it. Results count nowhere, but familiarity, chemistry, match
// experience and scouting knowledge come out of them.
import { LEVEL, recordMap } from "./growth";
import { MAP_NAMES, MAP_POOL } from "./data/agents";
import { delegated, dutySkill, dutyStaff } from "./delegate";
import { addDays, daysBetween, weekday } from "./dates";
import { scrimCalls, scrimCards } from "./drills";
import { clubFx } from "./infra";
import { computeCA } from "./player";
import { clamp, Rng } from "./rng";
import { lineupFor, MapSim, simTeam } from "./sim";
import { styleBias } from "./style";
import { campRegion } from "./travel";
import type { GameState, RegionId, ScrimLog, Team } from "./types";

export type ScrimGoal = "strategi" | "serius" | "cadangan" | "tertutup";
export const SCRIM_GOALS: { key: ScrimGoal; label: string; help: string; plus: string; minus?: string }[] = [
  { key: "strategi", label: "Latih strategi", help: "Ulang eksekusi di map yang dipilih sampai hafal.", plus: "Familiaritas map +50%" },
  { key: "serius", label: "Main seperti match", help: "Tempo penuh, tanpa berhenti di tengah round.", plus: "Chemistry +40%, pengalaman lebih banyak", minus: "Lebih melelahkan" },
  { key: "cadangan", label: "Uji cadangan", help: "Pemain cadangan ganti dua starter terlemah.", plus: "Cadangan dapat pengalaman dan morale", minus: "Starter kurang latihan bareng" },
  { key: "tertutup", label: "Main tertutup", help: "Sembunyikan strategi utama dari partner.", plus: "Partner tidak belajar apa-apa tentang kita", minus: "Familiaritas -40%" },
];

export interface ScrimBooking { week: string; partner?: string; goal: ScrimGoal; map: string; refused: string[]; by?: string }

export const scrimLog = (g: GameState): ScrimLog[] => (g.scrimLog ??= []);
const monday = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

/** This week's booking. Goal and map start fresh each week, so one week's choice never turns into a season-long habit. */
export function booking(g: GameState): ScrimBooking {
  const d = g.daily!;
  const wk = monday(g.date);
  if (d.scrim?.week !== wk) d.scrim = { week: wk, goal: "strategi", map: "auto", refused: [] };
  return d.scrim;
}
/** Read-only view of the booking, for screens. */
export const bookingView = (g: GameState): ScrimBooking => {
  const s = g.daily?.scrim, wk = monday(g.date);
  return s?.week === wk ? s : { week: wk, goal: "strategi", map: "auto", refused: [] };
};

const plays = (g: GameState, date: string) => g.fixtures.some((f) => f.date === date && (f.home === g.userTeamId || f.away === g.userTeamId));
export function scrimSessions(g: GameState, from: string): number {
  const week = g.teams[g.userTeamId].tactics.training.week;
  let n = 0;
  for (let i = 0, x = from; i < 7 && (i === 0 || weekday(x) !== 1); i++, x = addDays(x, 1)) if (!plays(g, x)) n += week[weekday(x)].filter((s) => s === "scrim").length;
  return n;
}
/** Scrims still planned after today, up to Sunday. */
export const scrimsLeftThisWeek = (g: GameState) => (weekday(g.date) === 0 ? 0 : scrimSessions(g, addDays(g.date, 1)));

const rivalIn = (g: GameState, t: Team, days: number) => g.fixtures.find((f) => !f.result && f.date >= g.date && f.date <= addDays(g.date, days)
  && ((f.home === g.userTeamId && f.away === t.id) || (f.away === g.userTeamId && f.home === t.id)));

/** Chance that a club agrees to scrim us this week. */
export function acceptChance(g: GameState, t: Team): number {
  const us = g.teams[g.userTeamId];
  const gap = t.reputation - us.reputation;
  return clamp(0.96 - (Math.max(0, gap - 300) / 2500) * 0.75 - (rivalIn(g, t, 21) ? 0.25 : 0) + [-0.12, 0, 0.12][g.daily?.budget.scrim ?? 1], 0.08, 0.97);
}

const strength = (g: GameState, t: Team) => { const c = t.starters.map((id) => g.players[id]).filter(Boolean).map(computeCA); return c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0; };

export interface Partner { team: Team; kind: "setara" | "kuat" | "lawan" | "santai"; label: string; help: string; chance: number }

/** Up to four sensible partners for this week, each a different kind of practice. */
export function partners(g: GameState): Partner[] {
  const us = g.teams[g.userTeamId];
  const ok = (t: Team) => t.id !== us.id && t.academyOf !== us.id && t.tier !== 3 && !t.youth && !t.academyOf && t.region === us.region && t.playerIds.length >= 5 && t.starters.length >= 5;
  const pool = Object.values(g.teams).filter(ok);
  const mine = strength(g, us);
  const soon = pool.filter((t) => rivalIn(g, t, 21));
  const rest = pool.filter((t) => !soon.includes(t)).map((t) => ({ t, s: strength(g, t) }));
  const turn = Math.floor(daysBetween("2026-01-05", monday(g.date)) / 7);
  const out: Partner[] = [];
  const add = (t: Team | undefined, kind: Partner["kind"], label: string, help: string) => { if (t && !out.some((x) => x.team.id === t.id)) out.push({ team: t, kind, label, help, chance: acceptChance(g, t) }); };
  const near = [...rest].sort((a, b) => Math.abs(a.s - mine) - Math.abs(b.s - mine));
  add(near[turn % Math.min(3, near.length || 1)]?.t, "setara", "Level setara", "Latihan paling seimbang dan jarang ditolak.");
  const strong = rest.filter((x) => x.s > mine + 4 && acceptChance(g, x.t) >= 0.15).sort((a, b) => b.s - a.s);
  add(strong[turn % Math.min(3, strong.length || 1)]?.t, "kuat", "Lebih kuat", "Pengalaman paling banyak. Sering kalah, morale bisa turun.");
  const riv = soon.map((t) => ({ t, f: rivalIn(g, t, 21)! })).sort((a, b) => a.f.date.localeCompare(b.f.date))[0];
  add(riv?.t, "lawan", "Calon lawan", `Match resmi ${riv ? daysBetween(g.date, riv.f.date) : ""} hari lagi. Kita belajar tentang mereka, mereka juga belajar tentang kita.`);
  const weak = rest.filter((x) => x.s < mine - 4).sort((a, b) => b.s - a.s);
  add(weak[turn % Math.min(4, weak.length || 1)]?.t, "santai", "Lebih lemah", "Bagus buat uji cadangan dan percaya diri. Pengalamannya sedikit.");
  for (const x of near) if (out.length < 3) add(x.t, "setara", "Level setara", "Latihan paling seimbang dan jarang ditolak.");
  return out;
}

/** Ask a club for scrims this week. Returns whether it agreed. */
export function askPartner(g: GameState, rng: Rng, teamId: string, by?: string): boolean {
  const b = booking(g), t = g.teams[teamId];
  if (!t || b.partner || b.refused.includes(teamId)) return b.partner === teamId;
  if (rng.chance(acceptChance(g, t))) { b.partner = teamId; b.by = by; return true; }
  b.refused.push(teamId);
  return false;
}

/** Staff (or the clubs' own agreement, when nobody booked) find a partner. */
export function autoBook(g: GameState, rng: Rng): Team | null {
  const b = booking(g);
  if (b.partner) return g.teams[b.partner];
  const s = dutyStaff(g, "scrim");
  // a good planner looks for a tougher partner; a weak one takes whoever says yes
  const list = partners(g).filter((p) => !b.refused.includes(p.team.id) && p.kind !== "lawan");
  if (s && dutySkill(s, "scrim") >= 12) list.sort((x, y) => Number(y.kind === "kuat") - Number(x.kind === "kuat"));
  for (const p of list) if (askPartner(g, rng, p.team.id, s?.name)) return p.team;
  return null;
}

function campPartner(g: GameState, rng: Rng, region: RegionId): Team | undefined {
  const pool = Object.values(g.teams).filter((t) => !t.tier && t.region === region && t.id !== g.userTeamId && t.starters.length >= 5).sort((a, b) => strength(g, b) - strength(g, a));
  return pool.length ? rng.pick(pool.slice(0, 6)) : undefined;
}

/** One scrim map. "camp" plays strong local clubs at the bootcamp. */
export function playScrim(g: GameState, rng: Rng, where: "week" | "camp"): { won: boolean; text: string } | null {
  const us = g.teams[g.userTeamId], b = booking(g);
  const region = where === "camp" ? campRegion(g) : undefined;
  const booked = region ? campPartner(g, rng, region) : b.partner ? g.teams[b.partner] : undefined;
  const partner = booked && booked.starters.length >= 5 ? booked : autoBook(g, rng);
  if (!partner) return { won: false, text: "Tidak ada tim yang mau scrim hari ini. Sesi diganti latihan internal." };
  const goal: ScrimGoal = where === "camp" && b.goal === "tertutup" ? "strategi" : b.goal;
  const lu: [string[], string[]] = [lineupFor(g, us), lineupFor(g, partner)];
  if (lu[0].length < 5 || lu[1].length < 5) return null;
  if (goal === "cadangan") {
    const fit = us.playerIds.filter((id) => !lu[0].includes(id) && !(g.players[id].injuryUntil && g.players[id].injuryUntil! > g.date) && (g.daily?.rest[id] ?? "") < g.date)
      .sort((a, c) => computeCA(g.players[c]) - computeCA(g.players[a])).slice(0, 2);
    const out = [...lu[0]].sort((a, c) => computeCA(g.players[a]) - computeCA(g.players[c])).slice(0, fit.length);
    lu[0] = lu[0].map((id) => { const i = out.indexOf(id); return i >= 0 ? fit[i] : id; });
  }
  const pool = MAP_POOL as readonly string[];
  const n = scrimLog(g).length;
  const map = b.map !== "auto" && pool.includes(b.map) ? b.map : us.tactics.mapPriority.filter((m) => pool.includes(m))[n % 3] ?? rng.pick(MAP_POOL);
  const fx = clubFx(g, us);
  if (where === "week" && fx.drop && rng.chance(fx.drop)) {
    scrimLog(g).unshift({ date: g.date, partner: partner.id, map: "-", score: [0, 0], note: `Scrim ${MAP_NAMES[map] ?? map} batal: koneksi internet kita putus.` });
    return { won: false, text: `Scrim lawan ${partner.short} batal karena internet kita putus. Perbaiki di Fasilitas supaya tidak terulang.` };
  }
  const sim = new MapSim(rng, simTeam(g, us, lu[0], map), simTeam(g, partner, lu[1], map), map, 0, styleBias(g, us, partner, map));
  // practising: the drilled cards are called in about half the rounds; a closed scrim hides them
  const drill = goal === "strategi" || goal === "serius";
  do { if (drill) sim.calls[0] = scrimCalls(g, map, () => rng.next()); } while (sim.step(rng));
  const mp = sim.result();
  const gain = [0.85, 1, 1.2][g.daily?.budget.scrim ?? 1];
  const class_ = clamp(1 + (strength(g, partner) - strength(g, us)) / 60, 0.75, 1.4) * (goal === "serius" ? 1.25 : 1) * (goal === "tertutup" ? 0.8 : 1);
  for (const id of lu[0]) { const p = g.players[id]; if (p) recordMap(p, mp.box[id], mp.rounds.length, LEVEL.scrim * class_ * gain); }
  const won = sim.score[0] > sim.score[1];
  const fam = (won ? 2 : 1.4) * gain * (goal === "strategi" ? 1.5 : goal === "tertutup" ? 0.6 : 1) * fx.scrim;
  us.tactics.familiarity[map] = clamp((us.tactics.familiarity[map] ?? 50) + fam, 0, 100);
  if (goal !== "tertutup") partner.tactics.familiarity[map] = clamp((partner.tactics.familiarity[map] ?? 50) + 1, 0, 100);
  for (const id of partner.playerIds) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + 5 * gain, 0, 95);
  const heavy = Math.abs(sim.score[0] - sim.score[1]) >= 8;
  for (const id of lu[0]) {
    const p = g.players[id];
    if (!p) continue;
    p.morale = clamp(p.morale + (won ? 0.8 : heavy ? -1.2 : -0.4) + (goal === "cadangan" && !us.starters.includes(id) ? 2.5 : 0), 0, 100);
    if (goal === "serius") p.fatigue = clamp(p.fatigue + 1.5, 0, 100);
  }
  const cards = drill ? scrimCards(g, mp.rounds, gain * (goal === "strategi" ? 1.3 : 1)) : "";
  const box = lu[0].map((id) => ({ id, d: (mp.box[id]?.k ?? 0) - (mp.box[id]?.d ?? 0) })).sort((a, c) => c.d - a.d);
  const lead = `${MAP_NAMES[map]} ${sim.score[0]}-${sim.score[1]} lawan ${partner.short}`;
  scrimLog(g).unshift({ date: g.date, partner: partner.id, map, score: sim.score, goal, top: box[0].id, low: box[4].id,
    note: `${g.players[box[0].id]?.handle} paling tajam (K-D ${box[0].d >= 0 ? "+" : ""}${box[0].d}), ${g.players[box[4].id]?.handle} ${box[4].d < -2 ? "kesulitan" : "paling pelan"} (${box[4].d >= 0 ? "+" : ""}${box[4].d}).${cards}` });
  if (scrimLog(g).length > 30) scrimLog(g).length = 30;
  return { won, text: `Scrim ${won ? "menang" : "kalah"}: ${lead}.` };
}

export const scrimDelegated = (g: GameState) => delegated(g, "scrim");
