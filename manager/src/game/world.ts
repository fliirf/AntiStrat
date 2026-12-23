// World generation: league teams, rosters, Challengers talent pool, staff and a fresh save.
import { assignHomes } from "./subregions";
import { ensureYouthTeams } from "./youth";
import { aiLineups } from "./lineups";
import { thirdPartyComps } from "./thirdparty";
import { applyHosts } from "./history";
import { SAVE_VERSION } from "./migrate";
import { seedTraits } from "./traits";
import { randomSliders } from "./style";
import { buildSeason } from "./calendar";
import { gprWeekly } from "./gpr";
import { addDays } from "./dates";
import { AGENTS, ALL_AGENTS, DEFAULT_MAP_POOL, MAP_POOL } from "./data/agents";
import { COUNTRIES, HANDLE_PARTS, STAFF_FIRST, STAFF_LAST, TALENT_MAP, TEAM_NAMES } from "./data/countries";
import { caFromDesign, computeCA, designCA, wageDemand, marketValue } from "./player";
import { Rng, clamp } from "./rng";
import { defaultTactics } from "./tactics";
import { buildRealWorld } from "./realworld";
import { addMsg } from "./inbox";
import { ensureChallengers } from "./challengers";
import { ensureAcademyTeam } from "./academy";
import { fillTier3, seedFreeAgents } from "./freeagents";
import { foundUserOrg, startTier2 } from "./t2career";
import type {
  AgentClass, AttrKey, GameState, HiddenKey, OwnerTarget, Player, RegionId, Staff, StaffAttr, StaffRole, Team, TeamRole, Tier,
} from "./types";
import { ATTR_KEYS, HIDDEN_KEYS } from "./types";

export const START_DATE = "2026-12-01";
export const FIRST_SEASON = 2027;

const MECH: AttrKey[] = ["aim", "reaksi", "spray", "headshot", "movement", "operator"];
const TACT: AttrKey[] = ["gameSense", "positioning", "utility", "trading", "timing", "mapAwareness", "komunikasi", "leadership"];

const SHAPE: Record<AgentClass, Partial<Record<AttrKey, number>>> = {
  duelist: { aim: 1.8, reaksi: 1.6, movement: 1.6, agresi: 2.2, headshot: 1, utility: -1.5, komunikasi: -0.8, leadership: -1.2 },
  initiator: { utility: 1.8, gameSense: 1.4, trading: 1.4, teamwork: 1.2, agresi: -0.4 },
  controller: { utility: 1.8, timing: 1.6, komunikasi: 1.4, gameSense: 1, aim: -0.8, agresi: -1.2, movement: -0.8 },
  sentinel: { positioning: 1.8, composure: 1.4, mapAwareness: 1.4, clutch: 1, agresi: -1.6, movement: -0.6, operator: 0.6 },
};

const ROLE_BY_CLASS: Record<AgentClass, [TeamRole, number][]> = {
  duelist: [["entry", 0.75], ["flex", 0.25]],
  initiator: [["support", 0.5], ["flex", 0.3], ["igl", 0.2]],
  controller: [["igl", 0.35], ["support", 0.45], ["flex", 0.2]],
  sentinel: [["anchor", 0.55], ["lurk", 0.35], ["igl", 0.1]],
};

export class IdGen {
  constructor(public n = 0) {}
  next(prefix: string) { return `${prefix}${(++this.n).toString(36)}`; }
}

function birthFor(rng: Rng, age: number, on: string) {
  return addDays(on, -Math.round(age * 365.25 + rng.int(0, 364)));
}

function makeHandle(rng: Rng, used: Set<string>) {
  for (let i = 0; i < 50; i++) {
    const h = rng.pick(HANDLE_PARTS.a) + rng.pick(HANDLE_PARTS.b);
    const tag = h.length < 4 && rng.chance(0.5) ? h + rng.int(1, 9) : h;
    if (!used.has(tag)) { used.add(tag); return tag; }
  }
  const t = rng.pick(HANDLE_PARTS.a) + rng.int(10, 99);
  used.add(t);
  return t;
}

export interface MakePlayerOpts {
  region: RegionId; ca: number; age: number; tier: Tier; cls?: AgentClass; role?: TeamRole;
  nationality?: string; pa?: number; date: string;
}

export function makePlayer(rng: Rng, ids: IdGen, used: Set<string>, o: MakePlayerOpts): Player {
  const nat = o.nationality ?? rng.weighted(TALENT_MAP[o.region]);
  const c = COUNTRIES[nat];
  const cls = o.cls ?? rng.pick(["duelist", "initiator", "controller", "sentinel"] as AgentClass[]);
  const role = o.role ?? rng.weighted(ROLE_BY_CLASS[cls]);
  const base = o.ca / 10;
  const attrs = {} as Record<AttrKey, number>;
  const youth = (22 - o.age) * 0.25; // young: mechanics up, tactics down; veterans the reverse
  for (const k of ATTR_KEYS) {
    let v = base + (SHAPE[cls][k] ?? 0) + rng.gauss(0, 1.5);
    if (MECH.includes(k)) v += youth;
    if (TACT.includes(k)) v -= youth;
    if (role === "igl" && (k === "leadership" || k === "komunikasi" || k === "gameSense")) v += 2.5;
    attrs[k] = v;
  }
  const p: Player = {
    id: ids.next("p"), handle: makeHandle(rng, used), firstName: rng.pick(c.first), lastName: rng.pick(c.last),
    nationality: nat, residency: c.region, birth: birthFor(rng, o.age, o.date),
    languages: c.lang.includes("en") || !rng.chance(0.4 + o.ca / 500) ? [...c.lang] : [...c.lang, "en"],
    cls, primaryRole: role, roles: {} as Record<TeamRole, number>, attrs,
    hidden: {} as Record<HiddenKey, number>, pa: 0, agents: {}, maps: {}, teamId: null, contract: null, tier: o.tier,
    morale: rng.int(55, 80), fatigue: rng.int(5, 25), reputation: 0, story: [],
    stats: { maps: 0, rounds: 0, k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0, mapsWon: 0 }, caHistory: [],
  };
  // rescale so the weighted CA hits the target exactly (attributes are capped by CA)
  for (let i = 0; i < 4; i++) {
    const diff = (o.ca - computeCA(p)) / 10;
    for (const k of ATTR_KEYS) p.attrs[k] = clamp(p.attrs[k] + diff, 1, 20);
  }
  for (const k of ATTR_KEYS) p.attrs[k] = Math.round(p.attrs[k] * 10) / 10;
  for (const r of ["entry", "lurk", "anchor", "support", "igl", "flex"] as TeamRole[]) {
    p.roles[r] = r === role ? rng.int(15, 19) : clamp(Math.round(rng.gauss(9, 3)), 3, 14);
  }
  if (role !== "igl") p.roles.igl = clamp(Math.round(p.attrs.leadership * 0.8), 2, 14);
  for (const h of HIDDEN_KEYS) p.hidden[h] = clamp(Math.round(rng.gauss(11, 3.5)), 1, 20);
  const ca = computeCA(p);
  if (o.pa) p.pa = Math.max(ca, o.pa);
  else {
    const headroom = o.age <= 19 ? rng.range(15, 50) : o.age <= 21 ? rng.range(8, 35) : o.age <= 24 ? rng.range(0, 18) : rng.range(0, 6);
    p.pa = clamp(Math.round(ca + headroom), ca, 200);
  }
  // agent pool: a couple of mains in class, the rest of the class lower, a few off-class
  const own = rng.shuffle([...AGENTS[cls]]);
  own.forEach((ag, i) => { p.agents[ag] = clamp(Math.round(i < 2 ? rng.range(13, 19) : rng.range(5, 13)) + (o.ca > 140 ? 1 : 0), 1, 20); });
  const others = rng.shuffle(ALL_AGENTS.filter((a) => !own.includes(a))).slice(0, role === "flex" ? 5 : 3);
  for (const ag of others) p.agents[ag] = clamp(Math.round(rng.range(3, role === "flex" ? 14 : 11)), 1, 20);
  for (const m of MAP_POOL) p.maps[m] = clamp(Math.round(rng.gauss(o.tier === "tier1" ? 12 : 9, 2.5)), 3, 19);
  p.reputation = clamp(Math.round((designCA(ca) - 70) * 0.75 + rng.gauss(0, 6)), 1, 100);
  seedTraits(p, rng);
  p.caHistory.push({ date: o.date, ca });
  return p;
}

function originStory(rng: Rng, p: Player, age: number): string[] {
  const c = COUNTRIES[p.nationality];
  const start = rng.int(13, 15);
  const lines = [
    `Mulai main serius umur ${start} di server ${c.name}; mencapai rank tertinggi dalam ${rng.int(1, 3)} act.`,
  ];
  if (age >= 17) lines.push(rng.pick([
    `Dua split di Premier bersama tim komunitas lokal sebelum dilirik tim Challengers.`,
    `Dikenal dari turnamen kampus dan open qualifier di ${c.name}.`,
    `Pernah trial di tim akademi, dilepas, lalu bangkit lewat Challengers.`,
    `Streamer kecil dengan klip clutch yang viral; baru setahun main kompetitif.`,
  ]));
  if (p.pa - computeCA(p) > 35) lines.push("Pelatih Challengers-nya menyebut ia cepat belajar, tapi masih mentah secara taktik.");
  return lines;
}

function staffAttrsFor(role: StaffRole): StaffAttr[] {
  switch (role) {
    case "headCoach": return ["taktik", "manManagement", "motivasi", "bacaLawan"];
    case "aimCoach": return ["latihMekanik", "latihMuda", "motivasi"];
    case "tacticalCoach": return ["latihTaktik", "taktik", "meta"];
    case "analyst": return ["analisis", "ketelitian", "meta", "bacaLawan"];
    case "performanceCoach": return ["kebugaran", "cegahCedera"];
    case "psychologist": return ["psikologi", "empati", "manManagement"];
    case "scout": return ["nilaiKemampuan", "nilaiPotensi", "jaringan"];
    case "gm": return ["negosiasi", "jaringan", "manManagement"];
  }
}

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  headCoach: "Head Coach", aimCoach: "Aim Coach", tacticalCoach: "Tactical Coach", analyst: "Analyst",
  performanceCoach: "Performance Coach", psychologist: "Psikolog", scout: "Scout", gm: "General Manager",
};

/** A name that fits the nationality (the generic list only when the country has none). */
function staffName(rng: Rng, nat: string) {
  const c = COUNTRIES[nat];
  return c?.first.length && c.last.length ? `${rng.pick(c.first)} ${rng.pick(c.last)}` : `${rng.pick(STAFF_FIRST)} ${rng.pick(STAFF_LAST)}`;
}

export function makeStaff(rng: Rng, ids: IdGen, role: StaffRole, level: number, region: RegionId, date: string): Staff {
  const nat = rng.weighted(TALENT_MAP[region]);
  const attrs: Staff["attrs"] = {};
  for (const a of staffAttrsFor(role)) attrs[a] = clamp(Math.round(rng.gauss(level, 2.2)), 1, 20);
  const avg = Object.values(attrs).reduce((s, v) => s + (v ?? 0), 0) / Object.values(attrs).length;
  return {
    id: ids.next("s"), name: staffName(rng, nat), nationality: nat, role, attrs,
    birth: birthFor(rng, rng.int(26, 48), date), wage: Math.round((25000 + Math.pow(avg, 2.2) * 120) / 1000) * 1000,
    contractEnd: `${FIRST_SEASON + rng.int(0, 2)}-11-30`, teamId: null, reputation: Math.round(avg * 5),
    scoutFocus: role === "scout" ? region : undefined,
  };
}

function signTo(p: Player, t: Team, rng: Rng, date: string) {
  p.teamId = t.id;
  p.tier = "tier1";
  const wage = Math.round(wageDemand(p, date, t.reputation) * rng.range(0.85, 1.1) / 1000) * 1000;
  const end = `${FIRST_SEASON + rng.int(0, 2)}-11-30`;
  p.contract = { teamId: t.id, wage, start: addDays(date, -rng.int(30, 700)), end, buyout: 0 };
  p.contract.buyout = Math.round(marketValue(p, date) * rng.range(1.4, 2.6) / 5000) * 5000;
  t.playerIds.push(p.id);
}

export interface NewGameOpts { managerName: string; nationality: string; region: RegionId; teamIndex: number; seed?: number; saveName?: string;
  /** tier-2 career (real world): a tier-2 club's id, or a new organisation */
  tier2Team?: string; newOrg?: import("./t2career").NewOrg;
  world?: "asli" | "fiksi" }

/** VCT league teams (tier-2 Challengers clubs excluded). */
export const isVct = (t: Team) => !t.tier;
export const vctTeams = (g: GameState) => Object.values(g.teams).filter(isVct);

export function listTeams(region: RegionId) {
  return TEAM_NAMES[region].map(([name, short, c1, c2], i) => ({ name, short, colors: [c1, c2] as [string, string], index: i, rep: Math.round(7600 - i * 420) }));
}

export interface BuildCtx { rng: Rng; ids: IdGen; used: Set<string>; players: Record<string, Player>; teams: Record<string, Team>;
  staff: Record<string, Staff>; chemistry: Record<string, number>; date: string }

/** One tier-1 team with roster, tactics and staff. rank 0 is the strongest. */
function buildTeam(c: BuildCtx, d: { name: string; short: string; colors: [string, string] }, rank: number, region: RegionId): Team {
  const { rng, ids, used, players, teams, staff, chemistry, date } = c;
  const rep = Math.round(7800 - rank * 430 + rng.gauss(0, 150));
  const teamCA = 162 - rank * 2.6;
  const t: Team = {
    id: ids.next("t"), name: d.name, short: d.short, region: region, colors: d.colors, reputation: rep, partner: true,
    balance: Math.round((5e5 + rep * 150 + rng.gauss(0, 1e5)) / 1000) * 1000, fans: Math.round(rep * 55 + rng.gauss(0, 20000)),
    facilities: clamp(Math.round(rep / 1800), 1, 5), playerIds: [], starters: [], staffIds: [],
    tactics: undefined as unknown as Team["tactics"], aiStyle: rng.pick(["agresif", "hemat", "pengembang"] as const), champPoints: 0,
  };
  teams[t.id] = t;
  const classes: AgentClass[] = ["duelist", "initiator", "controller", "sentinel", rng.pick(["duelist", "initiator", "sentinel"] as AgentClass[])];
  const iglSlot = rng.pick([1, 2, 3]);
  const roster: Player[] = [];
  classes.forEach((cls, si) => {
    const ageP = clamp(Math.round(rng.gauss(22.5, 2.6)), 18, 30);
    const foreign = si === 4 && rng.chance(0.35);
    const nat = foreign ? rng.pick(Object.values(COUNTRIES).filter((c) => c.region !== region)).code : undefined;
    const role = si === iglSlot ? "igl" : rng.weighted(ROLE_BY_CLASS[cls].filter(([r]) => r !== "igl"));
    const p = makePlayer(rng, ids, used, { region: region, ca: Math.round(teamCA + rng.gauss(0, 6)), age: ageP, tier: "tier1", cls,
      role, nationality: nat, date });
    if (foreign) p.residency = COUNTRIES[p.nationality].region;
    roster.push(p);
  });
  // one sub (sixth player)
  const subCls = rng.pick(["duelist", "initiator", "controller", "sentinel"] as AgentClass[]);
  roster.push(makePlayer(rng, ids, used, { region: region, ca: Math.round(teamCA - 12 + rng.gauss(0, 6)), age: rng.int(18, 23), tier: "tier1", cls: subCls,
    role: rng.weighted(ROLE_BY_CLASS[subCls].filter(([r]) => r !== "igl")), date }));
  for (const p of roster) { players[p.id] = p; signTo(p, t, rng, date); }
  t.starters = roster.slice(0, 5).map((p) => p.id);
  t.tactics = defaultTactics(roster.slice(0, 5));
  t.tactics.sliders = randomSliders(rng, t.aiStyle);
  for (let a = 0; a < roster.length; a++) for (let b = a + 1; b < roster.length; b++) {
    chemistry[pairKey(roster[a].id, roster[b].id)] = clamp(Math.round(rng.gauss(58, 12)), 30, 90);
  }
  const lvl = 9 + (11 - rank) * 0.6;
  const roles: StaffRole[] = ["headCoach", "aimCoach", "tacticalCoach", "analyst", "performanceCoach", "scout", "gm"];
  if (rng.chance(0.5 + (11 - rank) * 0.04)) roles.push("psychologist");
  for (const r of roles) {
    const s = makeStaff(rng, ids, r, lvl, region, date);
    s.teamId = t.id; staff[s.id] = s; t.staffIds.push(s.id);
  }
  return t;
}

export function newGame(o: NewGameOpts): GameState {
  const rng = new Rng(o.seed ?? Math.floor(Math.random() * 2 ** 31));
  MAP_POOL.splice(0, MAP_POOL.length, ...DEFAULT_MAP_POOL);
  const ids = new IdGen();
  const used = new Set<string>();
  const date = START_DATE;
  const players: Record<string, Player> = {};
  const teams: Record<string, Team> = {};
  const staff: Record<string, Staff> = {};
  const chemistry: Record<string, number> = {};
  const world = o.world ?? "asli";
  const ctx: BuildCtx = { rng, ids, used, players, teams, staff, chemistry, date };
  let leagueIds: string[];
  let notes: string[] = [];
  if (world === "asli") {
    const rb = buildRealWorld(ctx, o.newOrg || o.tier2Team ? undefined : { region: o.region, index: o.teamIndex });
    leagueIds = rb.league[o.region];
    notes = rb.notes;
  } else {
    const defs = listTeams(o.region);
    // shuffle team strength a little so the order is not just the list order
    const strengthOrder = rng.shuffle(defs.map((d) => d.index));
    leagueIds = defs.map((d, i) => buildTeam(ctx, d, strengthOrder.indexOf(i), o.region).id);
  }
  // Challengers / Premier talent pool and free agents (unsigned; signable)
  for (let i = 0; i < 70; i++) {
    const age = clamp(Math.round(rng.gauss(19.5, 2.4)), 16, 26);
    const ca = Math.round(clamp(rng.gauss(108, 12), 75, 138));
    const pa = age <= 20 ? Math.round(clamp(rng.gauss(128, 20), ca, 195)) : undefined;
    const p = makePlayer(rng, ids, used, { region: o.region, ca: caFromDesign(ca), age, tier: "challengers", pa: pa && caFromDesign(pa), date });
    p.story = originStory(rng, p, age);
    p.club = rng.chance(0.75) ? `Agen bebas (eks Challengers ${COUNTRIES[p.nationality].name})` : "Tanpa tim (Premier)";
    players[p.id] = p;
  }
  // smaller prospect pools in the other regions, so every region has its own open qualifier scene
  for (const r of (["americas", "emea", "pacific", "china"] as RegionId[]).filter((x) => x !== o.region)) {
    for (let i = 0; i < 35; i++) {
      const age = clamp(Math.round(rng.gauss(19, 2)), 16, 25);
      const ca = Math.round(clamp(rng.gauss(102, 12), 72, 135));
      const p = makePlayer(rng, ids, used, { region: r, ca: caFromDesign(ca), age, tier: "challengers", pa: caFromDesign(Math.round(clamp(rng.gauss(125, 16), ca + 4, 192))), date });
      p.story = originStory(rng, p, age);
      p.club = "Tanpa tim (Premier)";
      players[p.id] = p;
    }
  }
  for (let i = 0; i < 14; i++) {
    const otherRegion = i < 8 ? o.region : rng.pick((["americas", "emea", "pacific", "china"] as RegionId[]).filter((r) => r !== o.region));
    const p = makePlayer(rng, ids, used, { region: otherRegion, ca: caFromDesign(Math.round(rng.gauss(134, 9))), age: rng.int(21, 29), tier: "free", date });
    p.story = [`Agen bebas setelah kontrak terakhirnya habis.`];
    p.club = "Agen bebas";
    players[p.id] = p;
  }
  // staff market
  const marketRoles: StaffRole[] = ["headCoach", "aimCoach", "tacticalCoach", "analyst", "performanceCoach", "psychologist", "scout", "scout", "gm"];
  for (let i = 0; i < 27; i++) {
    const s = makeStaff(rng, ids, marketRoles[i % marketRoles.length], rng.range(7, 16), o.region, date);
    staff[s.id] = s;
  }
  const teamIds = leagueIds;
  const userTeamId = teamIds[clamp(o.teamIndex, 0, teamIds.length - 1)];
  const seedOrder = [...teamIds].sort((a, b) => teams[b].reputation - teams[a].reputation);
  const ruleset = world === "asli" ? "2027" : "2026";
  const built = buildSeason(FIRST_SEASON, teamIds, rng, seedOrder, { ruleset });
  const fixtures = built.fixtures;
  const comps = [...thirdPartyComps(FIRST_SEASON, START_DATE), ...built.comps];
  const knowledge: Record<string, number> = {};
  for (const p of Object.values(players)) knowledge[p.id] = p.tier === "tier1" ? 40 : p.tier === "free" ? 30 : p.teamId ? 15 : 8;

  const rank = seedOrder.indexOf(userTeamId);
  const now = new Date().toISOString();
  const g: GameState = {
    version: SAVE_VERSION, saveId: `save-${Date.now().toString(36)}`, saveName: o.saveName || `${o.managerName} · ${teams[userTeamId].name}`,
    createdAt: now, updatedAt: now,
    manager: { name: o.managerName, nationality: o.nationality, reputation: 30, joined: date, style: "Belum terbentuk" },
    date, season: FIRST_SEASON, region: o.region, userTeamId, players, teams, staff, fixtures, comps,
    inbox: [], ledger: [], knowledge, shortlist: [], chemistry, reports: {},
    owner: { trust: 60, targets: ownerTargets(rank), personality: rng.pick(["Sabar", "Ingin hasil instan", "Mengejar untung", "Mengejar gelar"]) },
    rngSeed: rng.seed, idCounter: ids.n, world, ruleset, mapPool: [...DEFAULT_MAP_POOL],
  };
  if (world === "asli") addMsg(g, { from: "Data", kind: "news", subject: "Database 2027 dimuat",
    body: `Tim, pemain, staf, kontrak, reputasi, dan keuangan diambil dari database 2027 (Liquipedia CC-BY-SA 3.0, vlr.gg, Riot GCD). Roster offseason yang belum lengkap diisi otomatis dari tim Challengers di regionnya. ${notes.join(" ")}`.trim() });
  ensureWorldLeagues(g, rng);
  applyHosts(g);
  gprWeekly(g);
  assignHomes(g);
  if (world === "asli" && (o.newOrg || (o.tier2Team && teams[o.tier2Team]?.tier === 2))) {
    const t = o.newOrg ? foundUserOrg(g, rng, o.region, o.newOrg, o.nationality) : teams[o.tier2Team!];
    startTier2(g, rng, t);
  }
  else if (world === "asli") {
    const t = teams[userTeamId];
    const names = fillTier3(g, rng, t, 6, true).map((p) => p.handle);
    if (names.length) addMsg(g, { from: "Asisten manajer", kind: "player", important: true, subject: `${names.length} kursi roster diisi pemain tier 3`,
      body: `Roster ${t.name} belum lengkap, jadi sementara diisi ${names.join(", ")} dengan kontrak satu musim. Levelnya di bawah VCT. Cari pengganti di layar Agen bebas sebelum Kickoff.`, link: "/freeagents" });
  }
  if (world === "asli") { ensureAcademyTeam(g); ensureChallengers(g); ensureYouthTeams(g, rng); }
  seedFreeAgents(g, rng);
  // opening lineups: the best five as a team (an inactive-listed IGL is not left on the bench)
  aiLineups(g, true);
  g.rngSeed = rng.seed;
  return g;
}

/** The other three regions: twelve partner teams each, created on first need (older saves had four guests). */
export function ensureInternationalTeams(g: GameState, rng: Rng) {
  if (g.world === "asli") return;
  const ids = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  const ctx: BuildCtx = { rng, ids, used, players: g.players, teams: g.teams, staff: g.staff, chemistry: g.chemistry, date: g.date };
  for (const r of OTHER_REGIONS(g)) {
    const have = new Set(regionTeams(g, r).map((t) => t.name));
    const defs = listTeams(r);
    const order = have.size ? defs.map((d) => d.index) : rng.shuffle(defs.map((d) => d.index));
    defs.forEach((d, i) => {
      if (have.has(d.name)) return;
      const t = buildTeam(ctx, d, order.indexOf(i), r);
      for (const id of t.playerIds) g.knowledge[id] = 15;
    });
  }
  g.idCounter = ids.n;
}

export const OTHER_REGIONS = (g: GameState) => (["americas", "emea", "pacific", "china"] as RegionId[]).filter((x) => x !== g.region);
export const regionTeams = (g: GameState, r: RegionId) => vctTeams(g).filter((t) => t.region === r);

/** League seasons of the other regions for the current year, built before Kickoff starts. */
export function ensureWorldLeagues(g: GameState, rng: Rng) {
  if (g.date >= `${g.season}-01-14`) return;
  ensureInternationalTeams(g, rng);
  for (const r of OTHER_REGIONS(g)) {
    if (g.comps.some((c) => c.region === r && !c.tier2)) continue;
    const ts = regionTeams(g, r);
    const seed = [...ts].sort((a, b) => b.champPoints - a.champPoints || b.reputation - a.reputation).map((t) => t.id);
    const { comps, fixtures } = buildSeason(g.season, seed, rng, seed, { region: r, events: false, ruleset: g.ruleset });
    g.comps.push(...comps);
    g.fixtures.push(...fixtures);
  }
  g.comps.sort((a, b) => a.start.localeCompare(b.start));
}

/** Teams in the user's league (international guests excluded). */
export const leagueTeams = (g: GameState) => vctTeams(g).filter((t) => t.region === g.region);

export function ownerTargets(rank: number): OwnerTarget[] {
  if (rank <= 2) return [
    { key: "playoff", label: "Lolos playoff di setiap Stage/Cup", level: "wajib", status: "berjalan" },
    { key: "masters", label: "Lolos ke minimal satu Masters", level: "diharapkan", status: "berjalan" },
    { key: "champions", label: "Lolos ke Champions", level: "bonus", status: "berjalan" },
    { key: "profit", label: "Jangan rugi lebih dari $500rb", level: "wajib", status: "berjalan" },
  ];
  if (rank <= 7) return [
    { key: "notLast", label: "Tidak finis terakhir di grup", level: "wajib", status: "berjalan" },
    { key: "playoff", label: "Lolos playoff minimal sekali", level: "diharapkan", status: "berjalan" },
    { key: "masters", label: "Lolos ke Masters", level: "bonus", status: "berjalan" },
    { key: "profit", label: "Jangan rugi lebih dari $500rb", level: "wajib", status: "berjalan" },
  ];
  return [
    { key: "notLast", label: "Tidak finis terakhir di grup", level: "diharapkan", status: "berjalan" },
    { key: "youth", label: "Kembangkan minimal satu pemain muda (≤21) jadi starter", level: "diharapkan", status: "berjalan" },
    { key: "playoff", label: "Lolos playoff", level: "bonus", status: "berjalan" },
    { key: "profit", label: "Jangan rugi lebih dari $300rb", level: "wajib", status: "berjalan" },
  ];
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** The club the user runs right now: none while unemployed (the old club is then run like any AI club). */
export const userClubId = (g: GameState) => (g.unemployed ? "" : g.userTeamId);
