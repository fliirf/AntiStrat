// Stage 2: per-player inverse calibration. npx vite-node scripts/calibrate/players.ts
//
// 1. Response model: a few thousand probe players (real players with randomised duel skill, aggression,
//    clutch and utility) each play ~140 maps in the neutral lobby. Least squares then gives the engine's
//    response: log K/D and opening-duel rate from duel skill and aggression, clutch win rate from the
//    clutch attribute, assists from utility/teamwork (each with the player's other attributes as inputs).
// 2. Inversion: for every database player with stats, solve that model for the four attributes that make
//    the engine reproduce the player's real numbers (targets.ts). Only these move:
//    - duel skill: the six duel attributes shift together, so the player's shape (an aimer with weak
//      movement stays one) is kept;
//    - agresi (first-duel share), clutch (1vX win rate), utility + teamwork (assists).
//    Players without public stats keep their place in their tier: their duel skill goes through the
//    tier's old -> new linear map.
// 3. CA follows the new attributes (game formula), PA keeps the player's old headroom above CA.
// Output: src/game/data/calibration.json (realworld.ts applies it to new saves).
import { leagueOffsets, teamLeagueDelta } from "./leagues";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { computeCA } from "../../src/game/player";
import { K } from "../../src/game/sim";
import { BOX } from "../../src/game/boxscore";
import { Rng } from "../../src/game/rng";
import { ATTR_KEYS, type AttrKey, type Player } from "../../src/game/types";
import { DUEL_KEYS, DUEL_W, duelOf, playLobby, rates, type Probe } from "./lobby";
import { clamp, dot, lstsq, mean, r2 } from "./fit";
import { probeOf, setup } from "./world";

const OUT = fileURLToPath(new URL("../../src/game/data/calibration.json", import.meta.url));
const SAMPLES = Number(process.env.CAL_SAMPLES ?? 2500);
const MAPS = Number(process.env.CAL_MAPS ?? 140);

const S = setup(true);
const Dref = duelOf(S.avg);
const CLS = ["duelist", "initiator", "controller", "sentinel"];
const lg = (p: number) => Math.log(clamp(p, 1e-3, 1 - 1e-3) / (1 - clamp(p, 1e-3, 1 - 1e-3)));

/** Set duel skill to D by shifting the six duel attributes together (clamped to 1-20, rest redistributed). */
export function setDuel(a: Record<AttrKey, number>, D: number) {
  for (let it = 0; it < 6; it++) {
    const gap = D - duelOf(a);
    if (Math.abs(gap) < 1e-4) break;
    const free = DUEL_KEYS.filter((k) => (gap > 0 ? a[k] < 20 : a[k] > 1));
    const w = free.reduce((s, k) => s + DUEL_W[k], 0);
    if (!w) break;
    for (const k of free) a[k] = clamp(a[k] + gap / w, 1, 20);
  }
}
const uOf = (a: Record<AttrKey, number>) => (a.utility + a.teamwork) / 2 - 10;

// ---------------------------------------------------------------- features
interface F { d: number; g: number; c: number; comp: number; tr: number; kons: number; u: number; cls: string }
const feat = (p: Probe): F => ({ d: duelOf(p.attrs) - Dref, g: p.attrs.agresi - 10, c: (p.attrs.clutch + p.attrs.composure) / 2 - 10,
  comp: p.attrs.composure - 10, tr: p.attrs.trading - 10, kons: p.konsistensi - 10, u: uOf(p.attrs), cls: p.cls });
const oneHot = (cls: string) => CLS.slice(1).map((c) => (c === cls ? 1 : 0));
const X = {
  kd: (f: F) => [1, f.d, f.d * f.d, f.g, f.g * f.g, f.d * f.g, f.c, f.tr, f.kons, f.comp],
  open: (f: F) => [1, f.g, f.g * f.g, f.g ** 3, f.d, f.d * f.g, f.tr],
  cl: (f: F) => [1, f.c, f.d, f.g, f.c * f.d],
  apr: (f: F) => [1, f.u, f.u * f.u, f.d, f.g, ...oneHot(f.cls), ...oneHot(f.cls).map((x) => x * f.u)],
  kast: (f: F) => [1, f.d, f.d * f.d, f.g, f.g * f.g, f.u, f.tr, f.c, ...oneHot(f.cls)],
  acs: (f: F) => [1, f.d, f.d * f.d, f.g, f.g * f.g, f.u, f.tr, ...oneHot(f.cls)],
};
type M = keyof typeof X;

// ---------------------------------------------------------------- 1. response model
const rng = new Rng(2027);
const rows: { f: F; y: Record<M, number>; w: Record<M, number> }[] = [];
const t0 = Date.now();
for (let i = 0; i < SAMPLES; i++) {
  const base = S.g.players[S.fitted[rng.int(0, S.fitted.length - 1)].id];
  const pr = probeOf(base);
  pr.id = "probe";
  setDuel(pr.attrs, Dref + rng.range(-6.5, 5.5));
  pr.attrs.agresi = rng.range(1, 20);
  pr.attrs.clutch = rng.range(2, 20);
  const du = rng.range(-5, 5);
  pr.attrs.utility = clamp(pr.attrs.utility + du, 1, 20); pr.attrs.teamwork = clamp(pr.attrs.teamwork + du, 1, 20);
  const r = rates(playLobby(pr, S.refs, MAPS, 5000 + i));
  rows.push({ f: feat(pr), y: { kd: Math.log(r.kd), open: r.open, cl: lg(r.cl), apr: r.apr, kast: r.kast, acs: r.acs },
    w: { kd: 1, open: 1, cl: r.clP / (r.clP + 50), apr: 1, kast: 1, acs: 1 } });
  if (i % 500 === 499) console.log(`probes ${i + 1}/${SAMPLES} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
const W = {} as Record<M, number[]>;
const fitInfo: Record<string, number> = {};
for (const m of Object.keys(X) as M[]) {
  // weighted least squares via row scaling
  const Xs = rows.map((r) => X[m](r.f).map((v) => v * Math.sqrt(r.w[m])));
  const ys = rows.map((r) => r.y[m] * Math.sqrt(r.w[m]));
  W[m] = lstsq(Xs, ys);
  fitInfo[m] = +r2(W[m], rows.map((r) => X[m](r.f)), rows.map((r) => r.y[m])).toFixed(3);
}
console.log("response model R^2 (probe noise included)", fitInfo);

// ---------------------------------------------------------------- 2. inversion
const pred = (m: M, f: F) => dot(W[m], X[m](f));
function solve(p: Player, t: { kd: number; open: number; cl: number; apr: number }) {
  const f = feat(probeOf(p));
  // duel skill + aggression: Newton on (log K/D, opening rate)
  for (let it = 0; it < 30; it++) {
    const e1 = pred("kd", f) - Math.log(t.kd), e2 = pred("open", f) - t.open;
    const h = 1e-3;
    const a11 = (pred("kd", { ...f, d: f.d + h }) - pred("kd", f)) / h, a12 = (pred("kd", { ...f, g: f.g + h }) - pred("kd", f)) / h;
    const a21 = (pred("open", { ...f, d: f.d + h }) - pred("open", f)) / h, a22 = (pred("open", { ...f, g: f.g + h }) - pred("open", f)) / h;
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-9) break;
    f.d = clamp(f.d - (a22 * e1 - a12 * e2) / det, 1 - Dref, 20 - Dref);
    f.g = clamp(f.g - (a11 * e2 - a21 * e1) / det, -9, 10);
    if (Math.abs(e1) < 1e-5 && Math.abs(e2) < 1e-5) break;
  }
  // clutch (linear in c given d, g)
  const dc = (pred("cl", { ...f, c: f.c + 1 }) - pred("cl", f));
  if (dc > 1e-6) f.c = clamp(f.c + (lg(t.cl) - pred("cl", f)) / dc, -9, 10);
  // assists: Newton on u
  for (let it = 0; it < 20; it++) {
    const e = pred("apr", f) - t.apr, d1 = (pred("apr", { ...f, u: f.u + 1e-3 }) - pred("apr", f)) / 1e-3;
    if (Math.abs(d1) < 1e-6) break;
    f.u = clamp(f.u - e / d1, -9, 10);
    if (Math.abs(e) < 1e-6) break;
  }
  return f;
}

const out: Record<string, [number[], number, number]> = {};
const oldD = new Map<string, number>(), newD = new Map<string, number>();
const caOld: number[] = [], caNew: number[] = [];
const tierOf = new Map<string, 1 | 2>();
function finish(p: Player, attrs: Record<AttrKey, number>) {
  for (const k of ATTR_KEYS) attrs[k] = Math.round(clamp(attrs[k], 1, 20) * 10) / 10;
  const before = computeCA(p);
  const ca = computeCA({ ...p, attrs });
  const pa = Math.min(200, Math.max(ca, ca + Math.max(0, p.pa - before)));
  out[p.id] = [ATTR_KEYS.map((k) => attrs[k]), ca, pa];
  caOld.push(before); caNew.push(ca);
}
for (const t of S.fitted) {
  const p = S.g.players[t.id];
  const f = solve(p, t);
  const a = { ...p.attrs };
  oldD.set(p.id, duelOf(a));
  setDuel(a, Dref + f.d);
  newD.set(p.id, duelOf(a));
  tierOf.set(p.id, t.tier);
  a.agresi = clamp(10 + f.g, 1, 20);
  a.clutch = clamp(2 * (f.c + 10) - a.composure, 1, 20);
  const du = f.u - uOf(a);
  a.utility = clamp(a.utility + du, 1, 20); a.teamwork = clamp(a.teamwork + du, 1, 20);
  finish(p, a);
}
// players without public stats: tier's old -> new duel map
const db = (await import("../../src/game/data/realdb.json")).default as unknown as { players: { id: string; tm: string; s: unknown }[]; teams: { id: string; t: number }[] };
const teamTier = new Map(db.teams.map((t) => [t.id, t.t]));
const maps: Record<number, number[]> = {};
for (const tier of [1, 2] as const) {
  const ids = [...newD.keys()].filter((id) => tierOf.get(id) === tier);
  maps[tier] = lstsq(ids.map((id) => [1, oldD.get(id)!]), ids.map((id) => newD.get(id)!));
}
// ...plus their Challengers league's strength (leagues.ts), in duel points per rating point of the fitted tier-2 players
const fit2 = S.fitted.filter((t) => t.tier === 2);
const perRating = lstsq(fit2.map((t) => [1, t.rating]), fit2.map((t) => newD.get(t.id)!))[1];
const offs = leagueOffsets();
let unmeasured = 0;
for (const d of db.players) {
  const p = S.g.players[d.id];
  if (!p || out[d.id]) continue;
  const tier = teamTier.get(d.tm) === 1 ? 1 : 2;
  const a = { ...p.attrs };
  setDuel(a, dot(maps[tier], [1, duelOf(a)]) + (tier === 2 ? perRating * teamLeagueDelta(d.tm, offs) : 0));
  finish(p, a);
  unmeasured++;
}

// CA anchors (design scale -> calibrated scale) per tier, for generators, economy and thresholds (player.ts)
const anchor = (tier: 1 | 2) => {
  const ids = S.fitted.filter((t) => t.tier === tier).map((t) => t.id);
  return [+mean(ids.map((id) => computeCA(S.g.players[id]))).toFixed(1), +mean(ids.map((id) => out[id][1])).toFixed(1)];
};
const meta = {
  dibuat: new Date().toISOString().slice(0, 10),
  metode: "Inverse calibration in a neutral lobby (4 league-average teammates vs 5 league-average opponents) against VCT-league-scale stats; see scripts/calibrate/README.md",
  engine: { SKILL: K.SKILL, SKILL_MULT: K.SKILL_MULT, AGG: K.AGG, CLUTCH_BASE: K.CLUTCH_BASE, ASSIST_P: BOX.ASSIST_P },
  referensi_duel: +Dref.toFixed(2), probe: SAMPLES, maps_per_probe: MAPS, r2: fitInfo,
  pemain_terukur: S.fitted.length, duel_per_rating_t2: +perRating.toFixed(2), pemain_tanpa_statistik: unmeasured,
  peta_tanpa_statistik: { tier1: maps[1].map((x) => +x.toFixed(3)), tier2: maps[2].map((x) => +x.toFixed(3)) },
  ca_rata: { sebelum: +mean(caOld).toFixed(1), sesudah: +mean(caNew).toFixed(1) },
  skala_ca: { tier2: anchor(2), tier1: anchor(1) },
  model: Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.map((x) => +x.toFixed(5))])),
};
writeFileSync(OUT, JSON.stringify({ meta, attrs: ATTR_KEYS, players: out }));
console.log(JSON.stringify(meta, null, 1).slice(0, 1500));
const t1 = S.fitted.filter((t) => t.tier === 1), t2 = S.fitted.filter((t) => t.tier === 2);
for (const [n, g] of [["tier1", t1], ["tier2", t2]] as const) {
  console.log(n, "duel old", mean(g.map((t) => oldD.get(t.id)!)).toFixed(2), "new", mean(g.map((t) => newD.get(t.id)!)).toFixed(2),
    "CA old", mean(g.map((t) => computeCA(S.g.players[t.id]))).toFixed(1), "new", mean(g.map((t) => out[t.id][1])).toFixed(1));
}
if (process.env.CAL_DEBUG) for (const [n, g] of [["tier1", t1], ["tier2", t2]] as const) {
  const a = (id: string) => out[id][0];
  const ix = (k: AttrKey) => ATTR_KEYS.indexOf(k);
  console.log(n, "target lnkd", mean(g.map((t) => Math.log(t.kd))).toFixed(3), "open", mean(g.map((t) => t.open)).toFixed(3),
    "agresi old", mean(g.map((t) => S.g.players[t.id].attrs.agresi)).toFixed(1), "new", mean(g.map((t) => a(t.id)[ix("agresi")])).toFixed(1),
    "pred lnkd at new", mean(g.map((t) => { const p = S.g.players[t.id]; const pr = probeOf(p); pr.attrs = Object.fromEntries(ATTR_KEYS.map((k, i) => [k, a(t.id)[i]])) as Record<AttrKey, number>; return pred("kd", feat(pr)); })).toFixed(3));
}
