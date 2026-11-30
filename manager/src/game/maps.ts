// Competitive map pool rotation. Riot swaps a map in and out of the seven-map pool a couple of times
// a year (here in the offseason and with the July patch). The active pool lives in the save (g.mapPool)
// and is copied into MAP_POOL on load. A map coming back finds teams without a playbook for it
// (low familiarity) and players whose proficiency faded while it was out (skills.ts).
import { ALL_MAPS, DEFAULT_MAP_POOL, MAP_NAMES, MAP_POOL } from "./data/agents";
import { addMsg } from "./inbox";
import { Rng } from "./rng";
import { autoComp } from "./tactics";
import type { GameState } from "./types";

export function syncMapPool(g: GameState) {
  if (!g.mapPool) g.mapPool = [...DEFAULT_MAP_POOL];
  MAP_POOL.splice(0, MAP_POOL.length, ...g.mapPool);
}

/** Swap one map out of the pool for one that is out (the map out longest first). */
export function rotateMapPool(g: GameState, rng: Rng): { out: string; in: string } | null {
  syncMapPool(g);
  const pool = g.mapPool!;
  const outside = ALL_MAPS.filter((m) => !pool.includes(m));
  if (!outside.length) return null;
  const history = (g.mapHistory ??= {});
  const incoming = [...outside].sort((a, b) => (history[a] ?? "0000") .localeCompare(history[b] ?? "0000") || (rng.next() - 0.5))[0];
  // the longest-serving map leaves (ties broken at random)
  const outgoing = [...pool].sort((a, b) => (history[a] ?? "0000").localeCompare(history[b] ?? "0000") || (rng.next() - 0.5))[0];
  g.mapPool = [...pool.filter((m) => m !== outgoing), incoming].sort();
  history[incoming] = g.date; history[outgoing] = g.date;
  syncMapPool(g);
  for (const t of Object.values(g.teams)) {
    const tac = t.tactics;
    if (!tac) continue;
    delete tac.comps[outgoing]; delete tac.familiarity[outgoing];
    tac.comps[incoming] = autoComp(incoming, t.starters.map((id) => g.players[id]).filter(Boolean));
    tac.familiarity[incoming] = 20;
    tac.mapPriority = [...tac.mapPriority.filter((m) => m !== outgoing), incoming];
  }
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Map pool berubah: ${MAP_NAMES[incoming]} masuk, ${MAP_NAMES[outgoing]} keluar`,
    body: `Pool kompetitif sekarang: ${g.mapPool.map((m) => MAP_NAMES[m]).join(", ")}.\nPlaybook ${MAP_NAMES[incoming]} mulai dari nol: jadwalkan sesi playbook dan scrim di map itu. Pemain yang lama tidak memainkannya juga perlu waktu (latihan skill map di profil pemain).`, link: "/tactics" });
  return { out: outgoing, in: incoming };
}
