// Player maths: CA from weighted attributes, market value, wage demand, personality labels,
// and the scouting "range" view of attributes (GDD "Model pemain", "Informasi tidak sempurna").
import { ageOn } from "./dates";
import { clamp } from "./rng";
import type { AgentClass, AttrKey, GameState, Player, TeamRole } from "./types";
import { ATTR_KEYS } from "./types";
import CAL from "./data/calibration.json";

// ---------- CA scale after the stat calibration (scripts/calibrate) ----------
// The attribute calibration fits every real player to their pro numbers. It keeps the tier-1 scale but
// moves Challengers players up (their real numbers on the VCT scale are much closer to VCT pros than the
// old rating bands assumed). Generators, the economy and a few thresholds were tuned on the old "design"
// scale, so they convert through these two anchors (mean CA per tier, before -> after).
const SKALA = (CAL as { meta?: { skala_ca?: { tier1: number[]; tier2: number[] } } }).meta?.skala_ca;
const [T2O, T2N] = SKALA?.tier2 ?? [108, 108];
const [T1O, T1N] = SKALA?.tier1 ?? [151, 151];
const LOW_SLOPE = T1O > T2O ? (T1N - T2N) / (T1O - T2O) : 1;
/** Calibrated CA for a CA given on the design scale (regens, academy intake, prospect pools). */
export const caFromDesign = (x: number) => Math.round(x >= T1O ? T1N + (x - T1O) : T1N - LOW_SLOPE * (T1O - x));
/** Design-scale CA of a calibrated CA (wages, market value, reputation and career thresholds). */
export const designCA = (ca: number) => (ca >= T1N ? T1O + (ca - T1N) : T1O - (T1N - ca) / LOW_SLOPE);

const BASE: Partial<Record<AttrKey, number>> = {
  aim: 1.2, reaksi: 1.0, spray: 0.8, headshot: 0.9, movement: 0.8, operator: 0.4,
  gameSense: 1.0, positioning: 0.9, utility: 0.8, trading: 0.8, timing: 0.7, mapAwareness: 0.7,
  composure: 0.8, clutch: 0.6, agresi: 0.4, teamwork: 0.7, komunikasi: 0.6, leadership: 0.3,
  stamina: 0.3, pergelangan: 0.2,
};

const CLASS_BOOST: Record<AgentClass, Partial<Record<AttrKey, number>>> = {
  duelist: { aim: 0.8, reaksi: 0.7, movement: 0.6, agresi: 0.6, headshot: 0.3 },
  controller: { utility: 0.8, timing: 0.7, komunikasi: 0.6, gameSense: 0.3 },
  sentinel: { positioning: 0.8, composure: 0.6, mapAwareness: 0.5, clutch: 0.3 },
  initiator: { utility: 0.7, gameSense: 0.7, trading: 0.6, teamwork: 0.3 },
};

export function roleWeights(cls: AgentClass, igl: boolean): Record<AttrKey, number> {
  const w = {} as Record<AttrKey, number>;
  for (const k of ATTR_KEYS) w[k] = (BASE[k] ?? 0.3) + (CLASS_BOOST[cls][k] ?? 0);
  if (igl) { w.leadership += 1.0; w.gameSense += 0.6; w.komunikasi += 0.4; }
  return w;
}

export function computeCA(p: Pick<Player, "attrs" | "cls" | "primaryRole">): number {
  const w = roleWeights(p.cls, p.primaryRole === "igl");
  let s = 0, sw = 0;
  for (const k of ATTR_KEYS) { s += w[k] * p.attrs[k]; sw += w[k]; }
  return Math.round(10 * (s / sw));
}

export const age = (p: Player, date: string) => ageOn(p.birth, date);

/** Stars out of 5 in half steps, like a scout's star rating of CA/PA. */
export const stars = (ca: number) => clamp(Math.round(((ca - 70) / 120) * 10) / 2, 0.5, 5);

export function wageDemand(p: Player, date: string, teamRep = 5000, market = 1): number {
  const ca = designCA(computeCA(p));
  const a = age(p, date);
  const youth = a <= 20 ? 1 + (designCA(p.pa) - ca) / 400 : 1;
  const repDiscount = 1.1 - teamRep / 20000;          // big orgs pay a little less for prestige
  const raw = 50000 * Math.exp((ca - 125) / 28) * youth * repDiscount * (0.9 + p.reputation / 250);
  // a tier-2 club pays its local market rate (subregions.ts wageMarket); a VCT team pays league rates
  if (market < 1) return Math.round(Math.max(Math.round(12000 * market), raw * market) / 1000) * 1000;
  return Math.round(Math.max(p.tier === "tier1" ? 50000 : 12000, raw) / 1000) * 1000;
}

export function marketValue(p: Player, date: string): number {
  const ca = designCA(computeCA(p));
  const a = age(p, date);
  const ageF = a <= 20 ? 1.4 : a <= 23 ? 1.2 : a <= 25 ? 1.0 : a <= 27 ? 0.75 : 0.5;
  const potF = 1 + Math.max(0, designCA(p.pa) - ca) / (a <= 22 ? 120 : 400);
  const yearsLeft = p.contract ? Math.max(0.2, (new Date(p.contract.end).getTime() - new Date(date).getTime()) / 3.15e10) : 0;
  const contractF = p.contract ? 0.5 + Math.min(1, yearsLeft / 2) : 0.15;
  const v = 120000 * Math.exp((ca - 130) / 20) * ageF * potF * contractF;
  return Math.round(v / 5000) * 5000;
}

export function personality(p: Player): string {
  const h = p.hidden;
  if (h.profesionalisme >= 17 && h.temperamen >= 14) return "Profesional teladan";
  if (h.ambisi >= 17 && h.loyalitas <= 7) return "Mercenary";
  if (h.ambisi >= 16) return "Sangat ambisius";
  if (h.temperamen <= 6) return "Mudah tilt";
  if (h.loyalitas >= 17) return "Setia";
  if (h.profesionalisme <= 6) return "Santai";
  if (h.bigMatch >= 16) return "Pemain laga besar";
  if (h.konsistensi <= 6) return "Tidak konsisten";
  if (h.adaptabilitas >= 16) return "Mudah beradaptasi";
  return "Seimbang";
}

export const ROLE_LABEL: Record<TeamRole, string> = {
  entry: "Entry", lurk: "Lurker", anchor: "Anchor", support: "Support", igl: "IGL", flex: "Flex",
};
export const CLASS_LABEL: Record<AgentClass, string> = {
  duelist: "Duelist", initiator: "Initiator", controller: "Controller", sentinel: "Sentinel",
};

export const ATTR_LABEL: Record<AttrKey, string> = {
  aim: "Aim", reaksi: "Reaksi", spray: "Spray Control", headshot: "Headshot", movement: "Movement", operator: "Operator",
  gameSense: "Game Sense", positioning: "Positioning", utility: "Utility", trading: "Trading", timing: "Timing",
  mapAwareness: "Map Awareness", composure: "Composure", clutch: "Clutch", agresi: "Agresi", teamwork: "Teamwork",
  komunikasi: "Komunikasi", leadership: "Leadership", stamina: "Stamina", pergelangan: "Ketahanan Pergelangan",
};

/** One-line explanations shown as tooltips wherever attributes appear. */
export const ATTR_HELP: Record<AttrKey, string> = {
  aim: "Ketepatan membidik di duel. Faktor terbesar menang duel.",
  reaksi: "Kecepatan bereaksi saat lawan muncul.",
  spray: "Kontrol recoil saat menembak beruntun.",
  headshot: "Seberapa sering peluru mengenai kepala.",
  movement: "Peek, strafe dan counter-strafe yang rapi.",
  operator: "Kemampuan memakai Operator dan senjata sniper.",
  gameSense: "Membaca situasi round dan keputusan yang tepat.",
  positioning: "Memilih posisi yang sulit dihukum lawan.",
  utility: "Memakai skill agent dengan efektif.",
  trading: "Menukar kematian rekan dengan cepat.",
  timing: "Kapan peek, rotasi dan eksekusi.",
  mapAwareness: "Memahami posisi lawan dan rekan di map.",
  composure: "Tetap tenang di tekanan, mengurangi tilt.",
  clutch: "Menang situasi 1 lawan banyak.",
  agresi: "Kecenderungan mengambil duel. Tinggi = sering entry, bukan selalu lebih baik.",
  teamwork: "Main untuk tim, setup rekan dan disiplin rencana.",
  komunikasi: "Callout jelas, membantu chemistry.",
  leadership: "Memimpin dan menjaga moral tim (penting untuk IGL).",
  stamina: "Tahan latihan dan jadwal padat tanpa cepat lelah.",
  pergelangan: "Ketahanan pergelangan tangan terhadap cedera RSI.",
};

/** How well the user's org knows a player (0-100). Own players are fully known. */
export function knowledgeOf(g: GameState, p: Player): number {
  if (p.teamId === g.userTeamId) return 100;
  return g.knowledge[p.id] ?? 0;
}

/** Attribute as a scout sees it: a [lo, hi] range that narrows as knowledge grows. */
export function attrRange(value: number, k: number, seed: string): [number, number] {
  if (k >= 95) return [Math.round(value), Math.round(value)];
  const width = Math.round((1 - k / 100) * 7);
  // deterministic offset so the range does not jump around between renders
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const off = Math.abs(h) % (width + 1);
  const lo = clamp(Math.round(value) - off, 1, 20);
  return [lo, clamp(lo + width, 1, 20)];
}

/** Ability in stars as the user sees it: underrated until scouts know the player well. */
export const caSeen = (p: Player, k: number) => (k >= 60 ? stars(computeCA(p)) : Math.round(stars(computeCA(p)) * 2 * (0.6 + k / 150)) / 2);

/** Scout estimate of potential, in stars, as a range. Never shows the true PA. */
export function paEstimate(p: Player, k: number): [number, number] {
  const err = (1 - k / 100) * 1.5;
  const s = stars(p.pa);
  return [clamp(Math.round((s - err) * 2) / 2, 0.5, 5), clamp(Math.round((s + err * 0.6) * 2) / 2, 0.5, 5)];
}

export const isAvailable = (p: Player, date: string) =>
  !(p.injuryUntil && p.injuryUntil > date) && !(p.visaUntil && p.visaUntil > date);

export const displayName = (p: Player) => p.handle;
export const fullName = (p: Player) => `${p.firstName} "${p.handle}" ${p.lastName}`;

/** How sharply the user's staff can judge potential (feeds paEstimate for own players). */
export function potentialKnowledge(g: GameState): number {
  const t = g.teams[g.userTeamId];
  const best = Math.max(0, ...t.staffIds.map((id) => g.staff[id]).map((s) => s.attrs.nilaiPotensi ?? (s.role === "headCoach" ? (s.attrs.taktik ?? 0) * 0.6 : 0)));
  return Math.min(92, 50 + best * 2.2);
}
