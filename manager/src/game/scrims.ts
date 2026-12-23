// Scrims as small matches (GDD "Latihan": scrim). Each scrim session in the weekly plan plays one
// practice map against a partner team with the real lineups. Results do not count anywhere, but
// they raise familiarity on the practised map (more after a win), give scouting knowledge of the
// partner, and nudge morale. Strong clubs may turn down a much weaker partner.
import { LEVEL, recordMap } from "./growth";
import { MAP_NAMES, MAP_POOL } from "./data/agents";
import { addDays } from "./dates";
import { clubFx } from "./infra";
import { clamp, Rng } from "./rng";
import { lineupFor, MapSim, simTeam } from "./sim";
import { styleBias } from "./style";
import type { GameState, ScrimLog, ScrimSettings, Team } from "./types";

export const scrimSettings = (g: GameState): ScrimSettings => (g.scrimSettings ??= { partner: "auto", map: "auto" });
export const scrimLog = (g: GameState): ScrimLog[] => (g.scrimLog ??= []);

function pickPartner(g: GameState, rng: Rng, us: Team): Team | null {
  const s = scrimSettings(g);
  const pool = Object.values(g.teams).filter((t) => !t.tier && t.id !== us.id && t.region === us.region);
  if (s.partner !== "auto") return g.teams[s.partner] ?? null;
  // auto: a team of similar reputation that we do not play in the next week
  const soon = new Set(g.fixtures.filter((f) => !f.result && f.date <= addDays(g.date, 7)).flatMap((f) => [f.home, f.away]));
  const ok = pool.filter((t) => !soon.has(t.id)).sort((a, b) => Math.abs(a.reputation - us.reputation) - Math.abs(b.reputation - us.reputation));
  return ok.length ? rng.pick(ok.slice(0, 4)) : null;
}

/** Weekly: play `sessions` scrim maps for the user team. */
export function weeklyScrims(g: GameState, rng: Rng, sessions: number) {
  if (sessions <= 0) return;
  const us = g.teams[g.userTeamId];
  const s = scrimSettings(g);
  const partner = pickPartner(g, rng, us);
  if (!partner) return;
  if (partner.reputation - us.reputation > 1800 && rng.chance(0.5)) {
    scrimLog(g).unshift({ date: g.date, partner: partner.id, map: "-", score: [0, 0], note: `${partner.short} menolak scrim minggu ini (beda level terlalu jauh).` });
    return;
  }
  const lu = [lineupFor(g, us), lineupFor(g, partner)];
  const fx = clubFx(g, us);
  for (let i = 0; i < Math.min(sessions, 4); i++) {
    const map = s.map !== "auto" ? s.map : us.tactics.mapPriority[i % 3] ?? rng.pick(MAP_POOL);
    if (fx.drop && rng.chance(fx.drop)) {
      scrimLog(g).unshift({ date: g.date, partner: partner.id, map: "-", score: [0, 0], note: `Scrim ${MAP_NAMES[map] ?? map} batal: koneksi internet kita putus.` });
      continue;
    }
    const sim = new MapSim(rng, simTeam(g, us, lu[0], map), simTeam(g, partner, lu[1], map), map, 0, styleBias(g, us, partner, map));
    while (sim.step(rng)) { /* play */ }
    const mp = sim.result();
    for (const id of lu[0]) { const p = g.players[id]; if (p) recordMap(p, mp.box[id], mp.rounds.length, LEVEL.scrim); }
    const won = sim.score[0] > sim.score[1];
    us.tactics.familiarity[map] = clamp((us.tactics.familiarity[map] ?? 50) + (won ? 2 : 1.2) * fx.scrim, 0, 100);
    partner.tactics.familiarity[map] = clamp((partner.tactics.familiarity[map] ?? 50) + 1, 0, 100);
    for (const id of partner.playerIds) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + 5, 0, 95);
    for (const id of lu[0]) { const p = g.players[id]; if (p) p.morale = clamp(p.morale + (won ? 1 : -0.5), 0, 100); }
    const upcoming = g.fixtures.some((f) => !f.result && f.date <= addDays(g.date, 21) && ((f.home === us.id && f.away === partner.id) || (f.away === us.id && f.home === partner.id)));
    scrimLog(g).unshift({ date: g.date, partner: partner.id, map, score: sim.score, note: upcoming ? "Lawan resmi dalam 3 minggu: kita dapat info, tapi mereka juga ikut berlatih di map ini." : won ? "Eksekusi rapi." : "Banyak bahan untuk VOD review." });
  }
  if (scrimLog(g).length > 30) scrimLog(g).length = 30;
}
