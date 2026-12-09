import { pendingSlot } from "./brackets";
import type { Competition, Fixture, GameState } from "./types";

export interface StandingRow { teamId: string; p: number; w: number; l: number; mw: number; ml: number; rw: number; rl: number }

export function standings(g: GameState, comp: Competition, group: "A" | "B"): StandingRow[] {
  const ids = comp.groups?.[group] ?? [];
  const rows: Record<string, StandingRow> = {};
  for (const id of ids) rows[id] = { teamId: id, p: 0, w: 0, l: 0, mw: 0, ml: 0, rw: 0, rl: 0 };
  for (const f of g.fixtures) {
    if (f.compId !== comp.id || f.group !== group || !f.result) continue;
    const h = rows[f.home], a = rows[f.away];
    if (!h || !a) continue;
    h.p++; a.p++;
    if (f.result.winner === f.home) { h.w++; a.l++; } else { a.w++; h.l++; }
    h.mw += f.result.score[0]; h.ml += f.result.score[1]; a.mw += f.result.score[1]; a.ml += f.result.score[0];
    for (const m of f.result.maps) { h.rw += m.score[0]; h.rl += m.score[1]; a.rw += m.score[1]; a.rl += m.score[0]; }
  }
  return Object.values(rows).sort((x, y) => y.w - x.w || (y.mw - y.ml) - (x.mw - x.ml) || (y.rw - y.rl) - (x.rw - x.rl));
}

export const compFixtures = (g: GameState, compId: string) => g.fixtures.filter((f) => f.compId === compId).sort((a, b) => a.date.localeCompare(b.date));

export const userFixtures = (g: GameState) =>
  g.fixtures.filter((f) => f.home === g.userTeamId || f.away === g.userTeamId).sort((a, b) => a.date.localeCompare(b.date));

export function nextUserFixture(g: GameState): Fixture | undefined {
  return userFixtures(g).find((f) => !f.result);
}

/** Next thing on the user's calendar: a fixture, or a bracket slot whose opponent is not known yet. */
export function nextUserEvent(g: GameState): { fixture?: Fixture; slot?: { label: string; date: string; from: string; compId: string } } {
  const c = currentComp(g);
  const slot = c ? pendingSlot(g, c, g.userTeamId) : null;
  const nf = nextUserFixture(g);
  if (slot && (!nf || nf.date > slot.date)) return { slot: { ...slot, compId: c!.id } };
  return { fixture: nf };
}

export function lastUserResults(g: GameState, n = 5): Fixture[] {
  return userFixtures(g).filter((f) => f.result).slice(-n).reverse();
}

/** Competitions the user follows: their own league plus the international events. */
export const isMine = (g: GameState, c: Competition) => (!c.region || c.region === g.region) && (!c.tier2 || !!c.seeds?.includes(g.userTeamId));

export function currentComp(g: GameState): Competition | undefined {
  const mine = g.comps.filter((c) => isMine(g, c));
  return mine.find((c) => g.date >= c.start && g.date <= c.end) ?? mine.find((c) => c.start > g.date);
}

export const compById = (g: GameState, id: string): Competition | undefined => g.comps.find((c) => c.id === id) ?? tier2Comp(g, id);

/** Display stand-in for a tier-2 career's matches (Challengers league, Opens, circuit cups). */
function tier2Comp(g: GameState, id: string): Competition | undefined {
  if (!/^(ch|t2)-/.test(id)) return undefined;
  const lg = id.startsWith("ch-") ? g.challengers?.leagues.find((l) => `ch-${l.id}` === id) : undefined;
  const name = lg ? `Challengers ${lg.name} ${g.season}` : id.slice(3);
  return { id, name, short: lg ? "Challengers" : "Tier 2", kind: "league", start: g.date, end: g.date, status: "running", region: g.teams[g.userTeamId]?.region } as unknown as Competition;
}
