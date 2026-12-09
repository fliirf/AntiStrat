// How AI clubs pick their five: the best legal five as a team, not the five highest CAs. A side needs
// an in-game leader and a workable agent spread (a controller, no more than two duelists, someone on
// initiator and sentinel duty); a club keeps its regulars unless someone is clearly better.
import { isImport } from "./subregions";
import { ageOn } from "./dates";
import { computeCA } from "./player";
import { lineupIssues, RULES } from "./rules";
import { balancedFive } from "./lineup";
import { repairComps } from "./tactics";
import type { GameState, Player, Team } from "./types";

const isIgl = (p: Player) => p.primaryRole === "igl";

/** Value of a five as a team (CA-scale points). */
export function fiveScore(g: GameState, ids: string[], incumbent: Set<string>): number {
  const ps = ids.map((id) => g.players[id]);
  let s = 0;
  for (const p of ps) {
    const form = p.form?.length ? (p.form.reduce((a, b) => a + b, 0) / p.form.length - 1) * 20 : 0;
    s += computeCA(p) + Math.max(-4, Math.min(4, form)) + (incumbent.has(p.id) ? 4 : 0);
  }
  const igls = ps.filter(isIgl).length;
  const leader = Math.max(...ps.map((p) => p.attrs.leadership));
  // a side without a caller loses a lot; two callers in one five is awkward
  s += igls >= 1 ? 14 : leader >= 15 ? 5 : -10;
  if (igls >= 2) s -= 6;
  const n = (c: Player["cls"]) => ps.filter((p) => p.cls === c).length;
  if (n("controller") === 0) s -= 12;
  if (n("duelist") > 2) s -= 8 * (n("duelist") - 2);
  if (n("duelist") === 0) s -= 4;
  if (n("initiator") === 0) s -= 5;
  if (n("sentinel") === 0) s -= 3;
  return s;
}

function* fives(ids: string[], k = 5, start = 0, cur: string[] = []): Generator<string[]> {
  if (cur.length === k) { yield cur; return; }
  for (let i = start; i <= ids.length - (k - cur.length); i++) yield* fives(ids, k, i + 1, [...cur, ids[i]]);
}

/** The five an AI club starts: legal (18+, at most two imports, healthy) and best as a team. */
export function aiPickStarters(g: GameState, t: Team): string[] {
  const ok = (id: string) => {
    const p = g.players[id];
    return !!p && ageOn(p.birth, g.date) >= RULES.minAge && !(p.injuryUntil && p.injuryUntil > g.date) && !(p.visaUntil && p.visaUntil > g.date);
  };
  const pool = t.playerIds.filter(ok);
  if (pool.length <= 5) return balancedFive(t.playerIds.map((id) => g.players[id]).filter(Boolean));
  const inc = new Set(t.starters);
  const maxImp = 5 - RULES.minLocals;
  let best: string[] | null = null, bestS = -Infinity;
  for (const f of fives(pool.slice(0, 10))) {
    if (f.filter((id) => isImport(g, g.players[id], t)).length > maxImp) continue;
    const s = fiveScore(g, f, inc);
    if (s > bestS) { bestS = s; best = f; }
  }
  return best ? [...best] : t.starters;
}

/** Re-pick the five of every AI club (weekly, and after roster moves at season start). */
export function aiLineups(g: GameState, includeUser = false) {
  for (const t of Object.values(g.teams)) {
    if ((t.id === g.userTeamId && !includeUser) || t.tier === 3 || t.academyOf === g.userTeamId) continue;
    if (t.playerIds.length < 5) continue;
    const next = aiPickStarters(g, t);
    if (next.length === t.starters.length && next.every((id) => t.starters.includes(id))) continue;
    t.starters = next;
    repairComps(t.tactics, t.starters.map((id) => g.players[id]).filter(Boolean));
  }
}

/** Matchday check: an AI side whose five became illegal since the weekly pick (a club that just
 * qualified with an under-18 starter, an injury, a sale) re-picks before it plays. */
export function aiMatchdayLineup(g: GameState, t: Team) {
  if (t.id === g.userTeamId || t.playerIds.length < 5 || !lineupIssues(g, t, t.starters).length) return;
  const next = aiPickStarters(g, t);
  if (lineupIssues(g, t, next).length > lineupIssues(g, t, t.starters).length) return;
  t.starters = next;
  repairComps(t.tactics, t.starters.map((id) => g.players[id]).filter(Boolean));
}
