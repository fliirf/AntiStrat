// Player traits (playing habits and strengths). The catalog comes from the dataset pipeline
// (engine/antistrat/players/data/traits.json). Real players carry their measured traits; generated
// players get a few from their attributes. Most traits can be trained one at a time (weeks to
// months, see skills.ts); "earned" ones (latih=false) come from match statistics each season.
import RAW from "./data/traits.json";
import { ALL_AGENTS, MAP_NAMES, MAP_POOL } from "./data/agents";
import type { AttrKey, Player } from "./types";
import { Rng, clamp } from "./rng";

export interface TraitDef {
  id: string; name: string; desc: string; group: string;
  trainable: boolean; conflicts: string[]; negative: boolean;
  agent?: string; map?: string;
}

export const MAX_TRAITS = 5;

const CATALOG = (RAW as { id: string; n: string; d: string; g: string; l: boolean; k: string[]; neg: boolean }[])
  .map((x): TraitDef => ({ id: x.id, name: x.n, desc: x.d, group: x.g, trainable: x.l, conflicts: x.k, negative: x.neg }));
const BY_ID = new Map(CATALOG.map((t) => [t.id, t]));

export const agentKey = (a: string) => a.toLowerCase().replace(/[^a-z]/g, "");
const AGENT_BY_KEY = new Map(ALL_AGENTS.map((a) => [agentKey(a), a]));

/** Definition for a trait id, including the per-agent (main_jett) and per-map (spesialis_lotus) templates. */
export function traitDef(id: string): TraitDef | undefined {
  const fixed = BY_ID.get(id);
  if (fixed && !id.includes("{")) return fixed;
  const m = /^(main|spesialis)_(.+)$/.exec(id);
  if (!m) return undefined;
  if (m[1] === "main") {
    const agent = AGENT_BY_KEY.get(m[2]);
    const t = BY_ID.get("main_{x}");
    if (!agent || !t) return undefined;
    return { ...t, id, name: `${agent} main`, desc: t.desc.replace(/\{X\}/g, agent), agent };
  }
  const name = MAP_NAMES[m[2]];
  const t = BY_ID.get("spesialis_{x}");
  if (!name || !t) return undefined;
  return { ...t, id, name: `Spesialis ${name}`, desc: t.desc.replace(/\{X\}/g, name), map: m[2] };
}

export const GROUP_LABEL: Record<string, string> = {
  agent: "Agent", senjata: "Senjata", duel: "Duel", aim: "Aim", output: "Output", posisi: "Posisi",
  utility: "Utility", taktik: "Taktik", mental: "Mental", map: "Map",
};

export const hasTrait = (p: Player, id: string) => !!p.traits?.some((t) => t.id === id);
export const traitIds = (p: Player) => (p.traits ?? []).map((t) => t.id);

/** Is `id` blocked by a trait the player already has (either side of the conflict list)? */
export function conflictsWith(p: Player, id: string): string | null {
  const d = traitDef(id);
  for (const t of p.traits ?? []) {
    const o = traitDef(t.id);
    if (d?.conflicts.includes(t.id) || o?.conflicts.includes(id)) return t.name;
  }
  return null;
}

export function addTrait(p: Player, id: string): boolean {
  const d = traitDef(id);
  if (!d || hasTrait(p, id) || conflictsWith(p, id)) return false;
  if ((p.traits?.length ?? 0) >= MAX_TRAITS) return false;
  (p.traits ??= []).push({ id, name: d.name });
  return true;
}

export function removeTrait(p: Player, id: string) {
  if (!p.traits) return;
  p.traits = p.traits.filter((t) => t.id !== id);
  if (!p.traits.length) p.traits = undefined;
}

/** Attribute preconditions for training a trait; below them training is much slower. */
export const TRAIT_REQ: Record<string, [AttrKey, number][]> = {
  operator: [["operator", 13]], flick: [["headshot", 13], ["aim", 13]], jiggle_peek: [["movement", 13]],
  wide_swing: [["trading", 11]], spray_transfer: [["spray", 13]], sheriff: [["headshot", 13]],
  outlaw_marshal: [["operator", 11]], judge_dekat: [["positioning", 11]], ronde_pistol: [["aim", 12]],
  pembuka_agresif: [["agresi", 12]], partner_trade: [["trading", 12], ["teamwork", 11]],
  lurker: [["positioning", 12], ["timing", 12]], anchor_kokoh: [["positioning", 13]], spesialis_retake: [["utility", 11], ["clutch", 11]],
  off_angle: [["positioning", 12]], support_utility: [["utility", 12]], lineup: [["utility", 13]], timing_smoke: [["utility", 12], ["timing", 12]],
  pencari_info: [["utility", 12], ["gameSense", 12]], igl_terstruktur: [["leadership", 13]], igl_mid_round: [["leadership", 13], ["gameSense", 14]],
  fake: [["gameSense", 13]], eco_ninja: [["aim", 12]], tempo_cepat: [["agresi", 11]], sabar: [["composure", 12]],
  pembakar_semangat: [["komunikasi", 13]], sentinel_agresif: [["agresi", 12]], duelis_pendukung: [["utility", 11]],
  flex_agent: [["gameSense", 12]], pool_luas: [],
};

/** Requirements the player misses for a trait ([attr, need] pairs; agent/map templates check proficiency). */
export function missingReq(p: Player, id: string): string[] {
  const d = traitDef(id);
  if (!d) return [];
  if (d.agent) return (p.agents[d.agent] ?? 0) >= 15 ? [] : [`${d.agent} ≥ 15`];
  if (d.map) return (p.maps[d.map] ?? 0) >= 14 ? [] : [`${MAP_NAMES[d.map]} ≥ 14`];
  return (TRAIT_REQ[id] ?? []).filter(([k, v]) => p.attrs[k] < v).map(([k, v]) => `${k} ≥ ${v}`);
}

/** Traits this player could start training now (not held, not blocked; negative ones he holds can be unlearned). */
export function trainOptions(p: Player): { def: TraitDef; unlearn: boolean; missing: string[] }[] {
  const out: { def: TraitDef; unlearn: boolean; missing: string[] }[] = [];
  for (const t of p.traits ?? []) { const d = traitDef(t.id); if (d?.negative) out.push({ def: d, unlearn: true, missing: [] }); }
  const ids = CATALOG.filter((t) => t.trainable && !t.negative && !t.id.includes("{")).map((t) => t.id);
  const topAgents = Object.entries(p.agents).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => `main_${agentKey(a)}`);
  const topMaps = MAP_POOL.slice().sort((a, b) => (p.maps[b] ?? 0) - (p.maps[a] ?? 0)).slice(0, 3).map((m) => `spesialis_${m}`);
  for (const id of [...topAgents, ...topMaps, ...ids]) {
    if (hasTrait(p, id) || conflictsWith(p, id)) continue;
    const def = traitDef(id);
    if (def) out.push({ def, unlearn: false, missing: missingReq(p, id) });
  }
  return out;
}

// ---------------------------------------------------------------- generated players

/** A few traits for a generated player from his attributes and pool (real players bring their own). */
export function seedTraits(p: Player, rng: Rng) {
  const a = p.attrs;
  const cand: [string, number][] = [];
  const top = Object.entries(p.agents).sort((x, y) => y[1] - x[1])[0];
  if (top && top[1] >= 17) cand.push([`main_${agentKey(top[0])}`, (top[1] - 15) * 0.25]);
  const best = MAP_POOL.slice().sort((x, y) => (p.maps[y] ?? 0) - (p.maps[x] ?? 0))[0];
  if ((p.maps[best] ?? 0) >= 15) cand.push([`spesialis_${best}`, 0.4]);
  const add = (id: string, x: number, at: number, w = 0.12) => { if (x >= at) cand.push([id, (x - at + 1) * w]); };
  add("operator", a.operator, 15, 0.2); add("flick", (a.headshot + a.aim) / 2, 15); add("jiggle_peek", a.movement, 15);
  add("spray_transfer", a.spray, 16); add("pembuka_agresif", a.agresi, 15); add("partner_trade", a.trading, 15);
  add("support_utility", a.utility, 15); add("anchor_kokoh", a.positioning, 16); add("pencari_info", (a.utility + a.gameSense) / 2, 15);
  add("igl_terstruktur", a.leadership, 15); add("pembakar_semangat", a.komunikasi, 16); add("sheriff", a.headshot, 16, 0.06);
  if (p.primaryRole === "lurk") cand.push(["lurker", 0.5]);
  if (p.hidden.konsistensi >= 16) cand.push(["konsisten", 0.3]);
  if (p.hidden.bigMatch >= 16) cand.push(["big_match", 0.25]);
  if (a.clutch >= 16) cand.push(["clutch", 0.3]);
  if (p.hidden.temperamen <= 5) cand.push(["mudah_tilt", 0.35]);
  if (a.agresi >= 15 && a.composure <= 10) cand.push(["suka_overpeek", 0.3]);
  for (const [id, w] of rng.shuffle(cand)) if (rng.chance(clamp(w, 0, 0.7))) addTrait(p, id);
  if ((p.traits?.length ?? 0) > 3) p.traits = p.traits!.slice(0, 3);
}

