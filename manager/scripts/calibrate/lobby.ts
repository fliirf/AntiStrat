// Neutral-lobby measurement for the attribute calibration (scripts/calibrate.ts).
//
// A player's real numbers are on the VCT-league scale: what they did against average VCT opposition
// (attributes.py weights Champions > Masters > league > Challengers > qualifiers and corrects for region
// strength). The matching game-side number is what the same player produces in the TS quick engine
// next to four average teammates against five average opponents. This file runs that lobby and reads
// the box score exactly like the season does (sim.ts + boxscore.ts).
import { DEFAULT_MAP_POOL } from "../../src/game/data/agents";
import { enrichMap } from "../../src/game/boxscore";
import { Rng } from "../../src/game/rng";
import { simulateMap, type EngineAttrs, type SimTeam } from "../../src/game/sim";
import type { AgentClass, AttrKey, GameState, Player } from "../../src/game/types";

export const DUEL_KEYS = ["aim", "reaksi", "headshot", "spray", "movement", "positioning"] as const;
export const DUEL_W: Record<(typeof DUEL_KEYS)[number], number> = { aim: 0.35, reaksi: 0.2, headshot: 0.15, spray: 0.1, movement: 0.1, positioning: 0.1 };

/** The engine's duel composite (sim.ts duelSkill) from game attributes. */
export const duelOf = (a: Record<AttrKey, number>) => DUEL_KEYS.reduce((s, k) => s + DUEL_W[k] * a[k], 0);

export interface Probe { id: string; cls: AgentClass; attrs: Record<AttrKey, number>; konsistensi: number }

export interface Line { maps: number; rounds: number; k: number; d: number; a: number; fk: number; fd: number; kast: number; acs: number; dmg: number; clP: number; clW: number }
export const emptyLine = (): Line => ({ maps: 0, rounds: 0, k: 0, d: 0, a: 0, fk: 0, fd: 0, kast: 0, acs: 0, dmg: 0, clP: 0, clW: 0 });

export interface Rates { kpr: number; dpr: number; kd: number; apr: number; fkpr: number; fdpr: number; open: number; fkw: number; kast: number; acs: number; adr: number; cl: number; clP: number; rounds: number }
export function rates(l: Line): Rates {
  const r = Math.max(1, l.rounds);
  return {
    kpr: l.k / r, dpr: l.d / r, kd: l.k / Math.max(1, l.d), apr: l.a / r, fkpr: l.fk / r, fdpr: l.fd / r, open: (l.fk + l.fd) / r,
    fkw: l.fk / Math.max(1, l.fk + l.fd), kast: (100 * l.kast) / r, acs: l.acs / r, adr: l.dmg / r, cl: l.clW / Math.max(1, l.clP), clP: l.clP, rounds: l.rounds,
  };
}

export const engineAttrs = (p: Probe): EngineAttrs => {
  const a = p.attrs;
  return { aim: a.aim, reaksi: a.reaksi, headshot: a.headshot, spray: a.spray, movement: a.movement, positioning: a.positioning, trading: a.trading,
    teamwork: a.teamwork, clutch: a.clutch, composure: a.composure, konsistensi: p.konsistensi, agresi: a.agresi };
};

const REF_CLS: AgentClass[] = ["duelist", "initiator", "controller", "sentinel", "initiator"];

/** Nine reference players: league-average attributes, one per agent class (plus a second initiator). */
export function refProbes(avg: Record<AttrKey, number>, konsistensi: number): Probe[] {
  return Array.from({ length: 9 }, (_, i) => ({ id: `ref${i}`, cls: REF_CLS[(i + 1) % 5], attrs: { ...avg }, konsistensi }));
}

/** Who was left alone against at least one enemy (a clutch attempt), from the kill feed. */
function clutchers(feed: [string, string][], ids: [string[], string[]]): Set<string> {
  const alive = [new Set(ids[0]), new Set(ids[1])];
  const out = new Set<string>();
  for (const [, v] of feed) {
    const s = ids[0].includes(v) ? 0 : 1;
    alive[s].delete(v);
    for (const t of [0, 1]) if (alive[t].size === 1 && alive[1 - t].size >= 1) out.add([...alive[t]][0]);
  }
  return out;
}

/** Play `maps` maps with `probe` in slot 0 of team A and add its box score to `line`. */
export function playLobby(probe: Probe, refs: Probe[], maps: number, seed: number, line: Line = emptyLine()): Line {
  const rng = new Rng(seed);
  const lineup: Probe[] = [probe, ...refs.slice(0, 4)];
  const opp = refs.slice(4, 9);
  const mk = (id: string, ps: Probe[]): SimTeam => ({ id, name: id, ids: ps.map((p) => p.id), names: ps.map((p) => p.id), attrs: ps.map(engineAttrs) });
  const players: Record<string, Player> = {};
  for (const p of [...lineup, ...opp]) players[p.id] = { id: p.id, cls: p.cls, attrs: p.attrs } as unknown as Player;
  const g = { players } as unknown as GameState;
  const ids: [string[], string[]] = [lineup.map((p) => p.id), opp.map((p) => p.id)];
  for (let i = 0; i < maps; i++) {
    const m = simulateMap(rng, mk("A", lineup), mk("B", opp), DEFAULT_MAP_POOL[i % DEFAULT_MAP_POOL.length]);
    enrichMap(g, m, ids, `${seed}:${i}`);
    const b = m.box[probe.id];
    line.maps++; line.rounds += m.rounds.length;
    line.k += b.k; line.d += b.d; line.a += b.a ?? 0; line.fk += b.fk; line.fd += b.fd; line.kast += b.kast; line.acs += b.acs ?? 0; line.dmg += b.dmg ?? 0;
    for (const r of m.rounds) {
      if (!clutchers(r.feed ?? [], ids).has(probe.id)) continue;
      line.clP++;
      const side = 0;
      if (r.winner === side) line.clW++;
    }
  }
  return line;
}
