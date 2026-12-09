// VCT 2027 Opens (ruleset "2027"). Partners get a Kickoff place only; everything after is earned:
// - Open Qualifier (offseason): non-partner teams and the best tier-2 clubs of a region play a
//   16-team single-elimination bracket for the Kickoff places left after the partners (12 minus
//   partners: four in most regions, two in China).
// - Open Playoffs (a week before each Cup): the four teams that finished 9th-12th at the previous
//   event drop out and play the best tier-2 clubs; the four quarterfinal winners join the Cup with
//   the previous event's top eight. A partner can miss a Cup this way; a non-partner that drops out
//   goes back to tier 2, a tier-2 club that qualifies becomes a VCT team while it keeps its place.
// Matches use the light tier-2 model (challengers.ts). Riot has not published bracket sizes; 16 is
// the GDD's estimate.
import { CUP_POINTS, CUP_PRIZE, cupDrawDate, drawGroups, stageWeeks } from "./calendar";
import { isAcademyTeam, play, setSeriesLabel } from "./challengers";
import { REGION_NAMES } from "./data/countries";
import { recordResult } from "./history";
import { addMsg, ledger, newId } from "./inbox";
import { onTier2Done } from "./tier2events";
import { computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import { IdGen, makeStaff, userClubId } from "./world";
import type { ChSeries, Competition, Fixture, GameState, RegionId, Team } from "./types";

export const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
const FIELD = 12;

export interface OpenBracket { id: string; name: string; region: RegionId; date: string; entrants: string[]; series: ChSeries[]; qualified: string[] }

export const is2027 = (g: GameState) => g.ruleset === "2027";
const strength = (g: GameState, t: Team) => {
  const cas = t.playerIds.map((id) => g.players[id]).filter(Boolean).map(computeCA).sort((a, b) => b - a).slice(0, 5);
  return cas.length ? cas.reduce((s, x) => s + x, 0) / 5 : 0;
};

function setVct(g: GameState, rng: Rng, t: Team, vct: boolean) {
  if (vct && t.id === g.userTeamId && t.tier === 2) {
    for (const tg of g.owner.targets) if (tg.key === "vct" && tg.status === "berjalan") tg.status = "tercapai";
    addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Kita naik ke VCT!", body: `${t.name} lolos lewat Opens dan sekarang bertanding di liga VCT ${REGION_NAMES[t.region]}. Aturan liga (18+, minimal 3 lokal, pelatih kepala dan GM) berlaku penuh.`, link: "/competitions" });
  }
  if (!vct && t.id === g.userTeamId && !t.tier)
    addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Kembali ke tier 2", body: `${t.name} gagal mempertahankan tempat di VCT dan kembali ke tier 2: liga Challengers, cup pihak ketiga, dan Opens berikutnya. Pemasukan partner/milestone berhenti; backer menutup sebagian gaji.`, link: "/challengers" });
  if (vct) delete t.tier; else t.tier = 2;
  for (const id of t.playerIds) { const p = g.players[id]; if (p) p.tier = vct ? "tier1" : "challengers"; }
  if (vct && t.id !== userClubId(g)) leagueStaff(g, rng, t);
}

/** League rules require a head coach and a general manager: a club that qualifies hires the ones it lacks. */
export function leagueStaff(g: GameState, rng: Rng, t: Team) {
  for (const role of ["headCoach", "gm"] as const) {
    if (t.staffIds.some((id) => g.staff[id]?.role === role)) continue;
    const free = Object.values(g.staff).filter((s) => s.role === role && !s.teamId).sort((a, b) => b.reputation - a.reputation);
    let s = free.find((x) => x.reputation <= t.reputation / 100 + 20);
    if (!s) {
      const gen = new IdGen(g.idCounter);
      s = makeStaff(rng, gen, role, clamp(Math.round(7 + t.reputation / 1200 + rng.int(-1, 1)), 6, 15), t.region, g.date);
      g.idCounter = gen.n;
      g.staff[s.id] = s;
    }
    s.teamId = t.id; s.joined = g.date;
    s.contractEnd = `${Number(g.date.slice(0, 4)) + 1}-11-30`;
    t.staffIds.push(s.id);
  }
}

/** Best tier-2 clubs of a region (Challengers points this season, then squad strength). */
function tier2Contenders(g: GameState, r: RegionId, n: number, exclude: Set<string>) {
  const pts = new Map<string, number>();
  for (const lg of g.challengers?.leagues ?? []) if (lg.region === r) for (const id of lg.teams) pts.set(id, (lg.points[id] ?? 0) + (lg.tables[0][id]?.w ?? 0) * 0.2 + (lg.tables[1][id]?.w ?? 0) * 0.2);
  return Object.values(g.teams).filter((t) => t.tier === 2 && t.region === r && !isAcademyTeam(t) && !exclude.has(t.id) && t.playerIds.length >= 5)
    .map((t) => ({ id: t.id, s: (pts.get(t.id) ?? 0) * 3 + strength(g, t) })).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.id);
}

/** 16 (or fewer) seeded teams, single elimination Bo3; returns the quarterfinal winners (or the
 * last `slots` standing). */
function runBracket(g: GameState, rng: Rng, b: OpenBracket, slots: number) {
  setSeriesLabel(b.name);
  let alive = [...b.entrants];
  const roundName = (n: number) => (n === 2 ? "Final" : n === 4 ? "Semifinal" : n === 8 ? "Perempat final" : `Babak ${n}`);
  while (alive.length > slots) {
    const n = 2 ** Math.ceil(Math.log2(alive.length));
    const byes = n - alive.length;
    const next = alive.slice(0, byes);         // top seeds get byes
    const rest = alive.slice(byes);
    for (let i = 0; i < rest.length / 2; i++) {
      const s: ChSeries = { a: rest[i], b: rest[rest.length - 1 - i], date: b.date, round: roundName(n) };
      play(g, rng, s, 3);
      b.series.push(s);
      next.push(s.winner!);
    }
    alive = next;
  }
  b.qualified = alive;
  return alive;
}

function store(g: GameState, b: OpenBracket) {
  g.opens ??= {};
  (g.opens[g.season] ??= []).push(b);
  const elim = b.series.filter((s) => s.winner).map((s) => (s.winner === s.a ? s.b : s.a)).reverse();
  recordResult(g, { season: g.season, compId: b.id, name: b.name, short: "Opens", kind: "challengers", region: b.region },
    [...b.qualified, ...elim.filter((id) => !b.qualified.includes(id))], (id) => (b.qualified.includes(id) ? "Lolos" : "Gugur"));
}

/** Offseason Open Qualifier: decides the non-partner Kickoff places of every region. Returns the
 * VCT teams left out of Kickoff that stay in the league pool (only ever the user's club). */
export function openQualifier(g: GameState, rng: Rng): string[] {
  const missed: string[] = [];
  for (const r of REGIONS) {
    const vct = Object.values(g.teams).filter((t) => !t.tier && t.region === r);
    const partners = vct.filter((t) => t.partner);
    const slots = Math.max(0, FIELD - partners.length);
    const outgoing = vct.filter((t) => !t.partner);
    // every non-partner goes back to tier 2 and has to qualify again (the user's club too: it then
    // plays the Challengers league and the circuit, t2career.ts)
    for (const t of outgoing) setVct(g, rng, t, false);
    if (!slots) continue;
    const ex = new Set(outgoing.map((t) => t.id));
    const seeds = [...outgoing].sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
    const u = g.teams[g.userTeamId];
    const userIn = u?.tier === 2 && u.region === r && !seeds.includes(u.id);
    if (userIn) ex.add(u.id);
    const entrants = [...seeds, ...(userIn ? [u.id] : []), ...tier2Contenders(g, r, 16 - seeds.length - (userIn ? 1 : 0), ex)].slice(0, 16);
    const b: OpenBracket = { id: `oq-${r}-${g.season}`, name: `Open Qualifier ${REGION_NAMES[r]} ${g.season}`, region: r, date: g.date, entrants, series: [], qualified: [] };
    const q = runBracket(g, rng, b, slots);
    for (const id of q) setVct(g, rng, g.teams[id], true);
    const userOut = entrants.includes(g.userTeamId) && !q.includes(g.userTeamId);
    if (userOut) missed.push(g.userTeamId);
    store(g, b);
    if (r === g.region) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Open Qualifier ${REGION_NAMES[r]}: ${q.length} tim lolos ke Kickoff`,
      body: `Lolos ke Kickoff ${g.season}: ${q.map((id) => g.teams[id].name).join(", ")}. Partner (${partners.length} tim) langsung masuk Kickoff.` +
        (userOut ? "\nTim kamu gagal lolos. Kesempatan berikutnya: Open Playoffs sebelum Cup 1." : ""), link: "/challengers/opens" });
  }
  return missed;
}

/** Final ranking of a finished stage / Cup: playoff placings, then group positions. */
function stageOrder(g: GameState, c: Competition): string[] {
  if ((c.format === "triple" || c.format === "cup") && c.placings) return Object.keys(c.placings);
  const top = Object.keys(c.placings ?? {});
  const rest: string[] = [];
  const rows = (grp: "A" | "B") => {
    const ids = c.groups?.[grp] ?? [];
    const w = (id: string) => g.fixtures.filter((f) => f.compId === c.id && f.group === grp && f.result?.winner === id).length;
    return [...ids].sort((a, b) => w(b) - w(a));
  };
  const A = rows("A"), B = rows("B");
  for (let i = 0; i < Math.max(A.length, B.length); i++) for (const x of [A[i], B[i]]) if (x && !top.includes(x) && !rest.includes(x)) rest.push(x);
  return [...top, ...rest];
}

/**
 * On a Cup's draw date: the previous event's top eight keep their place, the rest drop to the
 * Open Playoffs with the best tier-2 clubs, the four winners complete the field, then the Cup's
 * groups and fixtures are drawn.
 */
export function openPlayoffs(g: GameState, rng: Rng, cup: Competition) {
  const r = cup.region ?? g.region;
  const prevKey = cup.id.includes("stage1") ? "kickoff" : "stage1";
  const prev = g.comps.find((c) => c.id === cup.id.replace(/(stage1|stage2)/, prevKey));
  const order = prev ? stageOrder(g, prev) : Object.values(g.teams).filter((t) => !t.tier && t.region === r).sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
  const cy: OpensCycle = cup.id.includes("stage1") ? "cup1" : "cup2";
  const opensRan = is2027(g) && r !== "china" && g.comps.some((x) => x.tier2 && x.tier2.kind !== "circuit" && x.region === r && x.tier2.cycle === cy);
  // VCT 2027 outside China: every Cup place is won in the Opens; China (and older saves) keep the top eight
  const keep = order.slice(0, opensRan ? 0 : 8);
  // a VCT club that missed the previous event (the user's club after a failed Open Qualifier) plays here too
  const absent = Object.values(g.teams).filter((t) => !t.tier && t.region === r && !order.includes(t.id)).map((t) => t.id);
  const drop = [...order.slice(8), ...absent];
  const ex = new Set([...keep, ...drop]);
  const u = g.teams[g.userTeamId];
  const userIn = u?.tier === 2 && u.region === r;
  if (userIn) ex.add(u.id);
  const entrants = [...drop, ...(userIn ? [u.id] : []), ...tier2Contenders(g, r, 16 - drop.length - (userIn ? 1 : 0), ex)];
  // VCT 2027: the places were won in this cycle's Opens (Qualifier Playoffs + LCQ); an older save
  // that missed the cycle plays the old one-day Open Playoffs instead
  const pre = opensQualified(g, cy, r)?.filter((id) => g.teams[id] && !keep.includes(id));
  let q: string[];
  if (pre?.length) {
    q = pre.slice(0, FIELD - keep.length);
    const more = Object.values(g.teams).filter((t) => eligible(g, t, cy) && t.region === r && !q.includes(t.id) && !keep.includes(t.id))
      .sort((a, b) => strength(g, b) - strength(g, a));
    while (q.length < FIELD - keep.length && more.length) q.push(more.shift()!.id);
  } else if (g.comps.some((x) => x.tier2 && x.tier2.kind !== "circuit" && x.region === r && x.tier2.cycle === cy)) {
    // this cycle's Opens did not finish in time: places already won, then the strongest clubs
    // (no instant bracket, so the user's matches are never simulated behind their back)
    q = [...new Set(partialQualified(g, cy, r))].filter((id) => !keep.includes(id)).slice(0, FIELD - keep.length);
    const more = Object.values(g.teams).filter((t) => eligible(g, t, cy) && t.region === r && !q.includes(t.id) && !keep.includes(t.id))
      .sort((a, b) => strength(g, b) - strength(g, a));
    while (q.length < FIELD - keep.length && more.length) q.push(more.shift()!.id);
  } else {
    const b: OpenBracket = { id: `op-${cup.id}`, name: `Open Playoffs ${REGION_NAMES[r]} · ${cup.short} ${g.season}`, region: r, date: g.date, entrants, series: [], qualified: [] };
    q = runBracket(g, rng, b, FIELD - keep.length);
    store(g, b);
  }
  for (const id of q) setVct(g, rng, g.teams[id], true);
  for (const id of drop) if (!q.includes(id)) { const t = g.teams[id]; if (!t.partner) setVct(g, rng, t, false); }
  // seeds: the kept eight by this season's Championship Points (previous-event rank breaks ties),
  // then the Open Playoffs qualifiers; seeds 1-4 skip upper round 1
  const rank = (id: string) => keep.indexOf(id);
  const seeded = [...keep].sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints || rank(a) - rank(b));
  const field = keep.length ? [...seeded, ...q] : [...q].sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints);
  cup.pending = false;
  cup.field = field;
  if (is2027(g)) {
    cup.format = "cup";
    cup.seeds = field;
    cup.prize = CUP_PRIZE;
    cup.champPoints = CUP_POINTS;
    delete cup.groups;
  } else {
    const fx: Fixture[] = drawGroups(cup, field, rng, stageWeeks(cup)).map((f) => ({ ...f, id: newId(g, "fx") }));
    g.fixtures.push(...fx);
  }
  if (r !== g.region) return;
  const userOut = !field.includes(g.userTeamId);
  if (userOut) for (const tg of g.owner.targets) if (tg.key === "playoff" && tg.label.includes("setiap") && tg.status === "berjalan") tg.status = "gagal";
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${cup.name}: peserta lengkap`,
    body: `Delapan besar ${prev?.short ?? "event sebelumnya"} langsung masuk, empat sisanya dari Opens. Format: double elimination 12 tim, empat unggulan teratas (Championship Points) langsung ke perempat final upper.\nUnggulan: ${field.map((id, i) => `${i + 1}. ${g.teams[id].short}`).join(", ")}. Lolos dari Opens: ${q.map((id) => g.teams[id].name).join(", ")}.` +
      (drop.length ? `\nTersingkir ke Open Playoffs: ${drop.map((id) => g.teams[id].name).join(", ")}.` : "") +
      (userOut ? "\nTim kamu tidak lolos ke Cup ini." : ""), link: `/competitions/${cup.id}` });
}

/** Daily: draw any Cup whose draw date has come. */
export function opensDaily(g: GameState, rng: Rng) {
  if (!is2027(g)) return;
  opensCycleDaily(g, rng);
  for (const c of g.comps) {
    if (!c.pending || g.date < cupDrawDate(c)) continue;
    // the Opens of this cycle can run late (the user's matches); the draw waits until the eve of the Cup
    const cycle: OpensCycle = c.id.includes("stage1") ? "cup1" : "cup2";
    const r = c.region ?? g.region;
    const running = g.comps.some((x) => x.tier2 && x.tier2.kind !== "circuit" && x.tier2.cycle === cycle && x.region === r && x.status !== "done");
    if (running && !opensQualified(g, cycle, r) && g.date < addD(c.start, -1)) continue;
    openPlayoffs(g, rng, c);
  }
}

// ---------------------------------------------------------------- VCT 2027 Opens cycles
// Real 2027 path (Riot's regional announcements, Oct-Nov 2026). Every region runs its Opens per
// sub-region: an online Open Qualifier, then the sub-region's Playoffs (8 teams double elimination,
// 16 where four or more places are on offer), the top N take the places.
// - Kickoff: the partners are in. The other places come from the sub-regions (Pacific: Korea, Japan,
//   SEA + an LCQ for South Asia, Oceania and the SEA runner-up; Americas: NA, Brazil, LATAM + LCQ;
//   EMEA: Europe 2, Türkiye 1, MENA 1). Clubs that just left the VCT are seeded into the Playoffs.
// - Cups: nobody keeps a place, partners included. The previous event's Masters qualifiers get a bye
//   to their sub-region's Playoffs, its other teams start in the Play-Ins, and everyone else (a
//   partner that missed the previous event too) starts in the Open Qualifier. Places: Pacific Korea
//   3, Japan 3, Thailand 1, Indonesia 1, Vietnam 1, SEA 2 + LCQ 1; Americas NA 5, Brazil 4, LATAM 3;
//   EMEA Europe 7, Türkiye 3, MENA 1 + a performance slot for the previous winner's sub-region.
// - China keeps its own path: the previous event's top eight stay, four places through its Opens.

export type OpensCycle = "kickoff" | "cup1" | "cup2";
export interface OpensState {
  season: number;
  directs?: Partial<Record<RegionId, string[]>>;                 // kickoff: ex-VCT clubs seeded into the playoffs
  oq?: Partial<Record<string, string[]>>;                         // `${cycle}:${region}:${pool}` -> survivors of an instant Open Qualifier
  pi?: Partial<Record<string, string[]>>;                         // `${cycle}:${region}:${pool}` -> Play-Ins field that went straight through
  qualified?: Partial<Record<string, string[]>>;                  // `${cycle}:${region}` -> VCT places won
}

const SEA = ["ID", "PH", "TH", "VN", "MY", "SG", "KH", "MM", "LA", "BN", "TL"];
const MENA = ["SA", "AE", "EG", "MA", "DZ", "TN", "JO", "KW", "QA", "BH", "OM", "LB", "IQ", "IR", "PS", "SY", "YE", "LY"];
/** Kickoff sub-regions (UI summary). */
export const MAIN_POOLS: Record<RegionId, string[]> = {
  pacific: ["Korea", "Japan", "Southeast Asia"], americas: ["North America", "Brazil", "Latin America"],
  emea: ["Europe", "Türkiye", "MENA"], china: ["China"],
};
/** Sub-region of a club in the Opens. Pacific: Thailand, Indonesia and Vietnam have their own Cup
 * Opens (for Kickoff they are part of SEA); South Asia and Oceania only have the LCQ. */
export function poolOf(t: Team, cycle: OpensCycle = "kickoff"): string {
  const c = t.country ?? "", sub = t.subregion ?? "";
  switch (t.region) {
    case "pacific": {
      if (c === "KR" || sub === "Korea") return "Korea";
      if (c === "JP" || sub === "Japan") return "Japan";
      if (cycle !== "kickoff") {
        if (c === "TH" || sub === "Thailand") return "Thailand";
        if (c === "ID" || sub === "Indonesia") return "Indonesia";
        if (c === "VN" || sub === "Vietnam") return "Vietnam";
      }
      return SEA.includes(c) || ["Southeast Asia", "Thailand", "Indonesia", "Vietnam", "Philippines", "Malaysia", "Singapore"].includes(sub) ? "Southeast Asia" : "LCQ";
    }
    case "americas": return c === "BR" || sub === "Brazil" ? "Brazil" : ["US", "CA"].includes(c) || sub === "North America" ? "North America" : "Latin America";
    case "emea": return c === "TR" || sub === "Türkiye" ? "Türkiye" : MENA.includes(c) || sub === "MENA" ? "MENA" : "Europe";
    default: return "China";
  }
}

type Lane = { pool: string; slots: number };
const KICKOFF_LANES: Record<Exclude<RegionId, "china">, [string, number][]> = {
  pacific: [["Korea", 1], ["Japan", 1], ["Southeast Asia", 1]],
  americas: [["North America", 1], ["Brazil", 1], ["Latin America", 1]],
  emea: [["Europe", 2], ["Türkiye", 1], ["MENA", 1]],
};
const CUP_LANES: Record<Exclude<RegionId, "china">, [string, number][]> = {
  pacific: [["Korea", 3], ["Japan", 3], ["Thailand", 1], ["Indonesia", 1], ["Vietnam", 1], ["Southeast Asia", 2]],
  americas: [["North America", 5], ["Brazil", 4], ["Latin America", 3]],
  emea: [["Europe", 7], ["Türkiye", 3], ["MENA", 1]],
};
/** Places of the LCQ's feeders: [pool, how many placings after the lane's own places]. */
const LCQ_FEED: Partial<Record<string, [string, number][]>> = {
  "kickoff:pacific": [["Southeast Asia", 1], ["Korea", 1], ["Japan", 1]],
  "kickoff:americas": [["North America", 2], ["Brazil", 2], ["Latin America", 2]],
  "cup:pacific": [["Vietnam", 1], ["Thailand", 2], ["Indonesia", 2]],
};
const lcqKey = (cycle: OpensCycle, r: RegionId) => `${cycle === "kickoff" ? "kickoff" : "cup"}:${r}`;
const hasLcq = (cycle: OpensCycle, r: RegionId) => !!LCQ_FEED[lcqKey(cycle, r)];
const sizeOf = (slots: number) => (slots >= 4 ? 16 : 8);

function lanes(g: GameState, cycle: OpensCycle, r: RegionId): Lane[] {
  if (r === "china") return [{ pool: "China", slots: slotsOf(g, cycle, r) }];
  const ls = (cycle === "kickoff" ? KICKOFF_LANES : CUP_LANES)[r].map(([pool, slots]) => ({ pool, slots }));
  if (cycle !== "kickoff" && r === "emea") {
    // performance slot: one more place for the sub-region of the previous event's winner
    const champ = prevEvent(g, cycle, r)?.champion;
    const pool = champ && g.teams[champ] ? poolOf(g.teams[champ], cycle) : "Europe";
    (ls.find((l) => l.pool === pool) ?? ls[0]).slots++;
  }
  return ls;
}

const cycleDates = (s: number) => ([
  { cycle: "kickoff", oq: `${s - 1}-11-08`, pi: "", po: `${s - 1}-11-17`, lcq: `${s - 1}-11-25` },
  { cycle: "cup1", oq: `${s}-03-24`, pi: `${s}-04-01`, po: `${s}-04-06`, lcq: `${s}-04-14` },
  { cycle: "cup2", oq: `${s}-07-01`, pi: `${s}-07-08`, po: `${s}-07-13`, lcq: `${s}-07-21` },
] as const);
export const opensDates = (s: number) => cycleDates(s).map((c) => ({ ...c }));
const CYCLE_NAME: Record<OpensCycle, string> = { kickoff: "Kickoff", cup1: "Cup 1", cup2: "Cup 2" };

const os = (g: GameState): OpensState => {
  if (g.opensState?.season !== g.season) g.opensState = { season: g.season, directs: g.opensState?.season === g.season ? g.opensState.directs : undefined };
  return g.opensState!;
};
const eventOf = (g: GameState, cycle: OpensCycle, r: RegionId) => {
  const base = `${cycle === "kickoff" ? "kickoff" : cycle === "cup1" ? "stage1" : "stage2"}-${g.season}`;
  return g.comps.find((c) => c.id === (r === g.region ? base : `${r}-${base}`));
};
const prevEvent = (g: GameState, cycle: OpensCycle, r: RegionId) =>
  cycle === "cup1" ? eventOf(g, "kickoff", r) : cycle === "cup2" ? eventOf(g, "cup1", r) : undefined;
const t2comp = (g: GameState, cycle: OpensCycle, r: RegionId, kind: "oq" | "pi" | "po" | "lcq", pool?: string) =>
  g.comps.find((c) => c.tier2?.kind === kind && c.tier2.cycle === cycle && c.region === r && (pool === undefined || c.tier2.pool === pool));
const t2comps = (g: GameState, cycle: OpensCycle, r: RegionId, kind: "oq" | "pi" | "po" | "lcq") =>
  g.comps.filter((c) => c.tier2?.kind === kind && c.tier2.cycle === cycle && c.region === r);
/** Cup cycles outside China: everyone qualifies through the Opens. */
const openCup = (cycle: OpensCycle, r: RegionId) => cycle !== "kickoff" && r !== "china";

/** Season start (1 Nov): non-partners leave the VCT and have to qualify again; they get a playoff seed. */
export function opensSeasonStart(g: GameState, rng: Rng) {
  const st = os(g);
  st.directs = {};
  for (const r of REGIONS) {
    const out = Object.values(g.teams).filter((t) => !t.tier && t.region === r && !t.partner);
    for (const t of out) setVct(g, rng, t, false);
    st.directs[r] = out.sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
  }
}

/** China before a Cup: places 9-12 of the previous event and any VCT club that missed it. */
function cupDrops(g: GameState, cycle: OpensCycle, r: RegionId) {
  const prev = prevEvent(g, cycle, r);
  const order = prev ? stageOrder(g, prev) : [];
  const absent = Object.values(g.teams).filter((t) => !t.tier && t.region === r && !order.includes(t.id)).map((t) => t.id);
  return [...order.slice(8), ...absent];
}

/** A Cup cycle outside China: the previous event's Masters qualifiers (bye to the Playoffs) and its other teams (Play-Ins). */
function cupRouting(g: GameState, cycle: OpensCycle, r: RegionId): { byes: string[]; pi: string[] } {
  const prev = prevEvent(g, cycle, r);
  const order = (prev ? stageOrder(g, prev) : []).filter((id) => g.teams[id] && !g.teams[id].defunct);
  return { byes: order.slice(0, 3), pi: order.slice(3) };
}

/** Kickoff (and China's Cups): clubs seeded straight into the Playoffs. */
function directsOf(g: GameState, cycle: OpensCycle, r: RegionId): string[] {
  if (cycle === "kickoff") return (os(g).directs?.[r] ?? []).filter((id) => g.teams[id]?.tier === 2);
  return cupDrops(g, cycle, r);
}

/** Who may enter: tier-2 clubs, and for a Cup any club of the region (a partner too). */
const eligible = (_g: GameState, t: Team, cycle: OpensCycle = "kickoff") =>
  (t.tier === 2 || (cycle !== "kickoff" && !t.tier)) && !t.defunct && !isAcademyTeam(t) && t.playerIds.length >= 5;

/** Places a region's Opens hand out. */
function slotsOf(g: GameState, cycle: OpensCycle, r: RegionId) {
  if (r !== "china") return openCup(cycle, r) ? FIELD : 4;
  if (cycle !== "kickoff") return 4;
  const partners = Object.values(g.teams).filter((t) => !t.tier && t.region === r && t.partner).length;
  return Math.max(0, FIELD - partners);
}

const byStrength = (g: GameState) => (a: string, b: string) => strength(g, g.teams[b]) - strength(g, g.teams[a]);
const inPool = (g: GameState, ids: string[], pool: string, cycle: OpensCycle) => ids.filter((id) => g.teams[id] && poolOf(g.teams[id], cycle) === pool);

function startOQ(g: GameState, rng: Rng, cycle: OpensCycle, date: string) {
  const st = os(g);
  st.oq ??= {};
  let userIn = false;
  for (const r of REGIONS) {
    if (!slotsOf(g, cycle, r)) continue;
    if (cycle === "kickoff" && (eventOf(g, "kickoff", r)?.seeds?.length ?? 0) >= FIELD) continue;   // an older save already filled Kickoff
    const route = openCup(cycle, r) ? cupRouting(g, cycle, r) : null;
    const skip = new Set(route ? [...route.byes, ...route.pi] : directsOf(g, cycle, r));
    const ls = lanes(g, cycle, r);
    const pools = [...ls.map((l) => l.pool), ...(hasLcq(cycle, r) ? ["LCQ"] : [])];
    for (const pool of pools) {
      const lane = ls.find((l) => l.pool === pool);
      const S = lane ? sizeOf(lane.slots) : 4;
      let keep: number;
      if (!lane) keep = 4;
      else if (route) keep = Math.max(2, 2 * (S - inPool(g, route.byes, pool, cycle).length) - inPool(g, route.pi, pool, cycle).length);
      else keep = Math.max(4, S - inPool(g, [...skip], pool, cycle).length);
      const ent = Object.values(g.teams).filter((t) => eligible(g, t, cycle) && t.region === r && !skip.has(t.id) && poolOf(t, cycle) === pool)
        .map((t) => ({ id: t.id, s: strength(g, t) + t.reputation / 400 + (t.id === g.userTeamId ? 0 : rng.gauss(0, 2)) })).sort((a, b) => b.s - a.s).map((x) => x.id);
      const key = `${cycle}:${r}:${pool}`;
      const name = `VCT ${g.season} ${REGION_NAMES[r]} Opens · ${pool === "LCQ" ? "South Asia & Oceania" : pool} Open Qualifier (${CYCLE_NAME[cycle]})`;
      if (ent.includes(g.userTeamId)) userIn = true;
      if (ent.includes(g.userTeamId) && ent.length > keep) {
        // the user's pool is played match by match (Bo1, one round a day)
        g.comps.push({ id: `t2-oq-${cycle}-${r}-${pool.replace(/\W/g, "")}-${g.season}`, name, short: "Open Qualifier", kind: "event", start: addD(date, 1), end: addD(date, 5),
          status: "upcoming", format: "se", seeds: ent, advance: keep, region: r, tier2: { kind: "oq", cycle, pool } });
        continue;
      }
      // everyone else: an instant bracket, only the survivors are kept
      const b: OpenBracket = { id: `oq-${key}-${g.season}`, name, region: r, date, entrants: ent, series: [], qualified: [] };
      setSeriesLabel(name);
      let alive = [...ent];
      while (alive.length > keep) {
        const n = 2 ** Math.ceil(Math.log2(alive.length));
        const next = alive.slice(0, n - alive.length);
        const rest = alive.slice(n - alive.length);
        for (let i = 0; i < rest.length / 2; i++) { const s: ChSeries = { a: rest[i], b: rest[rest.length - 1 - i], date, round: `Babak ${n}` }; play(g, rng, s, 1); next.push(s.winner!); }
        alive = next;
      }
      st.oq[key] = alive;
      b.qualified = alive;
      (g.opens ??= {});
      (g.opens[g.season] ??= []).push({ ...b, series: [] });
    }
  }
  const u = g.teams[g.userTeamId];
  if (!u || g.unemployed) return;
  const r = u.region;
  const route = openCup(cycle, r) ? cupRouting(g, cycle, r) : null;
  const pool = poolOf(u, cycle);
  const lane = lanes(g, cycle, r).find((l) => l.pool === pool);
  const quota = lane ? `${lane.slots} tempat untuk ${pool}` : "satu tempat lewat LCQ";
  const d = cycleDates(g.season).find((c) => c.cycle === cycle)!;
  let body = "";
  if (route?.byes.includes(u.id)) body = `Tim kamu lolos ke Masters dari event sebelumnya, jadi langsung masuk ${pool} Playoffs (mulai ${fmt(d.po)}). Tidak ada tempat otomatis di ${CYCLE_NAME[cycle]}: ${quota}.`;
  else if (route?.pi.includes(u.id)) body = `Tim kamu main di event sebelumnya tapi tidak lolos ke Masters, jadi mulai dari Play-Ins ${pool} (${fmt(d.pi)}). Pemenangnya masuk Playoffs; ${quota}.`;
  else if (userIn) body = `Open Qualifier ${pool} online, Bo1 sistem gugur. ${route ? `Yang bertahan main di Play-Ins (${fmt(d.pi)}), lalu Playoffs (${fmt(d.po)})` : `Yang bertahan masuk Playoffs (${fmt(d.po)})`}; ${quota}.`;
  else if (cycle === "kickoff" && u.partner) return;
  else if ((os(g).directs?.[r] ?? []).includes(u.id) && cycle === "kickoff") body = `Sebagai tim yang baru keluar dari VCT, kita langsung masuk ${pool} Playoffs (${fmt(d.po)}); ${quota}.`;
  else return;
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Opens ${CYCLE_NAME[cycle]} dimulai`, body, link: "/challengers/opens" });
}

const addD = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const fmt = (d: string) => d.split("-").reverse().join("/");

function oqSurvivors(g: GameState, cycle: OpensCycle, r: RegionId, pool: string): string[] {
  const c = t2comp(g, cycle, r, "oq", pool);
  if (c) return Object.entries(c.placings ?? {}).filter(([, v]) => v === "Lolos").map(([id]) => id);
  return os(g).oq?.[`${cycle}:${r}:${pool}`] ?? [];
}

/** Cups outside China (after the Open Qualifier): the previous event's non-Masters teams and the OQ survivors play Bo3 single elimination for the Playoffs places left after the byes. */
function startPlayIns(g: GameState, cycle: OpensCycle, date: string) {
  const st = os(g);
  st.pi ??= {};
  for (const r of REGIONS) {
    if (!openCup(cycle, r) || t2comps(g, cycle, r, "pi").length || st.pi[`${cycle}:${r}:*`]) continue;
    if (t2comps(g, cycle, r, "oq").some((c) => c.status !== "done")) continue;
    st.pi[`${cycle}:${r}:*`] = [];
    const route = cupRouting(g, cycle, r);
    for (const lane of lanes(g, cycle, r)) {
      const A = sizeOf(lane.slots) - inPool(g, route.byes, lane.pool, cycle).length;
      const field = [...new Set([...inPool(g, route.pi, lane.pool, cycle).sort(byStrength(g)), ...oqSurvivors(g, cycle, r, lane.pool)])];
      if (field.length <= A) { st.pi[`${cycle}:${r}:${lane.pool}`] = field; continue; }
      const name = `VCT ${g.season} ${REGION_NAMES[r]} Opens · ${lane.pool} Play-Ins (${CYCLE_NAME[cycle]})`;
      g.comps.push({ id: `t2-pi-${cycle}-${r}-${lane.pool.replace(/\W/g, "")}-${g.season}`, name, short: "Play-Ins", kind: "event", start: addD(date, 1), end: addD(date, 3),
        status: "upcoming", format: "se", seeds: field, advance: A, region: r, tier2: { kind: "pi", cycle, pool: lane.pool } });
      if (field.includes(g.userTeamId)) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${lane.pool} Play-Ins ${CYCLE_NAME[cycle]}`,
        body: `Tim kamu main di Play-Ins: ${field.length} tim, Bo3 sistem gugur, ${A} tim lolos ke ${lane.pool} Playoffs.`, link: `/competitions/t2-pi-${cycle}-${r}-${lane.pool.replace(/\W/g, "")}-${g.season}` });
    }
  }
}

function piAdvancers(g: GameState, cycle: OpensCycle, r: RegionId, pool: string): string[] {
  const c = t2comp(g, cycle, r, "pi", pool);
  if (c) return Object.entries(c.placings ?? {}).filter(([, v]) => v === "Lolos").map(([id]) => id);
  return os(g).pi?.[`${cycle}:${r}:${pool}`] ?? [];
}

function playoffsComp(g: GameState, cycle: OpensCycle, r: RegionId, kind: "po" | "lcq", pool: string, seeds: string[], date: string, slots: number): Competition {
  const name = `VCT ${g.season} ${REGION_NAMES[r]} Opens · ${kind === "lcq" ? "Last Chance Qualifier" : `${pool} Playoffs`} (${CYCLE_NAME[cycle]})`;
  const size = kind === "lcq" ? 8 : sizeOf(slots);
  const c: Competition = { id: `t2-${kind}-${cycle}-${r}-${pool.replace(/\W/g, "")}-${g.season}`, name, short: kind === "lcq" ? "LCQ" : "Playoffs", kind: "event",
    start: addD(date, 1), end: addD(date, size === 16 ? 6 : 5), status: "upcoming", format: size === 16 ? "de16" : "qp8", seeds: seeds.slice(0, size), region: r,
    prize: size === 16 ? [20000, 10000, 6000, 4000, 3000, 3000, 2000, 2000, ...Array(8).fill(1000)] : [15000, 8000, 5000, 3000, 2000, 2000, 1000, 1000],
    tier2: { kind, cycle, pool, slots } };
  g.comps.push(c);
  if (seeds.includes(g.userTeamId)) for (const tg of g.owner.targets) if (tg.key === "t2playoff" && tg.status === "berjalan") tg.status = "tercapai";
  return c;
}

/** Fill a bracket to n with the strongest eligible clubs not in another bracket (own pool first). */
function fillTo(g: GameState, r: RegionId, n: number, seeds: string[], used: Set<string>, cycle: OpensCycle, pool?: string) {
  const out = [...new Set(seeds)].filter((id) => !used.has(id));
  if (out.length >= n) return out.slice(0, n);
  const more = Object.values(g.teams).filter((t) => eligible(g, t, cycle) && t.region === r && !used.has(t.id) && !out.includes(t.id))
    .sort((a, b) => Number(poolOf(b, cycle) === pool) - Number(poolOf(a, cycle) === pool) || strength(g, b) - strength(g, a)).map((t) => t.id);
  return [...out, ...more].slice(0, n);
}

function startPlayoffs(g: GameState, cycle: OpensCycle, date: string) {
  for (const r of REGIONS) {
    if (!slotsOf(g, cycle, r) || t2comp(g, cycle, r, "po")) continue;
    if (cycle === "kickoff" && (eventOf(g, "kickoff", r)?.seeds?.length ?? 0) >= FIELD) continue;
    if (t2comps(g, cycle, r, "oq").some((c) => c.status !== "done")) continue;
    const route = openCup(cycle, r) ? cupRouting(g, cycle, r) : null;
    if (route && (!os(g).pi?.[`${cycle}:${r}:*`] || t2comps(g, cycle, r, "pi").some((c) => c.status !== "done"))) continue;
    const ls = lanes(g, cycle, r);
    const directs = route ? [] : directsOf(g, cycle, r);
    // every pool's own seeds are reserved before any bracket is filled up
    const own: Record<string, string[]> = Object.fromEntries(ls.map((l) => [l.pool, route
      ? [...inPool(g, route.byes, l.pool, cycle).sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints), ...piAdvancers(g, cycle, r, l.pool)]
      : [...inPool(g, directs, l.pool, cycle).sort(byStrength(g)), ...oqSurvivors(g, cycle, r, l.pool)]]));
    const reserved = new Set([...directs, ...(route ? [...route.byes, ...route.pi] : []), ...Object.values(own).flat()]);
    const used = new Set<string>();
    for (const l of ls) {
      const seeds = fillTo(g, r, sizeOf(l.slots), own[l.pool], new Set([...used, ...[...reserved].filter((id) => !own[l.pool].includes(id))]), cycle, l.pool);
      seeds.forEach((id) => used.add(id));
      if (seeds.length > l.slots) playoffsComp(g, cycle, r, "po", l.pool, seeds, date, l.slots);
      else { (os(g).pi ??= {})[`${cycle}:${r}:${l.pool}:won`] = seeds; }   // fewer teams than places: they all go through
    }
    const mine = t2comps(g, cycle, r, "po").find((c) => c.seeds?.includes(g.userTeamId));
    if (mine) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Opens ${CYCLE_NAME[cycle]}: ${mine.tier2!.pool} Playoffs`,
      body: `Tim kamu masuk ${mine.name} (unggulan ${mine.seeds!.indexOf(g.userTeamId) + 1}). ${mine.seeds!.length} tim double elimination${mine.format === "qp8" ? " (unggulan 1-4 mulai di upper, 5-8 di lower)" : ""}, Bo3, grand final Bo5. ${mine.tier2!.slots} teratas lolos ke ${CYCLE_NAME[cycle]}.`, link: `/competitions/${mine.id}` });
  }
}

/** Placings of a finished playoff (first = champion). */
const orderOf = (c?: Competition) => Object.keys(c?.placings ?? {});

function startLcq(g: GameState, cycle: OpensCycle, date: string) {
  for (const r of REGIONS) {
    const feed = LCQ_FEED[lcqKey(cycle, r)];
    if (!feed || t2comp(g, cycle, r, "lcq")) continue;
    const pos = t2comps(g, cycle, r, "po");
    if (!pos.length || pos.some((c) => c.status !== "done")) continue;
    const ls = lanes(g, cycle, r);
    const won = new Set(ls.flatMap((l) => orderOf(t2comp(g, cycle, r, "po", l.pool)).slice(0, l.slots)));
    const route = openCup(cycle, r) ? cupRouting(g, cycle, r) : null;
    // South Asia and Oceania: their own Open Qualifier survivors (and any ex-VCT club from there)
    const small = [...(route ? inPool(g, [...route.byes, ...route.pi], "LCQ", cycle) : inPool(g, directsOf(g, cycle, r), "LCQ", cycle)), ...oqSurvivors(g, cycle, r, "LCQ")];
    const fed = feed.flatMap(([pool, k]) => {
      const l = ls.find((x) => x.pool === pool);
      return l ? orderOf(t2comp(g, cycle, r, "po", pool)).slice(l.slots, l.slots + k) : [];
    });
    const seeds = fillTo(g, r, 8, [...fed, ...small].filter((id) => !won.has(id)), won, cycle);
    if (seeds.length >= 2) playoffsComp(g, cycle, r, "lcq", "LCQ", seeds, date, 1);
    if (seeds.includes(g.userTeamId)) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Last Chance Qualifier ${CYCLE_NAME[cycle]}`,
      body: `Tim kamu dapat kesempatan terakhir: LCQ 8 tim double elimination, juaranya lolos ke ${CYCLE_NAME[cycle]}.`, link: "/challengers/opens" });
  }
}

/** A region's Opens are over: each sub-region's top N take its places, plus the LCQ winner. */
function resolve(g: GameState, rng: Rng, cycle: OpensCycle) {
  const st = os(g);
  st.qualified ??= {};
  for (const r of REGIONS) {
    const key = `${cycle}:${r}`;
    if (st.qualified[key]) continue;
    const pos = t2comps(g, cycle, r, "po");
    if (!pos.length || pos.some((c) => c.status !== "done")) continue;
    const lcq = t2comp(g, cycle, r, "lcq");
    if (hasLcq(cycle, r) && (!lcq || lcq.status !== "done")) continue;
    const ls = lanes(g, cycle, r);
    const q = [...new Set([
      ...ls.flatMap((l) => [...(st.pi?.[`${cycle}:${r}:${l.pool}:won`] ?? []), ...orderOf(t2comp(g, cycle, r, "po", l.pool)).slice(0, l.slots)]),
      ...(lcq?.champion ? [lcq.champion] : []),
    ])].slice(0, slotsOf(g, cycle, r));
    st.qualified[key] = q;
    if (cycle === "kickoff") {
      const ev = eventOf(g, "kickoff", r);
      for (const id of q) setVct(g, rng, g.teams[id], true);
      if (ev) {
        ev.seeds = [...(ev.seeds ?? []), ...q.filter((id) => !ev.seeds?.includes(id))];
        // a place nobody took (too few clubs): the strongest tier-2 club gets it
        while (ev.seeds.length < FIELD) {
          const t = Object.values(g.teams).filter((x) => eligible(g, x) && x.region === r && !ev.seeds!.includes(x.id)).sort((a, b) => strength(g, b) - strength(g, a))[0];
          if (!t) break;
          setVct(g, rng, t, true); ev.seeds.push(t.id);
        }
      }
    }
    if (r === g.region) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Opens ${CYCLE_NAME[cycle]} ${REGION_NAMES[r]} selesai`,
      body: `Lolos ke ${CYCLE_NAME[cycle]}: ${q.map((id) => g.teams[id]?.name).join(", ")}.` + (q.includes(g.userTeamId) ? "\nTim kamu lolos!" : ""), link: "/challengers/opens" });
  }
}

/** Qualifiers a Cup takes from this season's Opens (null if the cycle did not run, e.g. an older save). */
export function opensQualified(g: GameState, cycle: OpensCycle, r: RegionId): string[] | null {
  return g.opensState?.season === g.season ? g.opensState.qualified?.[`${cycle}:${r}`] ?? null : null;
}

/** Places already decided in a cycle that has not finished (a Cup draw that cannot wait longer). */
function partialQualified(g: GameState, cycle: OpensCycle, r: RegionId): string[] {
  const ls = lanes(g, cycle, r);
  const lcq = t2comp(g, cycle, r, "lcq");
  return [...ls.flatMap((l) => { const c = t2comp(g, cycle, r, "po", l.pool); return c?.status === "done" ? orderOf(c).slice(0, l.slots) : []; }),
    ...(lcq?.champion ? [lcq.champion] : [])];
}

/** Daily driver of the Opens cycles (ruleset 2027). */
export function opensCycleDaily(g: GameState, rng: Rng) {
  for (const d of cycleDates(g.season)) {
    if (g.date === d.oq) startOQ(g, rng, d.cycle, g.date);
    if (d.pi && g.date >= d.pi && g.date <= addD(d.pi, 4)) startPlayIns(g, d.cycle, g.date);
    if (g.date >= d.po && g.date <= addD(d.po, 4)) startPlayoffs(g, d.cycle, g.date);
    if (g.date >= d.lcq && g.date <= addD(d.lcq, 6)) startLcq(g, d.cycle, g.date);
    if (g.date >= d.po && g.date <= addD(d.lcq, 14)) resolve(g, rng, d.cycle);
  }
}

onTier2Done("po", (g, _rng, c, order) => tier2Prize(g, c, order));
onTier2Done("lcq", (g, _rng, c, order) => tier2Prize(g, c, order));
onTier2Done("pi", (g, _rng, c) => {
  if (!c.seeds?.includes(g.userTeamId)) return;
  const ok = c.placings?.[g.userTeamId] === "Lolos";
  addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `${c.name}: ${ok ? "lolos ke Playoffs" : "tersingkir"}`,
    body: ok ? "Kita lolos dari Play-Ins. Berikutnya Playoffs subregion." : "Kita gugur di Play-Ins. Masih ada sirkuit pihak ketiga dan Opens berikutnya.", link: `/competitions/${c.id}` });
});
onTier2Done("oq", (g, _rng, c) => {
  if (!c.seeds?.includes(g.userTeamId)) return;
  const ok = c.placings?.[g.userTeamId] === "Lolos";
  const next = c.tier2?.cycle && openCup(c.tier2.cycle, c.region!) && c.tier2.pool !== "LCQ" ? "Play-Ins" : c.tier2?.pool === "LCQ" ? "Last Chance Qualifier" : "Playoffs subregion";
  addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `${c.name}: ${ok ? `lolos ke ${next}` : "tersingkir"}`,
    body: ok ? `Kita bertahan sampai akhir Open Qualifier. Berikutnya ${next}.` : "Kita gugur di Open Qualifier. Masih ada sirkuit pihak ketiga dan Opens berikutnya.", link: `/competitions/${c.id}` });
});

function tier2Prize(g: GameState, c: Competition, order: string[]) {
  const slots = c.tier2?.slots ?? 1;
  order.forEach((id, i) => {
    const t = g.teams[id];
    const p = c.prize?.[i] ?? 0;
    if (!t) return;
    t.balance += p;
    if (id === g.userTeamId && p) ledger(g, "Hadiah turnamen", p, `${c.name}: ${c.placings?.[id]}`);
    if (i === 0) t.history = [`Juara ${c.name}`, ...(t.history ?? [])].slice(0, 40);
  });
  recordResult(g, { season: g.season, compId: c.id, name: c.name, short: "Opens", kind: "challengers", region: c.region! }, order, (id) => c.placings?.[id] ?? "-");
  if (order.includes(g.userTeamId)) {
    const k = order.indexOf(g.userTeamId);
    const ev = CYCLE_NAME[c.tier2?.cycle ?? "kickoff"];
    addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `${c.name}: ${k === 0 ? "juara!" : `finis ${c.placings?.[g.userTeamId]}`}`,
      body: k < slots ? `Kita finis di ${slots > 1 ? `${slots} besar` : "posisi teratas"} dan merebut tempat di ${ev}.` : "Perjalanan di Opens kali ini selesai, kecuali ada kursi Last Chance Qualifier untuk kita.", link: `/competitions/${c.id}` });
  }
}
