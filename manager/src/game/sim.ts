// Match simulation: rounds as chains of logistic duels with economy, trades, plant, post-plant and
// clutches. Every match, the user's included, runs here, because the round cards (gameplan.ts), the
// defenders' posts and the players' nerves (mood.ts) have to be the ones the replay shows. The Python
// quick engine (engine/antistrat/quick) stays as the calibration reference.
import { isImport } from "./subregions";
import { MAP_POOL, PATCH } from "./data/agents";
import { Rng, clamp, sigmoid } from "./rng";
import { pairKey } from "./world";
import { instructionDelta, playParams, styleBias } from "./style";
import { traitFx } from "./skills";
import { jetlagMod } from "./travel";
import { iglMod } from "./leadership";
import { stressMod } from "./wellbeing";
import { teamForm } from "./form";
import { buyOf, cardLabel, counterApproach, counterSetup, iglAttack, iglDefense, masteryTable, placeDefense, planOf, roundEdge, sitesOf, thinnestSite,
  type AtkCall, type BuyRules, type Calls, type CardKey, type DefCall, type MapPlan, type Placement, type Seen, type Site } from "./gameplan";
import { feel, moodShift, pressureAt, startVital, timeoutEffect, type TimeoutKind, type Vital } from "./mood";
import { agentClass } from "./data/agents";
import { MAP_BIAS } from "./data/mapbias";
import { ECO, newKits, packKit, payRound, teamBuy, type Kit } from "./roundeco";
import { ageOn } from "./dates";
import { RULES } from "./rules";
import type { AgentClass, BoxLine, GameState, MapPlay, Player, RoundLog, SeriesResult, Team, VetoStep } from "./types";

export const ENGINE_ATTRS = ["aim", "reaksi", "headshot", "spray", "movement", "positioning", "trading", "teamwork", "clutch", "composure", "konsistensi"] as const;
export type EngineAttrs = Record<(typeof ENGINE_ATTRS)[number] | "agresi", number>;

export interface SimTeam {
  id: string; name: string; ids: string[]; names: string[]; attrs: EngineAttrs[]; pp?: ReturnType<typeof playParams>; fx?: { low: number; open: number; retake: number }[];
  plan?: MapPlan; buy?: BuyRules; fam?: number;
  /** Team game IQ: lineup mean of brainOf (game sense, utility, map awareness, timing, comms). */
  brain?: number;
  /** Drill level per card (0-100) and how well the IGL reads the other side (0-1). */
  mastery?: Record<CardKey, number>; igl?: number;
  /** Class of the agent each player is on (what his ultimate does). */
  cls?: AgentClass[];
}
/** Per-round plan effects passed to the duel loop: phase edges and role indexes. */
interface RoundFx { pre: number; post: number; plant: number; entry: number; lurker: number; carrier: number; op: number; place?: Placement; retake?: boolean; noSave?: boolean }
const NO_ULT: Set<number> = new Set();
const NO_FX: RoundFx = { pre: 0, post: 0, plant: 1, entry: -1, lurker: -1, carrier: -1, op: -1 };

// Coefficients (TS fallback, tuned with sim.test.ts toward the GDD calibration targets)
// SKILL and AGG are fitted to real pro stat spreads by scripts/calibrate.ts (see scripts/calibrate/README.md).
export const K = {
  SKILL: 0.0235, SKILL_MULT: 1.8, AGG: 0.12, AGG_DEF: 0.8, ENTRY: 2.5, CLUTCH_BASE: 0.7, HOLD_PRE: 0.79, HOLD_POST: 0.6, NUMBERS: 0.25, TRADE: 0.6, CLUTCH: 0.04, FORM: 0.1, TACTIC: 0.7, BRAIN: 0.025,
  LOCAL: 0.3, CARDS: 1.1,
  PLANT_ADV: 0.35, PLANT_DIS: 0.1, DEFUSE: 0.79, EDGE_3V1: 1.0, EDGE_3V2: 0.45, EDGE_2V1: 1.75, ARMOR: 0.28,
  // saving: chance per fight that a side two or more down gives the round up to keep its guns
  SAVE_ATK: 0.13, SAVE_DEF: 0.16,
  // ultimates: points needed, chance a ready player uses it in a buy round, and what it is worth (duel logits)
  ULT_COST: 7, ULT_ORB: 1.1, ULT_USE: 0.45, ULT_DUEL: 0.55, ULT_TEAM: 0.16,
};
const EDGE = (a: number, d: number) => {
  if (a === d) return 0;
  const hi = Math.max(a, d), lo = Math.min(a, d);
  const e = hi === 3 && lo === 1 ? K.EDGE_3V1 : hi === 3 ? K.EDGE_3V2 : K.EDGE_2V1;
  return a > d ? e : -e;
};

// ---------- effective attributes (management layer -> engine) ----------

export function teamChemistry(g: GameState, ids: string[]): number {
  let s = 0, n = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { s += g.chemistry[pairKey(ids[i], ids[j])] ?? 30; n++; }
  return n ? s / n : 30;
}

export interface Modifiers { form: number; morale: number; map: number; agent: number; chemistry: number; fatigue: number; familiarity: number; coach: number; jetlag: number; igl: number; mental: number; total: number }

export function modifiers(g: GameState, team: Team, p: Player, mapId: string, agent: string, chem: number): Modifiers {
  const morale = ((p.morale - 60) / 40) * 0.5;
  const map = (((p.maps[mapId] ?? 8) - 12) / 8) * 0.6;
  const prof = p.agents[agent] ?? 3;
  const tf = traitFx(p, mapId, agent);
  const agent_ = (prof < 12 ? -(12 - prof) * 0.12 * tf.agentMul : (prof - 12) * 0.04) + ((PATCH.strength[agent] ?? 1) - 1) * 5 + tf.total;
  const chemistry = ((chem - 55) / 30) * 0.5;
  const fatigue = -(p.fatigue / 100) * 0.8;
  const familiarity = (((team.tactics.familiarity[mapId] ?? 50) - 50) / 50) * 0.4;
  const hc = team.staffIds.map((id) => g.staff[id]).find((s) => s?.role === "headCoach");
  const coach = hc ? ((hc.attrs.taktik ?? 10) - 10) * 0.03 : -0.2;
  const jetlag = jetlagMod(g, team);
  const igl = iglMod(g, team, p);
  const mental = stressMod(p);
  const form = teamForm(g, team);
  const total = clamp(form + morale + map + agent_ + chemistry + fatigue + familiarity + coach + jetlag + igl + mental, -3.5, 2.5);
  return { form, morale, map, agent: agent_, chemistry, fatigue, familiarity, coach, jetlag, igl, mental, total };
}

/** `big`: Masters or Champions (the big-match trait kicks in). */
/** A player's game IQ on the attribute scale: the CA attributes the duel model does not use. */
export const brainOf = (p: Player) => {
  const a = p.attrs;
  return 0.3 * a.gameSense + 0.25 * a.utility + 0.15 * a.mapAwareness + 0.15 * a.timing + 0.15 * a.komunikasi;
};

export function simTeam(g: GameState, team: Team, lineup: string[], mapId: string, big = false): SimTeam {
  const chem = teamChemistry(g, lineup);
  const comp = team.tactics.comps[mapId] ?? {};
  const fx: { low: number; open: number; retake: number }[] = [];
  const hype = lineup.some((id) => g.players[id].traits?.some((t) => t.id === "pembakar_semangat")) ? 0.5 : 0;
  const attrs = lineup.map((id) => {
    const p = g.players[id];
    const d = modifiers(g, team, p, mapId, comp[id] ?? "", chem).total + (big && p.traits?.some((t) => t.id === "big_match") ? 0.4 : 0);
    const a = p.attrs;
    const ins = { ...instructionDelta(p, team.tactics.instructions?.[id]) } as Record<string, number>;
    const tf = traitFx(p, mapId, comp[id] ?? "");
    for (const [k, x] of Object.entries(tf.attrs)) ins[k] = (ins[k] ?? 0) + x;
    if (hype) ins.composure = (ins.composure ?? 0) + hype;
    fx.push({ low: tf.low, open: tf.open, retake: tf.retake });
    const v = (x: number, k: string) => clamp(x + d + (ins[k] ?? 0), 1, 20);
    return {
      aim: v(a.aim, "aim"), reaksi: v(a.reaksi, "reaksi"), headshot: v(a.headshot, "headshot"), spray: v(a.spray, "spray"), movement: v(a.movement, "movement"),
      positioning: v(a.positioning, "positioning"), trading: v(a.trading, "trading"), teamwork: v(a.teamwork, "teamwork"), clutch: v(a.clutch, "clutch"),
      composure: v(a.composure, "composure"), konsistensi: clamp(p.hidden.konsistensi + (ins.konsistensi ?? 0), 1, 20), agresi: clamp(a.agresi + (ins.agresi ?? 0), 1, 20),
    };
  });
  const plan = structuredClone(planOf(team, mapId));
  // the call comes from the best in-game leader in the five
  const igl = Math.max(...lineup.map((id) => { const p = g.players[id]; return (0.6 * p.attrs.gameSense + 0.4 * p.attrs.komunikasi) * (p.primaryRole === "igl" ? 1 : 0.8); }));
  return { id: team.id, name: team.name, ids: lineup, names: lineup.map((id) => g.players[id].handle), attrs, pp: playParams(team), fx,
    cls: lineup.map((id) => (comp[id] ? agentClass(comp[id]) : g.players[id].cls)),
    plan, buy: buyOf(team), fam: team.tactics.familiarity[mapId] ?? 50, brain: lineup.reduce((s, id) => s + brainOf(g.players[id]), 0) / lineup.length,
    mastery: masteryTable(team), igl: clamp((igl - 6) / 12, 0.1, 1) };
}

// ---------- TS quick engine ----------

const aggW = (agresi: number) => Math.exp(K.AGG * (agresi - 10));

const duelSkill = (a: EngineAttrs) => 0.35 * a.aim + 0.2 * a.reaksi + 0.15 * a.headshot + 0.1 * a.spray + 0.1 * a.movement + 0.1 * a.positioning;

interface TeamEco { kits: Kit[]; streak: number }

function playRound(rng: Rng, att: SimTeam, def: SimTeam, kitA: Kit[], kitD: Kit[], formA: number[], formD: number[], bias: number, ph: RoundFx = NO_FX, ultA: Set<number> = NO_ULT, ultD: Set<number> = NO_ULT) {
  let carrierDown = false;
  const alive = { a: [0, 1, 2, 3, 4], d: [0, 1, 2, 3, 4] };
  const kills: Record<string, number> = {};
  let planted = false, fb: "a" | "d" | null = null, lastDeath: "a" | "d" | null = null;
  let fbPair: [string, string] | null = null;
  const feed: [string, string][] = [];
  let plantAfter: number | null = null;
  // the smarter side wins a share of every fight through better utility, info and calls
  const brain = K.BRAIN * ((att.brain ?? 0) - (def.brain ?? 0));
  // ultimates in play: duelists win their own fights with it, initiators and controllers open the site
  // for everyone (attack before the plant, defense on the retake), sentinels hold it
  const clsOf = (t: SimTeam, i: number) => t.cls?.[i] ?? "duelist";
  const ultZ = (t: SimTeam, set: Set<number>, side: "a" | "d", i: number, planted: boolean) => {
    if (!set.size) return 0;
    let z = 0;
    for (const u of set) {
      const c = clsOf(t, u);
      if (c === "duelist") { if (u === i) z += K.ULT_DUEL; }
      else if (c === "sentinel") z += side === "d" || planted ? K.ULT_TEAM : K.ULT_TEAM * 0.5;
      else z += side === "a" ? (planted ? K.ULT_TEAM * 0.6 : K.ULT_TEAM) : planted ? K.ULT_TEAM * 1.3 : K.ULT_TEAM * 0.7;
    }
    return z;
  };
  let saved: "a" | "d" | null = null;
  const lone: Partial<Record<"a" | "d", number>> = {};
  const S = (side: "a" | "d", i: number) => {
    const t = side === "a" ? att : def, f = t.fx?.[i];
    let s = duelSkill(t.attrs[i]) + (side === "a" ? formA : formD)[i];
    if (f) {
      if ((side === "a" ? kitA : kitD)[i].tier === 1) s += f.low;
      if (!fb) s += f.open;
      if (planted && side === "d") s += f.retake;
    }
    return s;
  };
  // Who is at the site: only defenders already there can fight. The rest rotate in after some duels,
  // and everyone converges once the spike is down. `REF` is how many are away under a standard setup.
  const place = ph.place;
  const REF = [3, 2, 2];
  const here = (i: number) => !place || planted || place.arr[i] <= feed.length;
  if (ph.retake && rng.chance(0.5)) { planted = true; plantAfter = 0; }
  while (alive.a.length && alive.d.length) {
    // giving the round up to keep the guns: attackers who are far down without a plant, defenders who
    // face a hopeless retake (never on the last round of a half or at map point: ph.noSave)
    if (fb && !ph.noSave) {
      const down = planted ? alive.a.length - alive.d.length : alive.d.length - alive.a.length;
      const side = planted ? "d" : "a";
      const worth = alive[side].filter((i) => (side === "a" ? kitA : kitD)[i].tier === 3).length;
      if (down >= 2 && worth && alive[side].length <= 2 && rng.chance(planted ? K.SAVE_DEF : K.SAVE_ATK)) { saved = side; break; }
    }
    let present = alive.d.filter(here);
    if (!present.length) {                       // nobody home: free plant, then the retake
      planted = true; plantAfter = feed.length;
      present = alive.d;
    }
    // the entry takes the first duel more often; an Operator holds the first angle on a full buy
    // Aggressive players take more duels on both sides, most of all the opening one (vlr first-duel share
    // runs from ~12% for passive controllers to ~33% for entry duelists; scripts/calibrate.ts fits AGG).
    const ai = rng.weighted(alive.a.map((i) => [i, aggW(att.attrs[i].agresi) * (!fb && i === ph.entry ? K.ENTRY : 1) * (!planted && i === ph.lurker ? 0.3 : 1)] as [number, number]));
    const di: number = !fb && kitD[ph.op]?.tier === 3 && present.includes(ph.op) && rng.chance(0.4) ? ph.op : rng.weighted(present.map((i) => [i, aggW(def.attrs[i].agresi) ** K.AGG_DEF] as [number, number]));
    let z: number = K.SKILL * K.SKILL_MULT * (S("a", ai) - S("d", di)) + bias + brain + EDGE(kitA[ai].tier, kitD[di].tier) + K.ARMOR * (kitA[ai].armor - kitD[di].armor)
      + ultZ(att, ultA, "a", ai, planted) - ultZ(def, ultD, "d", di, planted) + K.NUMBERS * (alive.a.length - alive.d.length);
    z += planted ? K.HOLD_POST + ph.post : -K.HOLD_PRE + ph.pre;
    if (place && !planted) z += K.LOCAL * (alive.d.length - present.length - Math.min(REF[feed.length] ?? 0, alive.d.length));
    if (!fb && di === ph.op && kitD[di].tier === 3) z -= 0.08;
    if (!planted && ai === ph.lurker && alive.a.length <= 3) z += 0.08;   // the lurker catches rotations
    if (lastDeath === "a") z += K.TRADE * (att.attrs[ai].trading / 20) * (att.pp?.tradeMul ?? 1);
    if (lastDeath === "d") z -= K.TRADE * (def.attrs[di].trading / 20) * (def.pp?.tradeMul ?? 1);
    if (!fb) z += (att.pp?.openWide ?? 0) - (def.pp?.openWide ?? 0) - (def.pp?.opDef ?? 0);
    if (alive.a.length === 1) z += K.CLUTCH * ((att.attrs[ai].clutch + att.attrs[ai].composure) / 2 - 10) - K.CLUTCH_BASE;
    if (alive.d.length === 1) z -= K.CLUTCH * ((def.attrs[di].clutch + def.attrs[di].composure) / 2 - 10) - K.CLUTCH_BASE;
    const aWins = rng.next() < sigmoid(z);
    const [kSide, kIdx, dSide, dIdx] = aWins ? (["a", ai, "d", di] as const) : (["d", di, "a", ai] as const);
    const kid = (kSide === "a" ? att : def).ids[kIdx];
    kills[kid] = (kills[kid] ?? 0) + 1;
    (kSide === "a" ? kitA : kitD)[kIdx].credits += ECO.KILL;
    feed.push([kid, (dSide === "a" ? att : def).ids[dIdx]]);
    alive[dSide] = alive[dSide].filter((x) => x !== dIdx);
    if (dSide === "a" && dIdx === ph.carrier && !planted) carrierDown = true;
    if (!fb) { fb = kSide; fbPair = [kid, (dSide === "a" ? att : def).ids[dIdx]]; }
    lastDeath = dSide;
    for (const s of ["a", "d"] as const) if (alive[s].length === 1 && lone[s] === undefined) lone[s] = alive[s === "a" ? "d" : "a"].length;
    if (!planted && alive.a.length) {
      const pPlant = (alive.a.length >= alive.d.length ? K.PLANT_ADV : K.PLANT_DIS) * (carrierDown ? 0.7 : 1) * ph.plant;
      if (rng.next() < pPlant) { planted = true; plantAfter = feed.length; }
    }
  }
  let winner: "a" | "d", how: string;
  if (saved === "a") { winner = "d"; how = "time"; }
  else if (saved === "d") { winner = "a"; how = "detonate"; }
  else if (!alive.d.length) { winner = "a"; how = planted ? "detonate" : "elim"; }
  else if (planted) {
    if (rng.next() < K.DEFUSE) { winner = "d"; how = "defuse"; } else { winner = "a"; how = "detonate"; }
  } else { winner = "d"; how = "elim"; }
  const clutches = (Object.entries(lone) as ["a" | "d", number][]).filter(([, vs]) => vs >= 1).map(([s, vs]) => ({ side: s, vs, won: s === winner }));
  return { winner, how, planted, fb, fbPair, kills, survA: alive.a, survD: alive.d, clutches, feed, plantAfter, saved };
}

/** Round-by-round map simulation. `simulateMap` runs it to the end; the interactive match screen
 * steps it and changes plans or calls timeouts between rounds.
 * Momentum: a team that has lost 3+ rounds in a row tilts (less with high composure) until it wins
 * a round or calls a timeout. A timeout also gives a short boost. */
export class MapSim {
  readonly teams: [SimTeam, SimTeam];
  readonly mapId: string;
  private form: number[][];
  private eco: [TeamEco, TeamEco] = [{ kits: newKits(), streak: 0 }, { kits: newKits(), streak: 0 }];
  /** Ultimate points of each player (kept over half time, as in the game). */
  ult: [number[], number[]] = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  private aFirst: boolean;
  score: [number, number] = [0, 0];
  rounds: RoundLog[] = [];
  box: Record<string, BoxLine> = {};
  lossRun: [number, number] = [0, 0];
  timeouts: [number, number] = [2, 2];
  boost: [number, number] = [0, 0];          // rounds of timeout boost left
  extra: [number, number] = [0, 0];          // half-time talk edge for the rest of the map
  timeoutLog: { round: number; team: 0 | 1 }[] = [];
  seen: [Seen[], Seen[]] = [[], []];         // each team's attack rounds, as the other side saw them
  calls: [Calls, Calls] = [{}, {}];          // cards the manager called; anything empty is the IGL's
  vitals: [Vital[], Vital[]];
  intel: { round: number; team: 0 | 1; text: string; site?: Site } | null = null;   // "Baca lawan" timeout
  private next: { round: number; atk: AtkCall; def: DefCall } | null = null;        // IGL calls drawn early for intel
  planLog: { round: number; team: 0 | 1; text: string }[] = [];
  done = false;
  private n = 0;
  constructor(rng: Rng, A: SimTeam, B: SimTeam, mapId: string, private bias = 0, public teamBias: [number, number] = [0, 0], public autoTimeouts: [boolean, boolean] = [true, true]) {
    this.teams = [A, B];
    this.mapId = mapId;
    this.bias += MAP_BIAS[mapId] ?? 0;
    this.form = this.teams.map((t) => t.attrs.map((a) => rng.gauss(0, K.FORM * (21 - a.konsistensi))));
    this.aFirst = rng.chance(0.5);
    this.vitals = [A, B].map((t) => t.attrs.map((a) => startVital(rng, a.composure))) as [Vital[], Vital[]];
    for (const t of this.teams) for (const id of t.ids) this.box[id] = { k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0 };
  }
  /** Which team attacks next round (0/1). */
  nextAttacker(): 0 | 1 {
    const n = this.n + 1, reg = n <= 24;
    return reg ? ((n <= 12) === this.aFirst ? 0 : 1) : (((n - 24) % 2 === 1) === this.aFirst ? 0 : 1);
  }
  /** What the team could buy next round, for the buy cards: average credits and the buy it would make by itself. */
  money(t: 0 | 1): { credits: number; auto: string; fixed: boolean } {
    const n = this.n + 1, ot = n > 24, pistol = !ot && (n === 1 || n === 13), last = n === 12 || n === 24;
    const kits = pistol ? newKits() : ot ? newKits(ECO.OT) : this.eco[t].kits.map((k) => ({ ...k }));
    const credits = Math.round(kits.reduce((s, k) => s + k.credits, 0) / 50) * 10;
    const st = this.eco[t].streak, r2 = n === 2 || n === 14, b = this.teams[t].buy;
    const auto = teamBuy(kits, { pistol, ot, must: !ot && (last || this.score[1 - t] === 12), bonus: r2 && st === 0, streak: st,
      forceAfter: b?.forceAfter ?? this.teams[t].pp?.forceStreak ?? 2, forceNow: r2 && b?.afterPistolLoss === "force" && st > 0 });
    return { credits, auto, fixed: pistol || ot };
  }
  timeout(t: 0 | 1, kind: TimeoutKind = "tenang", rng?: Rng): boolean {
    if (this.done || this.timeouts[t] <= 0) return false;
    this.timeouts[t]--;
    this.lossRun[t] = 0;
    this.boost[t] = 3;
    this.timeoutLog.push({ round: this.n + 1, team: t });
    this.vitals[t] = this.vitals[t].map((v) => timeoutEffect(v, kind));
    if (kind === "baca" && rng) this.scout(t, rng);
    return true;
  }
  /** The IGL calls for the next round (manager calls win). Drawn once, so intel stays true. */
  private draw(rng: Rng): { atk: AtkCall; def: DefCall } | null {
    const round = this.n + 1, a = this.nextAttacker(), d = (1 - a) as 0 | 1;
    const pa = this.teams[a].plan, pd = this.teams[d].plan;
    if (!pa || !pd) return null;
    if (this.next?.round !== round) {
      const rand = () => rng.next();
      this.next = { round, atk: iglAttack(rand, pa.atk, this.seen[a], this.mapId, this.teams[a].igl ?? 0.5),
        def: iglDefense(rand, pd.def, this.seen[a], pa.atk.sites, this.mapId, this.teams[d].igl ?? 0.5) };
    }
    return { atk: this.calls[a].atk ?? this.next.atk, def: this.calls[d].def ?? this.next.def };
  }
  private scout(t: 0 | 1, rng: Rng) {
    const c = this.draw(rng);
    if (!c) return;
    const attack = this.nextAttacker() !== t;                  // they attack: guess the site, else the setup
    const right = rng.chance(0.85);
    if (attack) {
      const ss = sitesOf(this.mapId), real = c.atk.site ?? ss[0];
      const site = right ? real : rng.pick(ss.filter((x) => x !== real));
      this.intel = { round: this.n + 1, team: t, site, text: `Mereka kemungkinan besar ke ${site} (${cardLabel(c.atk.approach)}).` };
    } else {
      const label = c.def.setup === "stack" ? `stack di ${c.def.stackSite}` : cardLabel(c.def.setup);
      this.intel = { round: this.n + 1, team: t, text: right ? `Mereka kemungkinan besar main ${label}.` : "Mereka kemungkinan besar main Standar." };
    }
  }
  /** AI after a timeout: counter what the other team keeps doing on the side it plays next. */
  adapt(t: 0 | 1) {
    const me = this.teams[t].plan, opp = this.teams[1 - t].plan;
    if (!me || !opp) return;
    if (this.nextAttacker() === t) {
      const a = counterApproach(opp.def.setup, opp.def.rotate);
      if (a !== me.atk.approach) { me.atk.approach = a; if (me.atk.mix) me.atk.mix = { ...me.atk.mix, [a]: 2 }; this.planLog.push({ round: this.n + 1, team: t, text: `attack: ${a}` }); }
    } else {
      const d = counterSetup(opp.atk.approach);
      if (d !== me.def.setup) { me.def.setup = d; if (me.def.mix && d !== "stack") me.def.mix = { ...me.def.mix, [d]: 2 }; this.planLog.push({ round: this.n + 1, team: t, text: `defense: ${d}` }); }
    }
  }
  /** Tilt penalty (logit) for team t from its current losing run. */
  tilt(t: 0 | 1): number {
    const run = this.lossRun[t];
    if (run < 3) return 0;
    const comp = this.teams[t].attrs.reduce((s, a) => s + a.composure, 0) / 5;
    return -Math.min(0.08, 0.025 * (run - 2)) * (1.3 - comp / 20);
  }
  step(rng: Rng): RoundLog | null {
    if (this.done) return null;
    const n = this.n + 1;
    const reg = n <= 24;
    if ((reg && Math.max(...this.score) >= 13) || (!reg && Math.abs(this.score[0] - this.score[1]) >= 2) || n > 64) { this.done = true; return null; }
    for (const t of [0, 1] as const) if (this.autoTimeouts[t] && this.lossRun[t] >= 3 && rng.chance(0.6) && this.timeout(t)) { this.adapt(t); this.next = null; }
    const attacker = this.nextAttacker();
    const { teams, eco, score, box } = this;
    const pistol = n === 1 || n === 13;
    if (pistol) for (const e of eco) { e.kits = newKits(); e.streak = 0; }
    if (!reg) for (const e of eco) e.kits = newKits(ECO.OT);
    const r2 = n === 2 || n === 14;
    const lastOfHalf = n === 12 || n === 24;
    const calls = this.draw(rng);          // before the round counter moves on
    this.n = n;
    const buys = [0, 1].map((t) => teamBuy(eco[t].kits, { pistol, ot: !reg, must: reg && (lastOfHalf || score[1 - t] === 12), bonus: r2 && eco[t].streak === 0,
      streak: eco[t].streak, forceAfter: teams[t].buy?.forceAfter ?? teams[t].pp?.forceStreak ?? 2,
      forceNow: r2 && teams[t].buy?.afterPistolLoss === "force" && eco[t].streak > 0,
      order: this.calls[t].buy }));
    const kit = [...eco[0].kits, ...eco[1].kits].map(packKit);
    const def = (1 - attacker) as 0 | 1;
    // the two cards: the defenders stand where theirs puts them, the attackers go where theirs says
    const pa = teams[attacker].plan, pd = teams[def].plan;
    let ph: RoundFx = NO_FX, site: Site | undefined, read = false, place: Placement | undefined, lurkId: string | undefined;
    if (pa && pd && calls) {
      const A = teams[attacker], D = teams[def], { atk, def: dc } = calls;
      site = atk.site && sitesOf(this.mapId).includes(atk.site) ? atk.site : rng.pick(sitesOf(this.mapId));
      place = placeDefense(dc, pd.def.rotate, atk.approach, site, this.mapId);
      // a default without a fixed target reads the setup and often finds the thin site
      if (atk.approach === "default" && !this.calls[attacker].atk?.site && rng.chance(0.2 + 0.3 * (A.igl ?? 0.5))) {
        site = thinnestSite(place.post, this.mapId);
        place = placeDefense(dc, pd.def.rotate, atk.approach, site, this.mapId);
      }
      const drill = (t: SimTeam, k: CardKey) => 0.4 * (t.fam ?? 50) + 0.6 * (t.mastery?.[k] ?? 50);
      const fx = roundEdge({ ...atk, call: pa.atk.call }, { ...dc, rotate: pd.def.rotate }, drill(A, atk.approach), drill(D, dc.setup));
      read = dc.setup === "stack" && dc.stackSite === site;
      const ix = (t: SimTeam, id?: string) => (id ? t.ids.indexOf(id) : -1);
      let lurker = pa.atk.lurker ? ix(A, pa.atk.lurker) : -1;
      if (lurker < 0 && atk.approach === "lurk") lurker = A.attrs.map((x, i) => [x.clutch + x.positioning, i]).sort((x, y) => y[0] - x[0])[0][1];
      if (lurker >= 0) lurkId = A.ids[lurker];
      ph = { pre: K.CARDS * fx.pre, post: K.CARDS * fx.post, plant: clamp(1 + 1.2 * fx.pre, 0.5, 1.6), entry: ix(A, pa.atk.entry), lurker, carrier: ix(A, pa.atk.carrier), op: ix(D, pd.def.op), place, retake: dc.setup === "retake" };
    }
    if (pistol) {
      const ba = teams[attacker].buy, bd = teams[def].buy;
      ph = { ...ph, pre: ph.pre + K.TACTIC * ((ba?.pistol === "armor" ? 0.05 : 0.03) - (bd?.pistol === "armor" ? 0.05 : 0)),
        post: ph.post + K.TACTIC * ((ba?.pistol === "armor" ? 0.05 : 0) - (bd?.pistol === "utility" ? 0.08 : 0) - (bd?.pistol === "armor" ? 0.05 : 0)) };
    }
    ph = { ...ph, noSave: !reg || lastOfHalf || Math.max(...score) >= 12 };
    // ready ultimates: used on buy rounds, more often by a drilled team; at most two in one round
    const ults = [0, 1].map((t) => {
      const used = new Set<number>();
      if (pistol || buys[t] === "eco") return used;
      const drilled = 0.8 + (teams[t].fam ?? 50) / 250;
      for (let i = 0; i < 5 && used.size < 2; i++) if (this.ult[t][i] >= K.ULT_COST && rng.chance(K.ULT_USE * drilled)) { used.add(i); this.ult[t][i] = 0; }
      return used;
    });
    const mom = (t: 0 | 1) => this.tilt(t) + (this.boost[t] > 0 ? 0.06 : 0) + this.extra[t];
    const felt = (t: 0 | 1) => this.form[t].map((f, i) => f + moodShift(this.vitals[t][i], teams[t].attrs[i].composure));
    const r = playRound(rng, teams[attacker], teams[def], eco[attacker].kits, eco[def].kits, felt(attacker), felt(def),
      this.bias + K.TACTIC * this.teamBias[attacker] + mom(attacker) - mom(def), ph, ults[attacker], ults[def]);
    for (const t of [0, 1] as const) if (this.boost[t] > 0) this.boost[t]--;
    const winner = (r.winner === "a" ? attacker : def) as 0 | 1;
    const loser = (1 - winner) as 0 | 1;
    score[winner]++;
    this.lossRun[winner] = 0; this.lossRun[loser]++;
    eco[winner].streak = 0; eco[loser].streak = Math.min(eco[loser].streak + 1, 3);
    for (const t of [0, 1] as const) {
      const surv = t === attacker ? r.survA : r.survD;
      payRound(eco[t].kits, t === winner, eco[t].streak, surv, t === attacker ? !r.planted : r.how === "detonate", t === attacker && r.planted);
      // ultimate points: a kill, a death, and the orbs a team picks up in a round
      teams[t].ids.forEach((id, i) => { this.ult[t][i] = Math.min(K.ULT_COST, this.ult[t][i] + (r.kills[id] ?? 0) + (surv.includes(i) ? 0 : 1)); });
      if (rng.chance(K.ULT_ORB / 2)) { const i = rng.int(0, 4); this.ult[t][i] = Math.min(K.ULT_COST, this.ult[t][i] + 1); }
      if (rng.chance(K.ULT_ORB / 2)) { const i = rng.int(0, 4); this.ult[t][i] = Math.min(K.ULT_COST, this.ult[t][i] + 1); }
    }
    if (site && calls) this.seen[attacker].push({ site, approach: calls.atk.approach, setup: calls.def.setup, won: winner === attacker });
    for (const [id, k] of Object.entries(r.kills)) { box[id].k += k; }
    const sides = { a: teams[attacker], d: teams[def] };
    for (const sd of ["a", "d"] as const) {
      const surv = sd === "a" ? r.survA : r.survD;
      sides[sd].ids.forEach((id, i) => {
        const alive = surv.includes(i);
        if (!alive) box[id].d++;
        if (alive || (r.kills[id] ?? 0) > 0) box[id].kast++;
      });
    }
    let fbTeam: 0 | 1 | null = null;
    if (r.fb && r.fbPair) {
      fbTeam = (r.fb === "a" ? attacker : def) as 0 | 1;
      box[r.fbPair[0]].fk++;
      box[r.fbPair[1]].fd++;
    }
    const clutches = r.clutches.map((c) => ({ team: (c.side === "a" ? attacker : def) as 0 | 1, vs: c.vs, won: c.won }));
    for (const c of clutches) if (c.won) {
      const t = teams[c.team];
      const surv = c.team === attacker ? r.survA : r.survD;
      const id = t.ids[surv[0]];
      if (id) box[id].clutchWon++;
    }
    const pressure = pressureAt(score);
    for (const t of [0, 1] as const) {
      const surv = t === attacker ? r.survA : r.survD, cl = clutches.find((c) => c.team === t);
      // the clutcher: the last one standing, or the last to fall
      const last = surv.length ? surv[0] : teams[t].ids.indexOf([...r.feed].reverse().find(([, v]) => teams[t].ids.includes(v))?.[1] ?? "");
      this.vitals[t] = this.vitals[t].map((v, i) => { const id = teams[t].ids[i]; return feel(rng, v, {
        kills: r.kills[id] ?? 0, died: !surv.includes(i), firstDeath: r.fbPair?.[1] === id, won: winner === t, clutch: cl && i === last ? (cl.won ? "menang" : "kalah") : undefined,
        lossRun: this.lossRun[t], pressure, composure: teams[t].attrs[i].composure }); });
    }
    const vit = (k: keyof Vital) => this.vitals.map((vs) => vs.map((v) => Math.round(v[k]))) as [number[], number[]];
    const log: RoundLog = { no: n, attacker, buys: [buys[0], buys[1]], winner, how: r.how, planted: r.planted, firstBlood: fbTeam, clutches, kills: r.kills, feed: r.feed, plantAfter: r.plantAfter, kit,
      ...(r.saved ? { saved: (r.saved === "a" ? attacker : def) as 0 | 1 } : {}),
      ...(ults[0].size + ults[1].size ? { ults: [0, 1].flatMap((t) => [...ults[t]].map((i) => teams[t].ids[i])) } : {}),
      hr: vit("hr"), conf: vit("conf"), stress: vit("stress"),
      ...(site && calls && place ? { site, plan: [calls.atk.approach, calls.def.setup] as [string, string], read, posts: place.post, arr: place.arr,
        ...(calls.def.setup === "stack" ? { stack: calls.def.stackSite } : {}), ...(lurkId ? { lurk: lurkId } : {}) } : {}) };
    this.rounds.push(log);
    if ((n <= 24 && Math.max(...score) >= 13) || (n > 24 && Math.abs(score[0] - score[1]) >= 2) || n >= 64) this.done = true;
    return log;
  }
  result(): MapPlay {
    return { map: this.mapId, score: [...this.score] as [number, number], overtime: this.rounds.length > 24, rounds: this.rounds, box: this.box, agents: {} };
  }
}

/** teamBias[t]: style edge (duel logit) for team t while it attacks; see style.ts. */
export function simulateMap(rng: Rng, A: SimTeam, B: SimTeam, mapId: string, bias = 0, teamBias: [number, number] = [0, 0]): MapPlay {
  const sim = new MapSim(rng, A, B, mapId, bias, teamBias);
  while (sim.step(rng)) { /* play on */ }
  return sim.result();
}

// ---------- veto ----------

export function mapStrength(g: GameState, team: Team, mapId: string): number {
  const ps = team.starters.map((id) => g.players[id]).filter(Boolean);
  const prof = ps.reduce((s, p) => s + (p.maps[mapId] ?? 8), 0) / Math.max(1, ps.length);
  return prof + ((team.tactics.familiarity[mapId] ?? 50) - 50) / 10;
}

/** Bo3 veto: A ban, B ban, A pick, B pick, A ban, B ban, decider. Bo5: 2 bans then picks. */
export const VETO_ORDER: Record<number, ("ban" | "pick")[]> = {
  3: ["ban", "ban", "pick", "pick", "ban", "ban"],
  5: ["ban", "ban", "pick", "pick", "pick", "pick"],
  1: ["ban", "ban", "ban", "ban", "ban", "ban"],
};

export function aiVetoChoice(g: GameState, me: Team, opp: Team, remaining: string[], action: "ban" | "pick"): string {
  const score = (m: string) => mapStrength(g, me, m) - mapStrength(g, opp, m);
  const sorted = [...remaining].sort((a, b) => score(b) - score(a));
  return action === "pick" ? sorted[0] : sorted[sorted.length - 1];
}

export function autoVeto(g: GameState, a: Team, b: Team, bestOf: number): VetoStep[] {
  let remaining = [...MAP_POOL];
  const steps: VetoStep[] = [];
  VETO_ORDER[bestOf].forEach((action, i) => {
    const t = (i % 2) as 0 | 1;
    const m = aiVetoChoice(g, t === 0 ? a : b, t === 0 ? b : a, remaining, action);
    steps.push({ team: t, action, map: m });
    remaining = remaining.filter((x) => x !== m);
  });
  steps.push({ team: null, action: "decider", map: remaining[0] });
  return steps;
}

export const vetoMaps = (steps: VetoStep[]) => steps.filter((s) => s.action !== "ban").map((s) => s.map);

// ---------- series ----------

export function lineupFor(g: GameState, team: Team): string[] {
  const avail = (id: string) => {
    const p = g.players[id];
    return p && !(p.injuryUntil && p.injuryUntil > g.date) && !(p.visaUntil && p.visaUntil > g.date);
  };
  // league rules (rules.ts): 18+ and at most two imports; a rule is only broken when the roster
  // leaves no legal five (then the club fields whoever it has, as before)
  const adult = (id: string) => ageOn(g.players[id].birth, g.date) >= RULES.minAge;
  const imp = (id: string) => isImport(g, g.players[id], team);
  const maxImports = 5 - RULES.minLocals;
  const out: string[] = [];
  const add = (id: string, strict: boolean) => {
    if (out.length >= 5 || out.includes(id) || !g.players[id]) return;
    if (strict && (!avail(id) || !adult(id) || (imp(id) && out.filter(imp).length >= maxImports))) return;
    out.push(id);
  };
  for (const id of team.starters) add(id, true);
  for (const id of team.playerIds) add(id, true);
  for (const id of team.playerIds) if (avail(id)) add(id, false);
  for (const id of team.playerIds) add(id, false);
  return out.slice(0, 5);
}

export function simulateSeriesLocal(g: GameState, rng: Rng, home: Team, away: Team, bestOf: number, veto: VetoStep[], lineups: [string[], string[]], big = false): SeriesResult {
  const maps = vetoMaps(veto);
  const need = Math.floor(bestOf / 2) + 1;
  const score: [number, number] = [0, 0];
  const played: MapPlay[] = [];
  for (const m of maps) {
    if (Math.max(...score) >= need) break;
    const A = simTeam(g, home, lineups[0], m, big), B = simTeam(g, away, lineups[1], m, big);
    const mp = simulateMap(rng, A, B, m, 0, styleBias(g, home, away, m));
    mp.agents = { ...pickAgents(home, m, lineups[0]), ...pickAgents(away, m, lineups[1]) };
    played.push(mp);
    score[mp.score[0] > mp.score[1] ? 0 : 1]++;
  }
  return { engine: "ts-quick", teams: [home.id, away.id], lineups, maps: played, score, winner: score[0] > score[1] ? 0 : 1, veto };
}

export function pickAgents(team: Team, mapId: string, lineup: string[]): Record<string, string> {
  const comp = team.tactics.comps[mapId] ?? {};
  const out: Record<string, string> = {};
  for (const id of lineup) out[id] = comp[id] ?? "?";
  return out;
}
