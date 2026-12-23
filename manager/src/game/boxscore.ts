// Full box score from a round log. Both engines report kills, deaths, first duels and the kill feed;
// assists, trades, damage and combat score are derived here so every match (TS sim or Python engine)
// gets the same vlr-style line: K / D / A, KAST (kill, assist, survive or traded), ADR and ACS.
// The derivation is deterministic per map, so re-running it gives the same numbers.
//
// Calibration targets (VCT 2025-26 averages): assists ~0.28 per player-round, KAST ~71-73%,
// ADR ~135, ACS ~200.
import type { BoxLine, GameState, MapPlay } from "./types";

/** Chance a kill gets an assist from a living teammate (fitted by scripts/calibrate.ts to the VCT assist rate). */
export const BOX = { ASSIST_P: 0.435 };
const KILL_BONUS = [60, 70, 80, 90, 100]; // combat score for a kill with n enemies alive (1..5), scaled to pro ACS
const MULTI_BONUS = 25;                // per extra kill in the same round

function seeded(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  s = (s >>> 0) || 1;
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909); s >>>= 0; return s / 4294967296; };
}

export function enrichMap(g: GameState, m: MapPlay, lineups: [string[], string[]], seed: string) {
  if (m.enriched) return;
  const rnd = seeded(`${seed}:${m.map}:${m.score.join("-")}`);
  const side = (id: string) => (lineups[0].includes(id) ? 0 : 1);
  const util = (id: string) => {
    const p = g.players[id];
    if (!p) return 1;
    const cls = p.cls === "initiator" || p.cls === "controller" ? 1.5 : p.cls === "sentinel" ? 1.1 : 0.8;
    return cls * (0.5 + (p.attrs.utility + p.attrs.teamwork) / 40);
  };
  const box: Record<string, BoxLine> = m.box;
  const all = [...lineups[0], ...lineups[1]];
  for (const id of all) box[id] ??= { k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0 };
  for (const id of all) Object.assign(box[id], { a: 0, kast: 0, dmg: 0, acs: 0 });
  for (const r of m.rounds) {
    const feed = r.feed ?? [];
    const alive = new Set(all);
    const roundKills: Record<string, number> = {};
    const assisted = new Set<string>(), traded = new Set<string>();
    feed.forEach(([k, v], i) => {
      const enemiesAlive = all.filter((x) => side(x) !== side(k) && alive.has(x)).length;
      box[k].acs! += KILL_BONUS[Math.max(0, Math.min(4, enemiesAlive - 1))];
      roundKills[k] = (roundKills[k] ?? 0) + 1;
      // damage: the killer does most of the 150 hp, an assister the rest
      const mates = all.filter((x) => x !== k && side(x) === side(k) && alive.has(x));
      let killerDmg = 150;
      if (mates.length && rnd() < BOX.ASSIST_P) {
        const w = mates.map(util), tot = w.reduce((s, x) => s + x, 0);
        let pick = rnd() * tot, j = 0;
        while (pick > w[j] && j < w.length - 1) pick -= w[j++];
        const as = mates[j];
        box[as].a! += 1; assisted.add(as);
        const part = 35 + Math.round(rnd() * 40);
        box[as].dmg! += part; killerDmg -= part;
      }
      box[k].dmg! += killerDmg;
      alive.delete(v);
      // traded: the killer of v dies to one of v's teammates within the next four kills
      for (let j = i + 1; j <= i + 4 && j < feed.length; j++) if (feed[j][1] === k && side(feed[j][0]) === side(v)) { traded.add(v); break; }
    });
    for (const [id, n] of Object.entries(roundKills)) if (n > 1) box[id].acs! += MULTI_BONUS * (n - 1);
    const died = new Set(feed.map(([, v]) => v));
    for (const id of all) {
      // chip damage that did not end in a kill
      box[id].dmg! += Math.round(rnd() * (died.has(id) ? 55 : 75));
      if ((roundKills[id] ?? 0) > 0 || assisted.has(id) || !died.has(id) || traded.has(id)) box[id].kast += 1;
    }
  }
  for (const id of all) box[id].acs = Math.round(box[id].acs! + box[id].dmg!);
  m.enriched = true;
}

/** Enrich every map of a series result (idempotent). */
export function enrichSeries(g: GameState, res: { lineups: [string[], string[]]; maps: MapPlay[] }, seed: string) {
  for (const m of res.maps) enrichMap(g, m, res.lineups, seed);
}
