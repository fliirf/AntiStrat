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
import { addMsg, newId } from "./inbox";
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
  const keep = order.slice(0, 8);
  // a VCT club that missed the previous event (the user's club after a failed Open Qualifier) plays here too
  const absent = Object.values(g.teams).filter((t) => !t.tier && t.region === r && !order.includes(t.id)).map((t) => t.id);
  const drop = [...order.slice(8), ...absent];
  const ex = new Set([...keep, ...drop]);
  const u = g.teams[g.userTeamId];
  const userIn = u?.tier === 2 && u.region === r;
  if (userIn) ex.add(u.id);
  const entrants = [...drop, ...(userIn ? [u.id] : []), ...tier2Contenders(g, r, 16 - drop.length - (userIn ? 1 : 0), ex)];
  const b: OpenBracket = { id: `op-${cup.id}`, name: `Open Playoffs ${REGION_NAMES[r]} · ${cup.short} ${g.season}`, region: r, date: g.date, entrants, series: [], qualified: [] };
  const q = runBracket(g, rng, b, FIELD - keep.length);
  for (const id of q) setVct(g, rng, g.teams[id], true);
  for (const id of drop) if (!q.includes(id)) { const t = g.teams[id]; if (!t.partner) setVct(g, rng, t, false); }
  store(g, b);
  // seeds: the kept eight by this season's Championship Points (previous-event rank breaks ties),
  // then the Open Playoffs qualifiers; seeds 1-4 skip upper round 1
  const rank = (id: string) => keep.indexOf(id);
  const seeded = [...keep].sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints || rank(a) - rank(b));
  const field = [...seeded, ...q];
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
    body: `Delapan besar ${prev?.short ?? "event sebelumnya"} langsung masuk. Format: double elimination 12 tim, empat unggulan teratas (Championship Points) langsung ke perempat final upper.\nUnggulan: ${field.map((id, i) => `${i + 1}. ${g.teams[id].short}`).join(", ")}. Lolos dari Open Playoffs: ${q.map((id) => g.teams[id].name).join(", ")}.` +
      (drop.length ? `\nTersingkir ke Open Playoffs: ${drop.map((id) => g.teams[id].name).join(", ")}.` : "") +
      (userOut ? "\nTim kamu tidak lolos ke Cup ini." : ""), link: `/competitions/${cup.id}` });
}

/** Daily: draw any Cup whose draw date has come. */
export function opensDaily(g: GameState, rng: Rng) {
  if (!is2027(g)) return;
  for (const c of g.comps) if (c.pending && g.date >= cupDrawDate(c)) openPlayoffs(g, rng, c);
}
