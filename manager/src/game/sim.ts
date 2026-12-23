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
import { ageOn } from "./dates";
import { RULES } from "./rules";
import type { BoxLine, GameState, MapPlay, Player, RoundLog, SeriesResult, Team, VetoStep } from "./types";

export const ENGINE_ATTRS = ["aim", "reaksi", "headshot", "spray", "movement", "positioning", "trading", "teamwork", "clutch", "composure", "konsistensi"] as const;
export type EngineAttrs = Record<(typeof ENGINE_ATTRS)[number] | "agresi", number>;

export interface SimTeam {
  id: string; name: string; ids: string[]; names: string[]; attrs: EngineAttrs[]; pp?: ReturnType<typeof playParams>; fx?: { low: number; open: number; retake: number }[];
  plan?: MapPlan; buy?: BuyRules; fam?: number;
  /** Team game IQ: lineup mean of brainOf (game sense, utility, map awareness, timing, comms). */
  brain?: number;
  /** Drill level per card (0-100) and how well the IGL reads the other side (0-1). */
  mastery?: Record<CardKey, number>; igl?: number;
}
/** Per-round plan effects passed to the duel loop: phase edges and role indexes. */
interface RoundFx { pre: number; post: number; plant: number; entry: number; lurker: number; carrier: number; op: number; place?: Placement; retake?: boolean }
const NO_FX: RoundFx = { pre: 0, post: 0, plant: 1, entry: -1, lurker: -1, carrier: -1, op: -1 };

// Coefficients (TS fallback, tuned with sim.test.ts toward the GDD calibration targets)
// SKILL and AGG are fitted to real pro stat spreads by scripts/calibrate.ts (see scripts/calibrate/README.md).
export const K = {
  SKILL: 0.025, SKILL_MULT: 1.8, AGG: 0.12, AGG_DEF: 0.8, ENTRY: 2.5, CLUTCH_BASE: 0.4, HOLD_PRE: 0.62, HOLD_POST: 0.3, NUMBERS: 0.2, TRADE: 0.6, CLUTCH: 0.04, FORM: 0.1, TACTIC: 0.7, BRAIN: 0.025,
  LOCAL: 0.2, CARDS: 0.8,
  PLANT_ADV: 0.35, PLANT_DIS: 0.1, DEFUSE: 0.79, EDGE_3V1: 1.1, BONUS_ARMOR: 0.5,
};
const EDGE = (a: number, d: number) => {
  if (a === d) return 0;
  const hi = Math.max(a, d), lo = Math.min(a, d);
  const e = hi === 3 && lo === 1 ? K.EDGE_3V1 : hi === 3 ? 0.6 : 0.7;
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
    plan, buy: buyOf(team), fam: team.tactics.familiarity[mapId] ?? 50, brain: lineup.reduce((s, id) => s + brainOf(g.players[id]), 0) / lineup.length,
    mastery: masteryTable(team), igl: clamp((igl - 6) / 12, 0.1, 1) };
}

// ---------- TS quick engine ----------

const aggW = (agresi: number) => Math.exp(K.AGG * (agresi - 10));

const duelSkill = (a: EngineAttrs) => 0.35 * a.aim + 0.2 * a.reaksi + 0.15 * a.headshot + 0.1 * a.spray + 0.1 * a.movement + 0.1 * a.positioning;

interface Eco { credits: number; streak: number; wonLast: boolean }

function buy(e: Eco, pistol: boolean, ot: boolean, must: boolean, forceStreak = 2, r2force = false): [string, number] {
  if (ot) return ["full", 3];
  if (pistol) { e.credits -= 500; return ["pistol", 1]; }
  if (e.credits >= 3900) { e.credits -= 3900; return ["full", 3]; }
  if (e.wonLast) { e.credits -= Math.min(e.credits, 1500); return ["bonus", 2]; }
  if (r2force && e.credits >= 1800) { e.credits -= 1800; return ["force", 2]; }
  if (e.credits >= 2300 && (e.streak >= forceStreak || must)) { e.credits -= 2300; return ["force", 2]; }
  e.credits -= Math.min(e.credits, 300);
  return ["eco", 1];
}

/** A buy the manager ordered; undefined when it does not apply (nothing ordered, or not enough money to force). */
function calledBuy(e: Eco, call?: "force" | "save"): [string, number] | undefined {
  if (call === "save") { e.credits -= Math.min(e.credits, 300); return ["eco", 1]; }
  if (call === "force" && e.credits >= 1500 && e.credits < 3900) { e.credits -= Math.min(e.credits, 2300); return ["force", 2]; }
  return undefined;
}

function playRound(rng: Rng, att: SimTeam, def: SimTeam, tierA: number, tierD: number, formA: number[], formD: number[], bias: number, ph: RoundFx = NO_FX) {
  let carrierDown = false;
  const alive = { a: [0, 1, 2, 3, 4], d: [0, 1, 2, 3, 4] };
  const kills: Record<string, number> = {};
  let planted = false, fb: "a" | "d" | null = null, lastDeath: "a" | "d" | null = null;
  let fbPair: [string, string] | null = null;
  const feed: [string, string][] = [];
  let plantAfter: number | null = null;
  // the smarter side wins a share of every fight through better utility, info and calls
  const brain = K.BRAIN * ((att.brain ?? 0) - (def.brain ?? 0));
  const lone: Partial<Record<"a" | "d", number>> = {};
  const S = (side: "a" | "d", i: number) => {
    const t = side === "a" ? att : def, f = t.fx?.[i];
    let s = duelSkill(t.attrs[i]) + (side === "a" ? formA : formD)[i];
    if (f) {
      if ((side === "a" ? tierA : tierD) === 1) s += f.low;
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
  if (ph.retake && rng.chance(0.62)) { planted = true; plantAfter = 0; }
  while (alive.a.length && alive.d.length) {
    let present = alive.d.filter(here);
    if (!present.length) {                       // nobody home: free plant, then the retake
      planted = true; plantAfter = feed.length;
      present = alive.d;
    }
    // the entry takes the first duel more often; an Operator holds the first angle on a full buy
    // Aggressive players take more duels on both sides, most of all the opening one (vlr first-duel share
    // runs from ~12% for passive controllers to ~33% for entry duelists; scripts/calibrate.ts fits AGG).
    const ai = rng.weighted(alive.a.map((i) => [i, aggW(att.attrs[i].agresi) * (!fb && i === ph.entry ? K.ENTRY : 1) * (!planted && i === ph.lurker ? 0.3 : 1)] as [number, number]));
    const di: number = !fb && tierD === 3 && present.includes(ph.op) && rng.chance(0.4) ? ph.op : rng.weighted(present.map((i) => [i, aggW(def.attrs[i].agresi) ** K.AGG_DEF] as [number, number]));
    let z: number = K.SKILL * K.SKILL_MULT * (S("a", ai) - S("d", di)) + bias + brain + EDGE(tierA, tierD) + K.NUMBERS * (alive.a.length - alive.d.length);
    z += planted ? K.HOLD_POST + ph.post : -K.HOLD_PRE + ph.pre;
    if (place && !planted) z += K.LOCAL * (alive.d.length - present.length - Math.min(REF[feed.length] ?? 0, alive.d.length));
    if (!fb && di === ph.op && tierD === 3) z -= 0.08;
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
  if (!alive.d.length) { winner = "a"; how = planted ? "detonate" : "elim"; }
  else if (planted) {
    if (rng.next() < K.DEFUSE) { winner = "d"; how = "defuse"; } else { winner = "a"; how = "detonate"; }
  } else { winner = "d"; how = "elim"; }
  const clutches = (Object.entries(lone) as ["a" | "d", number][]).filter(([, vs]) => vs >= 1).map(([s, vs]) => ({ side: s, vs, won: s === winner }));
  return { winner, how, planted, fb, fbPair, kills, survA: alive.a, survD: alive.d, clutches, feed, plantAfter };
}

/** Round-by-round map simulation. `simulateMap` runs it to the end; the interactive match screen
 * steps it and changes plans or calls timeouts between rounds.
 * Momentum: a team that has lost 3+ rounds in a row tilts (less with high composure) until it wins
 * a round or calls a timeout. A timeout also gives a short boost. */
export class MapSim {
  readonly teams: [SimTeam, SimTeam];
  readonly mapId: string;
  private form: number[][];
  private eco: Eco[] = [{ credits: 800, streak: 0, wonLast: false }, { credits: 800, streak: 0, wonLast: false }];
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
  /** Team credits per player, for the buy cards. */
  money(t: 0 | 1): { credits: number; wonLast: boolean; pistol: boolean } {
    const n = this.n + 1, pistol = n === 1 || n === 13;
    return { credits: pistol ? 800 : n > 24 ? 5000 : this.eco[t].credits, wonLast: this.eco[t].wonLast, pistol };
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
    if (pistol) for (const e of eco) { e.credits = 800; e.streak = 0; e.wonLast = false; }
    const r2 = n === 2 || n === 14;
    const calls = this.draw(rng);          // before the round counter moves on
    this.n = n;
    const buys = [0, 1].map((t) => calledBuy(eco[t], pistol || !reg ? undefined : this.calls[t].buy) ?? buy(eco[t], pistol, !reg, reg && (n === 12 || n === 24 || score[1 - t] === 12), teams[t].buy?.forceAfter ?? teams[t].pp?.forceStreak,
      r2 && teams[t].buy?.afterPistolLoss === "force" && !eco[t].wonLast));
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
    const armor = (buys[attacker][0] === "bonus" && buys[def][0] === "eco" ? K.BONUS_ARMOR : 0) - (buys[def][0] === "bonus" && buys[attacker][0] === "eco" ? K.BONUS_ARMOR : 0);
    const mom = (t: 0 | 1) => this.tilt(t) + (this.boost[t] > 0 ? 0.06 : 0) + this.extra[t];
    const felt = (t: 0 | 1) => this.form[t].map((f, i) => f + moodShift(this.vitals[t][i], teams[t].attrs[i].composure));
    const r = playRound(rng, teams[attacker], teams[def], buys[attacker][1], buys[def][1], felt(attacker), felt(def),
      this.bias + armor + K.TACTIC * this.teamBias[attacker] + mom(attacker) - mom(def), ph);
    for (const t of [0, 1] as const) if (this.boost[t] > 0) this.boost[t]--;
    const winner = (r.winner === "a" ? attacker : def) as 0 | 1;
    const loser = (1 - winner) as 0 | 1;
    score[winner]++;
    this.lossRun[winner] = 0; this.lossRun[loser]++;
    eco[winner].streak = 0; eco[winner].wonLast = true; eco[winner].credits = Math.min(9000, eco[winner].credits + 3000);
    eco[loser].wonLast = false; eco[loser].streak = Math.min(eco[loser].streak + 1, 3);
    eco[loser].credits = Math.min(9000, eco[loser].credits + [1900, 1900, 2400, 2900][eco[loser].streak]);
    if (r.planted) eco[attacker].credits += 300;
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
    const log: RoundLog = { no: n, attacker, buys: [buys[0][0], buys[1][0]], winner, how: r.how, planted: r.planted, firstBlood: fbTeam, clutches, kills: r.kills, feed: r.feed, plantAfter: r.plantAfter,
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
