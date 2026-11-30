// Agent and map proficiency over time, individual skill training (agent, map or trait, one at a
// time, as in big football manager games' "individual training"), earned traits from match stats,
// and what traits do in the match engine.
//
// Proficiency scale is 1-20 like attributes. Rough pace:
// - agent focus: an in-class agent from 8 to 15 in about 4 months (faster when young and adaptable,
//   with a good tactical coach); off-class agents learn ~35% slower; above 15 it slows a lot.
// - playing an agent officially adds a little each map; an agent not played for 3 months and outside
//   the player's top four fades by about 1 point per quarter, never below 6.
// - maps: playbook sessions and official maps raise the active pool; maps out of the pool fade slowly.
// - traits: weeks to months; professionalism, adaptability, age and the coach decide the pace,
//   attribute preconditions (TRAIT_REQ) decide whether it sticks. Negative traits can be trained away.
import { AGENTS, MAP_NAMES, MAP_POOL, agentClass } from "./data/agents";
import { ageOn } from "./dates";
import { addMsg } from "./inbox";
import { Rng, clamp } from "./rng";
import { MAX_TRAITS, addTrait, conflictsWith, hasTrait, missingReq, removeTrait, traitDef, trainOptions } from "./traits";
import type { GameState, Player, SkillFocus, Team } from "./types";

const monthIdx = (g: GameState) => g.season * 12 + Number(g.date.slice(5, 7));

const ageMul = (age: number) => (age <= 20 ? 1.2 : age <= 24 ? 1 : age <= 28 ? 0.8 : 0.6);
const ceilMul = (v: number) => (v < 10 ? 1.3 : v < 15 ? 1 : v < 18 ? 0.5 : 0.22);

export function focusLabel(f: SkillFocus): string {
  if (f.kind === "agent") return `Agent: ${f.id}`;
  if (f.kind === "map") return `Map: ${MAP_NAMES[f.id] ?? f.id}`;
  const d = traitDef(f.id);
  return `${f.unlearn ? "Hilangkan" : "Trait"}: ${d?.name ?? f.id}`;
}

/** Why the player can't start this focus now, or null. */
export function focusBlock(p: Player, kind: SkillFocus["kind"], id: string): string | null {
  if (kind === "agent") return (p.agents[id] ?? 0) >= 19.5 ? "Sudah maksimal" : null;
  if (kind === "map") return (p.maps[id] ?? 0) >= 19.5 ? "Sudah maksimal" : null;
  const d = traitDef(id);
  if (!d) return "Trait tidak dikenal";
  if (hasTrait(p, id)) return d.negative ? null : "Sudah punya";
  if (!d.trainable) return "Didapat dari statistik pertandingan";
  const c = conflictsWith(p, id);
  if (c) return `Bentrok dengan ${c}`;
  if ((p.traits?.length ?? 0) >= MAX_TRAITS) return `Maksimal ${MAX_TRAITS} trait`;
  return null;
}

export function setFocus(g: GameState, p: Player, kind: SkillFocus["kind"] | null, id = "") {
  if (!kind) { p.skillFocus = undefined; return; }
  const unlearn = kind === "trait" && hasTrait(p, id) && !!traitDef(id)?.negative;
  const cur = kind === "agent" ? p.agents[id] ?? 3 : kind === "map" ? p.maps[id] ?? 7 : 0;
  p.skillFocus = { kind, id, prog: Math.round(cur * 10) / 10, since: g.date, ...(unlearn ? { unlearn: true } : {}) };
}

/** Weekly gain for an agent or map focus (proficiency points). */
export function profGain(g: GameState, p: Player, kind: "agent" | "map", id: string, coach: number): number {
  const cur = (kind === "agent" ? p.agents[id] : p.maps[id]) ?? (kind === "agent" ? 3 : 7);
  const adapt = 0.6 + 0.03 * p.hidden.adaptabilitas;
  const cls = kind === "agent" ? (agentClass(id) === p.cls ? 1.25 : 0.8) : 1;
  return 0.42 * ageMul(ageOn(p.birth, g.date)) * adapt * coach * cls * ceilMul(cur);
}

/** Weeks a trait focus is expected to take. */
export function traitWeeks(g: GameState, p: Player, id: string, coach: number, unlearn = false): number {
  const prof = 0.6 + 0.03 * p.hidden.profesionalisme;
  const adapt = 0.7 + 0.02 * p.hidden.adaptabilitas;
  const age = ageOn(p.birth, g.date);
  const fAge = age < 21 ? 1.25 : age < 24 ? 1.1 : age < 28 ? 0.9 : 0.7;
  const miss = unlearn ? 1 : missingReq(p, id).length ? 0.35 : 1;
  return Math.round((unlearn ? 18 : 14) / (prof * adapt * fAge * coach * miss));
}

/** One week of individual skill training. `coach` is the tactical coaching factor (about 0.8-1.3). */
export function skillWeekly(g: GameState, rng: Rng, p: Player, coach: number, mine: boolean) {
  const f = p.skillFocus;
  if (!f) return;
  if (f.kind === "agent" || f.kind === "map") {
    const bag = f.kind === "agent" ? p.agents : p.maps;
    bag[f.id] = clamp((bag[f.id] ?? (f.kind === "agent" ? 3 : 7)) + profGain(g, p, f.kind, f.id, coach), 1, 20);
    f.prog = Math.round(bag[f.id] * 10) / 10;
    if (bag[f.id] >= 19.5) p.skillFocus = undefined;
    return;
  }
  const weeks = Math.max(4, traitWeeks(g, p, f.id, coach, f.unlearn));
  f.prog = Math.min(100, f.prog + 100 / weeks);
  if (f.prog < 100) return;
  const d = traitDef(f.id);
  const name = d?.name ?? f.id;
  if (f.unlearn) {
    if (rng.chance(0.5 + 0.025 * p.hidden.profesionalisme)) {
      removeTrait(p, f.id); p.skillFocus = undefined;
      if (mine) addMsg(g, { from: "Staf pelatih", kind: "staff", subject: `${p.handle} lepas dari kebiasaan "${name}"`, body: `Latihan individual berhasil: ${p.handle} tidak lagi punya trait ${name}.`, link: `/player/${p.id}` });
    } else f.prog = 55;
    return;
  }
  const miss = missingReq(p, f.id).length;
  const chance = clamp(0.5 + 0.02 * p.hidden.profesionalisme + 0.01 * p.hidden.adaptabilitas - miss * 0.2, 0.1, 0.95);
  if (rng.chance(chance) && addTrait(p, f.id)) {
    p.skillFocus = undefined;
    if (mine) addMsg(g, { from: "Staf pelatih", kind: "staff", important: true, subject: `${p.handle} menguasai trait baru: ${name}`, body: `Setelah latihan individual sejak ${f.since}, ${p.handle} sekarang punya trait ${name}. ${d?.desc ?? ""}`, link: `/player/${p.id}` });
  } else {
    f.prog = 60;
    if (mine) addMsg(g, { from: "Staf pelatih", kind: "staff", subject: `${p.handle} belum konsisten dengan ${name}`, body: `Latihan ${name} belum menempel di pertandingan.${miss ? " Atribut dasarnya belum cukup: " + missingReq(p, f.id).join(", ") + "." : ""} Latihan berlanjut.`, link: `/player/${p.id}` });
  }
}

/** Team playbook sessions keep the squad sharp on the active map pool. */
export function playbookMaps(t: Team, g: GameState, sessions: number) {
  if (!sessions) return;
  for (const id of t.playerIds) {
    const p = g.players[id];
    if (!p) continue;
    for (const m of MAP_POOL) { const v = p.maps[m] ?? 7; if (v < 15) p.maps[m] = Math.round(clamp(v + 0.02 * sessions * ceilMul(v), 1, 20) * 100) / 100; }
  }
}

/** Called for each official map a player plays on an agent. */
export function agentPlayed(g: GameState, p: Player, agent: string) {
  if (!agent) return;
  const v = p.agents[agent] ?? 3;
  p.agents[agent] = Math.round(clamp(v + 0.08 * ceilMul(v), 1, 20) * 100) / 100;
  (p.agentSeen ??= {})[agent] = monthIdx(g);
}

/** AI clubs pick skill work for their squads: weak agents in their own compositions first, then a trait. */
function aiFocus(g: GameState, rng: Rng) {
  for (const t of Object.values(g.teams)) {
    if (t.id === g.userTeamId || t.tier) continue;
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p || p.skillFocus) continue;
      const need = Object.values(t.tactics.comps).map((c) => c[id]).filter((a) => a && (p.agents[a] ?? 0) < 13);
      if (need.length) { setFocus(g, p, "agent", need[0]); continue; }
      if (!rng.chance(0.15)) continue;
      const opts = trainOptions(p).filter((o) => !o.missing.length && !focusBlock(p, "trait", o.def.id));
      if (opts.length) setFocus(g, p, "trait", rng.pick(opts).def.id);
    }
  }
}

/** Monthly fade of agents nobody has seen him play and of maps out of the pool. */
export function skillsMonthly(g: GameState, rng?: Rng) {
  if (rng) aiFocus(g, rng);
  const now = monthIdx(g);
  for (const p of Object.values(g.players)) {
    const top = new Set(Object.entries(p.agents).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([a]) => a));
    for (const [a, v] of Object.entries(p.agents)) {
      if (v <= 6 || top.has(a) || (p.skillFocus?.kind === "agent" && p.skillFocus.id === a)) continue;
      if (now - (p.agentSeen?.[a] ?? 0) < 3) continue;
      p.agents[a] = Math.max(6, Math.round((v - 0.33) * 100) / 100);
    }
    for (const [m, v] of Object.entries(p.maps)) {
      if (v <= 6 || MAP_POOL.includes(m) || (p.skillFocus?.kind === "map" && p.skillFocus.id === m)) continue;
      p.maps[m] = Math.max(6, Math.round((v - 0.15) * 100) / 100);
    }
  }
}

// ---------------------------------------------------------------- earned traits

const EARNED: [string, (p: Player) => number][] = [
  ["raja_duel", (p) => p.stats.fk / Math.max(1, p.stats.fk + p.stats.fd)],
  ["pemburu_kill", (p) => p.stats.k / Math.max(1, p.stats.rounds)],
  ["selalu_berguna", (p) => p.stats.kast / Math.max(1, p.stats.rounds)],
  ["clutch", (p) => p.stats.clutchWon / Math.max(1, p.stats.maps)],
];

/** Season end: the top 12% of regular VCT players by a stat earn its trait; those who fall out of the top 40% lose it. */
export function seasonTraits(g: GameState) {
  const pool = Object.values(g.players).filter((p) => p.teamId && !g.teams[p.teamId]?.tier && p.stats.maps >= 20);
  if (pool.length < 30) return;
  const gained: string[] = [], lost: string[] = [];
  for (const [id, f] of EARNED) {
    const sorted = pool.map((p) => [p, f(p)] as const).sort((a, b) => b[1] - a[1]);
    const hi = sorted[Math.floor(sorted.length * 0.12)][1], lo = sorted[Math.floor(sorted.length * 0.4)][1];
    const name = traitDef(id)?.name ?? id;
    for (const [p, v] of sorted) {
      const mine = p.teamId === g.userTeamId;
      if (v >= hi && !hasTrait(p, id) && addTrait(p, id)) { if (mine) gained.push(`${p.handle}: ${name}`); }
      else if (v < lo && hasTrait(p, id)) { removeTrait(p, id); if (mine) lost.push(`${p.handle}: ${name}`); }
    }
  }
  if (gained.length || lost.length) addMsg(g, { from: "Analis", kind: "staff", subject: `Trait dari statistik musim ${g.season}`,
    body: [gained.length ? `Dapat: ${gained.join(", ")}.` : "", lost.length ? `Hilang: ${lost.join(", ")}.` : ""].filter(Boolean).join(" ") + " Trait ini dihitung ulang tiap akhir musim dari statistik resmi." });
}

// ---------------------------------------------------------------- match engine effects

export interface TraitFx {
  total: number;                       // extra on the management modifier (attribute points)
  agentMul: number;                    // multiplies an off-agent penalty
  attrs: Partial<Record<"aim" | "headshot" | "spray" | "movement" | "positioning" | "trading" | "teamwork" | "clutch" | "composure" | "konsistensi" | "agresi", number>>;
  low: number;                         // duel edge in pistol / eco rounds
  open: number;                        // duel edge in the opening duel
  retake: number;                      // duel edge defending after a plant
}

const FX: Record<string, Partial<Omit<TraitFx, "total" | "agentMul">> & { agentMul?: number }> = {
  flex_agent: { agentMul: 0.5 }, pool_luas: { agentMul: 0.75 },
  operator: { attrs: { aim: 0.5, positioning: 0.5 } }, sheriff: { low: 2 }, outlaw_marshal: { low: 1 }, judge_dekat: { retake: 1 },
  spray_transfer: { attrs: { spray: 1.5 } }, ronde_pistol: { low: 1.5 }, pembuka_agresif: { attrs: { agresi: 4 } },
  raja_duel: { open: 2 }, suka_overpeek: { open: -1.5, attrs: { agresi: 2 } }, flick: { attrs: { headshot: 1.5, aim: 0.5 } },
  jiggle_peek: { attrs: { movement: 1.5 } }, wide_swing: { attrs: { trading: 1 } }, pemburu_kill: { attrs: { aim: 0.5 } },
  partner_trade: { attrs: { trading: 1.5, teamwork: 0.5 } }, lurker: { attrs: { agresi: -4, positioning: 1 } },
  anchor_kokoh: { attrs: { positioning: 1.5, agresi: -2 }, retake: 0.5 }, spesialis_retake: { retake: 2 }, off_angle: { attrs: { positioning: 1 } },
  support_utility: { attrs: { teamwork: 1 } }, pencari_info: { attrs: { teamwork: 0.7, positioning: 0.3 } }, timing_smoke: { attrs: { teamwork: 0.7 } },
  lineup: { retake: 0.7 }, eco_ninja: { low: 1.5 }, clutch: { attrs: { clutch: 2, composure: 1 } }, konsisten: { attrs: { konsistensi: 3 } },
  mudah_tilt: { attrs: { composure: -2 } }, duelis_pendukung: { attrs: { trading: 1, teamwork: 1 } }, sentinel_agresif: { attrs: { agresi: 3 } },
  igl_terstruktur: { attrs: { teamwork: 1 } }, igl_mid_round: { attrs: { composure: 0.5, teamwork: 0.5 } },
};

/** What a player's traits do on this map and agent. `bigStage` for Masters and Champions. */
export function traitFx(p: Player, mapId: string, agent: string, bigStage = false): TraitFx {
  const fx: TraitFx = { total: 0, agentMul: 1, attrs: {}, low: 0, open: 0, retake: 0 };
  for (const t of p.traits ?? []) {
    if (t.id.startsWith("main_")) { if (agent && traitDef(t.id)?.agent === agent) fx.total += 0.35; continue; }
    if (t.id.startsWith("spesialis_")) { if (t.id === `spesialis_${mapId}`) fx.total += 0.35; continue; }
    if (t.id === "big_match") { if (bigStage) fx.total += 0.4; continue; }   // applied in simTeam
    const e = FX[t.id];
    if (!e) continue;
    if (e.agentMul) fx.agentMul = Math.min(fx.agentMul, e.agentMul);
    if (t.id === "sentinel_agresif" && agentClass(agent) !== "sentinel") continue;
    for (const [k, v] of Object.entries(e.attrs ?? {})) fx.attrs[k as keyof TraitFx["attrs"]] = (fx.attrs[k as keyof TraitFx["attrs"]] ?? 0) + v;
    fx.low += e.low ?? 0; fx.open += e.open ?? 0; fx.retake += e.retake ?? 0;
  }
  return fx;
}

/** Agents in the player's class, best first, for training pickers. */
export const classAgents = (p: Player) => [...AGENTS[p.cls]].sort((a, b) => (p.agents[b] ?? 0) - (p.agents[a] ?? 0));
