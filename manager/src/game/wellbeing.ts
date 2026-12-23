// Mental load and burnout. Every player carries a stress level (0-100) that builds from fatigue,
// long training weeks, a packed schedule, losing runs, low morale, travel and sponsor duties, and
// eases with rest, winning, a calm temperament and a good psychologist. High stress costs form;
// sustained overload can end in burnout: weeks away from the game. The manager can give a player
// time off, book a session with the psychologist, or give the whole team a day off.
import { addDays, daysBetween, weekday } from "./dates";
import { addMsg, ledger } from "./inbox";
import { clamp, type Rng } from "./rng";
import { sponsorHours } from "./sponsors";
import { jetlagHours } from "./travel";
import { trainingHours } from "./advance";
import type { GameState, Player, Team } from "./types";

export const stressOf = (p: Player) => p.stress ?? 20;
export const stressLabel = (s: number) => (s >= 85 ? "Di ambang burnout" : s >= 70 ? "Sangat tertekan" : s >= 50 ? "Tertekan" : s >= 30 ? "Normal" : "Segar");

/** Form penalty from stress (≤ 0). */
export const stressMod = (p: Player) => { const s = stressOf(p); return s > 55 ? -((s - 55) / 45) * 0.45 : 0; };

const psych = (g: GameState, t: Team) => t.staffIds.map((id) => g.staff[id]).find((s) => s?.role === "psychologist");

function teamLoad(g: GameState, t: Team) {
  const res = g.fixtures.filter((f) => f.result && (f.home === t.id || f.away === t.id)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const from = addDays(g.date, -14);
  const dense = res.filter((f) => f.date >= from).length;
  const losses = res.slice(0, 5).filter((f) => f.result!.winner !== t.id).length;
  const wins = res.slice(0, 3).filter((f) => f.result!.winner === t.id).length;
  return { dense, losses, wins };
}

/** Weekly (Monday) for every VCT team's players; burnout and warnings for the user's. */
export function wellbeingWeekly(g: GameState, rng: Rng) {
  if (weekday(g.date) !== 1) return;
  for (const t of Object.values(g.teams)) {
    if (t.tier) continue;
    const mine = t.id === g.userTeamId && !g.unemployed;
    const { dense, losses, wins } = teamLoad(g, t);
    const hours = mine ? g.daily?.last?.hours ?? trainingHours(t) : 44;
    const oblig = mine ? sponsorHours(g) : 0;
    const lag = jetlagHours(g, t) > 0 ? 2 : 0;
    const ps = psych(g, t);
    const rest = (mine ? g.daily?.last?.rest : undefined) ?? t.tactics.training.week.flat().filter((s) => s === "istirahat").length;
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p) continue;
      const out = p.injuryUntil && p.injuryUntil > g.date;
      const cur = stressOf(p);
      const pressure = 3 + Math.max(0, p.fatigue - 60) * 0.15 + Math.max(0, hours - 50) * 0.4 + Math.max(0, dense - 3) * 1.2 + losses * 1.5
        + Math.max(0, 45 - p.morale) * 0.15 + lag + oblig * 0.1 + (t.starters.includes(p.id) ? 1 : 0);
      const relief = cur * 0.1 + (ps?.attrs.psikologi ?? 0) * 0.25 + rest + wins * 0.7 + (p.morale > 65 ? 1.5 : 0)
        + (p.hidden.temperamen >= 14 ? 1.2 : p.hidden.temperamen <= 6 ? -1.2 : 0) + (out ? 5 : 0);
      const d = pressure - relief;
      p.stress = Math.round(clamp(cur + d, 0, 100) * 10) / 10;
      if (out) continue;
      if (p.stress >= 85 && rng.chance(0.25)) {
        const days = rng.int(7, 21);
        p.injuryUntil = addDays(g.date, days);
        p.injuryNote = "Burnout: istirahat untuk kesehatan mental";
        p.stress = 45;
        p.morale = clamp(p.morale - 5, 0, 100);
        if (mine) addMsg(g, { from: ps ? `${ps.name} (Psikolog)` : "Staf pelatih", kind: "staff", important: true, subject: `${p.handle} mengalami burnout`,
          body: `${p.handle} butuh rehat ${days} hari dari kompetisi. Beban latihan, jadwal padat, dan tekanan hasil menumpuk terlalu lama.`, link: `/player/${p.id}` });
        else if (t.region === g.region && p.reputation >= 50) addMsg(g, { from: "Media", kind: "news", subject: `${p.handle} rehat karena burnout`, body: `${t.name} mengonfirmasi ${p.handle} absen sekitar ${Math.round(days / 7)} minggu untuk menjaga kesehatan mentalnya.`, link: `/player/${p.id}` });
      } else if (mine && p.stress >= 70 && (!p.stressWarn || daysBetween(p.stressWarn, g.date) >= 30)) {
        p.stressWarn = g.date;
        addMsg(g, { from: ps ? `${ps.name} (Psikolog)` : "Staf pelatih", kind: "staff", subject: `${p.handle} terlihat tertekan`,
          body: `Beban mental ${p.handle} tinggi (${Math.round(p.stress)}/100). Pertimbangkan libur, sesi dengan psikolog, atau kurangi jam latihan sebelum ia burnout.`, link: "/training" });
      }
    }
  }
}

export const BREAK_DAYS = 21, PSYCH_DAYS = 7, TEAM_OFF_DAYS = 14, PSYCH_COST = 5000;

export function canBreak(g: GameState, p: Player) { return !p.lastBreak || daysBetween(p.lastBreak, g.date) >= BREAK_DAYS; }
export function giveBreak(g: GameState, id: string) {
  const p = g.players[id];
  if (!p || p.teamId !== g.userTeamId || !canBreak(g, p)) return;
  p.lastBreak = g.date;
  p.stress = clamp(stressOf(p) - 25, 0, 100);
  p.fatigue = clamp(p.fatigue - 15, 0, 100);
  p.morale = clamp(p.morale + 3, 0, 100);
  for (const m of Object.keys(p.maps)) p.maps[m] = clamp(p.maps[m] - 0.05, 1, 20);
}

export function canPsych(g: GameState, p: Player) { return !p.lastPsych || daysBetween(p.lastPsych, g.date) >= PSYCH_DAYS; }
/** With a psychologist on staff the session is free and stronger; otherwise an outside one is booked. */
export function psychSession(g: GameState, id: string) {
  const p = g.players[id], t = g.teams[g.userTeamId];
  if (!p || p.teamId !== t.id || !canPsych(g, p)) return;
  const ps = psych(g, t);
  if (!ps) { t.balance -= PSYCH_COST; ledger(g, "Staf", -PSYCH_COST, `Psikolog luar untuk ${p.handle}`); }
  p.lastPsych = g.date;
  p.stress = clamp(stressOf(p) - (ps ? 8 + (ps.attrs.psikologi ?? 10) * 0.6 : 10), 0, 100);
}

export function canTeamOff(g: GameState) { const l = g.wellbeing?.teamOff; return !l || daysBetween(l, g.date) >= TEAM_OFF_DAYS; }
export function teamDayOff(g: GameState) {
  if (!canTeamOff(g)) return;
  const t = g.teams[g.userTeamId];
  (g.wellbeing ??= {}).teamOff = g.date;
  for (const id of t.playerIds) { const p = g.players[id]; if (!p) continue; p.stress = clamp(stressOf(p) - 10, 0, 100); p.fatigue = clamp(p.fatigue - 10, 0, 100); }
  for (const m of Object.keys(t.tactics.familiarity)) t.tactics.familiarity[m] = clamp(t.tactics.familiarity[m] - 1.5, 0, 100);
}
