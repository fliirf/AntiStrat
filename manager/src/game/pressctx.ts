// What the press knows when it walks in: the match with its turning points, form, table, squad news.
import { compById, standings } from "./competition";
import { daysBetween } from "./dates";
import { MAP_NAMES } from "./data/agents";
import { gprPoints } from "./gpr";
import type { PressKind, PressState } from "./presstypes";
import type { Competition, Fixture, GameState, Player, Team } from "./types";

export const handle = (g: GameState, id: string) => g.players[id]?.handle ?? "?";
export const mapName = (m: string) => MAP_NAMES[m] ?? m;
/** Rating over the last five maps (1.0 = average). */
export const recentForm = (p: Player) => { const f = (p.form ?? []).slice(-5); return f.length >= 3 ? f.reduce((s, x) => s + x, 0) / f.length : 1; };

export interface MatchFacts {
  us: 0 | 1; score: string; maps: { map: string; us: number; them: number }[];
  best?: { p: Player; acs: number; k: number; d: number }; worst?: { p: Player; acs: number; k: number; d: number };
  oppBest?: { p: Player; acs: number };
  fk: number;                                                            // opening duels won minus lost
  clutch: [number, number];                                              // clutches won by us and them
  swing?: { map: string; from: string; ours: boolean; to: string };      // biggest lead that was turned around
  atk: number; def: number;                                              // share of rounds won per side
  flop?: { map: string; score: string };                                 // a map lost heavily
}

/** Read the saved report of a user match. */
export function matchFacts(g: GameState, f: Fixture): MatchFacts | undefined {
  const res = g.reports[f.id];
  if (!res?.maps.length) return undefined;
  const us: 0 | 1 = f.home === g.userTeamId ? 0 : 1, them = (1 - us) as 0 | 1;
  const rounds = Math.max(1, res.maps.reduce((s, m) => s + m.rounds.length, 0));
  const line = (id: string) => {
    let acs = 0, k = 0, d = 0;
    for (const m of res.maps) { const b = m.box[id]; if (b) { acs += b.acs ?? 0; k += b.k; d += b.d; } }
    return { p: g.players[id], acs: Math.round(acs / rounds), k, d };
  };
  const rank = (side: 0 | 1) => res.lineups[side].map(line).filter((x) => x.p).sort((a, b) => b.acs - a.acs);
  const ours = rank(us), theirs = rank(them);
  let fk = 0;
  const clutch: [number, number] = [0, 0], won = { atk: 0, def: 0 }, all = { atk: 0, def: 0 };
  let swing: MatchFacts["swing"], gap = 0;
  for (const m of res.maps) {
    for (const id of res.lineups[us]) { const b = m.box[id]; if (b) fk += b.fk - b.fd; }
    const run = [0, 0]; let low = { d: 0, at: "" }, high = { d: 0, at: "" };
    for (const r of m.rounds) {
      run[r.winner]++;
      const side = r.attacker === us ? "atk" : "def";
      all[side]++; if (r.winner === us) won[side]++;
      for (const c of r.clutches) if (c.won) clutch[c.team === us ? 0 : 1]++;
      const d = run[us] - run[them];
      if (d < low.d) low = { d, at: `${run[us]}-${run[them]}` };
      if (d > high.d) high = { d, at: `${run[us]}-${run[them]}` };
    }
    const w = m.score[us] > m.score[them], x = w ? low : high;
    if (Math.abs(x.d) >= 4 && Math.abs(x.d) > gap) { gap = Math.abs(x.d); swing = { map: mapName(m.map), from: x.at, ours: w, to: `${m.score[us]}-${m.score[them]}` }; }
  }
  const maps = res.maps.map((m) => ({ map: mapName(m.map), us: m.score[us], them: m.score[them] }));
  const bad = [...maps].filter((m) => m.them - m.us >= 7).sort((a, b) => a.us - b.us)[0];
  return { us, score: `${res.score[us]}-${res.score[them]}`, maps, best: ours[0], worst: ours[ours.length - 1], oppBest: theirs[0], fk, clutch, swing,
    atk: won.atk / Math.max(1, all.atk), def: won.def / Math.max(1, all.def), flop: bad && { map: bad.map, score: `${bad.us}-${bad.them}` } };
}

export interface PressCtx {
  g: GameState; s: PressState; kind: PressKind; me: Team; squad: Player[]; five: Player[];
  f?: Fixture; opp?: Team; comp?: Competition; stage: string; intl: boolean; big: boolean;
  fav: boolean; dog: boolean; won?: boolean; upset?: boolean; facts?: MatchFacts;
  form: boolean[]; streak: { won: boolean; n: number };
  next?: { f: Fixture; opp: Team };
  subject?: Player;                                                     // signing / departure conferences
  table?: { pos: number; of: number; w: number; l: number };
  since: (d?: string) => number;                                        // days since a date (999 if none)
}

const stageName = (g: GameState, f: Fixture) => (/^champions/.test(f.compId) ? "Champions" : /^masters/.test(f.compId) ? "Masters" : f.group ? compById(g, f.compId)?.short ?? "liga" : f.round.replace(/\s*·?\s*\d+$/, ""));

export function pressCtx(g: GameState, s: PressState, kind: PressKind, f?: Fixture, subject?: Player): PressCtx {
  const me = g.teams[g.userTeamId];
  const mine = g.fixtures.filter((x) => x.home === me.id || x.away === me.id).sort((a, b) => a.date.localeCompare(b.date));
  const oppOf = (x: Fixture) => g.teams[x.home === me.id ? x.away : x.home];
  const form = mine.filter((x) => x.result).reverse().slice(0, 8).map((x) => x.result!.winner === me.id);
  let n = 0; while (n < form.length && form[n] === form[0]) n++;
  const nf = mine.find((x) => !x.result && x.id !== f?.id && oppOf(x));
  const pl = (ids: string[]) => ids.map((id) => g.players[id]).filter(Boolean);
  const c: PressCtx = {
    g, s, kind, me, squad: pl(me.playerIds), five: pl(me.starters), stage: "musim ini", intl: false, big: false, fav: false, dog: false,
    form, streak: { won: !!form[0], n }, next: nf ? { f: nf, opp: oppOf(nf) } : undefined, subject,
    since: (d) => (d ? daysBetween(d, g.date) : 999),
  };
  if (f) {
    const opp = oppOf(f), diff = gprPoints(g, me.id) - gprPoints(g, opp.id);
    const won = f.result ? f.result.winner === me.id : undefined;
    const comp = compById(g, f.compId);
    const intl = /^(masters|champions)/.test(f.compId);
    Object.assign(c, { f, opp, comp, stage: stageName(g, f), intl, big: !f.group || intl, fav: diff > 25, dog: diff < -25, won,
      upset: won !== undefined && ((won && diff < -25) || (!won && diff > 25)), facts: f.result ? matchFacts(g, f) : undefined });
    if (comp?.groups && f.group) {
      const rows = standings(g, comp, f.group), i = rows.findIndex((r) => r.teamId === me.id);
      if (i >= 0 && rows[i].p > 0) c.table = { pos: i + 1, of: rows.length, w: rows[i].w, l: rows[i].l };
    }
  }
  return c;
}
