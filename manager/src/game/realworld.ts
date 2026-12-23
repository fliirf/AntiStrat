// The real 2027 world, from the player database built in engine/antistrat/players (Liquipedia, vlr.gg,
// Riot's contract database). manager/scripts/build_realdb.py trims it into data/realdb.json.
// VCT leagues keep twelve teams per region: the 2027 partners first, then the strongest remaining
// organisations. Everyone else is a tier-2 (Challengers) club. Offseason rosters in the database are
// incomplete, so league teams with fewer than five players sign the best tier-2 players of their
// region, and small tier-2 clubs are topped up with unsigned Premier talent.
import { wageMarket } from "./subregions";
import { ALL_AGENTS, ALL_MAPS } from "./data/agents";
import { MAX_TRAITS, traitDef } from "./traits";
import { COUNTRIES } from "./data/countries";
import DB from "./data/realdb.json";
import { computeCA, designCA, marketValue, wageDemand } from "./player";
import CAL from "./data/calibration.json";
import { clamp, type Rng } from "./rng";
import { randomSliders } from "./style";
import { balancedFive } from "./lineup";
import { defaultTactics } from "./tactics";
import type { AgentClass, AttrKey, HiddenKey, Player, RegionId, Staff, StaffAttr, StaffRole, Team, TeamRole } from "./types";
import { ATTR_KEYS, HIDDEN_KEYS } from "./types";
import { ageOn } from "./dates";
import { type BuildCtx, type IdGen, makePlayer, makeStaff, pairKey, staffPotential } from "./world";
import { staffLevel, staffWorth } from "./staffing";

interface DbTeam { id: string; n: string; r: string; sr: string | null; t: number; p26: boolean; p27: boolean; tipe: string | null;
  rep: number; fans: number; fas: number; saldo: number; cc: string | null; city: string | null; fin: number[]; res: string[][]; pl: string[]; st: string[]; lg: Media }
interface DbPlayer { id: string; h: string; fn: string | null; b: string | null; age: number | null; nat: string | null; natn: string | null;
  res: string | null; tm: string; st: string; cls: string; sh: string | null; igl: boolean; rf: number[]; a: number[]; hd: number[];
  ca: number; pa: number; par: number[] | null; ag: Record<string, number>; mp: Record<string, number>; mpe: string[];
  end: string | null; w: number | null; bo: number | null; s: (number | null)[] | null; pm: Record<string, (number | null)[]>;
  pr: string[][]; tr: (string | null)[][]; ph: Media }
type Media = [string, string | null] | null;
interface DbStaff { id: string; n: string; fn: string | null; nat: string | null; natn: string | null; tm: string | null; r?: string | null; last?: string | null; j: string; end: string | null;
  a: (number | null)[] | null; rep: number | null }
interface Db { meta: { dibuat: string; atribusi: string[]; lisensi: string; gambar?: string; snapshot: Record<string, unknown> }; teams: DbTeam[]; players: DbPlayer[]; staff: DbStaff[]; free?: Record<string, string[]> }

const db = DB as unknown as Db;
const CALIBRATED = (CAL as unknown as { players: Record<string, [number[], number, number]> }).players;
export const REAL_META = db.meta;
export const LEAGUE_SIZE = 12;

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
const ROLES: TeamRole[] = ["entry", "lurk", "anchor", "support", "igl", "flex"];

// ---------------------------------------------------------------- countries

const LANG: Record<string, string[]> = {
  BR: ["pt"], PT: ["pt"], ES: ["es"], AR: ["es"], CL: ["es"], MX: ["es"], CO: ["es"], VE: ["es"], CR: ["es"], UY: ["es"], DO: ["es"],
  GT: ["es"], HN: ["es"], PE: ["es"], RU: ["ru"], BY: ["ru"], KZ: ["ru"], KG: ["ru"], UA: ["uk", "ru"], TW: ["zh"], HK: ["zh"],
  CN: ["zh"], DE: ["de"], AT: ["de"], CH: ["de"], SA: ["ar"], AE: ["ar"], EG: ["ar"], MA: ["ar", "fr"], JO: ["ar"], KW: ["ar"],
  DZ: ["ar", "fr"], TN: ["ar", "fr"], IQ: ["ar"], PS: ["ar"], LB: ["ar"], SY: ["ar"], YE: ["ar"], FR: ["fr"], BE: ["fr"],
  PL: ["pl"], TR: ["tr"], IT: ["it"], CZ: ["cs"], SK: ["sk"], LT: ["lt"], LV: ["lv"], EE: ["et"], FI: ["fi"], SE: ["sv"],
  NO: ["no"], DK: ["da"], NL: ["nl"], HU: ["hu"], RO: ["ro"], BG: ["bg"], RS: ["sr"], MK: ["mk"], MD: ["ro"], IL: ["he"], IR: ["fa"],
  KR: ["ko"], JP: ["ja"], TH: ["th"], VN: ["vi"], ID: ["id"], MY: ["ms"], SG: ["en", "zh"], PH: ["tl", "en"], IN: ["hi", "en"],
  PK: ["ur", "en"], BD: ["bn"], MN: ["mn"], KH: ["km"], LA: ["lo"], US: ["en"], CA: ["en"], GB: ["en"], IE: ["en"], AU: ["en"],
};

const flagOf = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

/** Countries from the database that the fictional data set does not have. Runs at import so loaded saves resolve them. */
function registerCountries() {
  const seen = new Map<string, { name: string; regions: Record<string, number> }>();
  const teamRegion = new Map(db.teams.map((t) => [t.id, t.r]));
  for (const p of db.players) {
    if (!p.nat || COUNTRIES[p.nat]) continue;
    const e = seen.get(p.nat) ?? { name: p.natn ?? p.nat, regions: {} };
    const r = p.res ?? teamRegion.get(p.tm) ?? "emea";
    e.regions[r] = (e.regions[r] ?? 0) + 1;
    seen.set(p.nat, e);
  }
  for (const [code, e] of seen) {
    const region = Object.entries(e.regions).sort((a, b) => b[1] - a[1])[0][0] as RegionId;
    COUNTRIES[code] = { code, name: e.name, flag: flagOf(code), region, lang: LANG[code] ?? ["en"], first: [], last: [] };
  }
}
registerCountries();

// ---------------------------------------------------------------- team look

const LOOK: Record<string, [string, string, string]> = {
  "100 Thieves": ["100T", "#e2231a", "#1a1a1a"], "Cloud9": ["C9", "#00aeef", "#ffffff"], "Evil Geniuses": ["EG", "#0a2240", "#ffffff"],
  "FURIA Esports": ["FUR", "#1a1a1a", "#c9a24b"], "KRÜ Esports": ["KRÜ", "#ff2d8a", "#1a1a1a"], "Leviatán": ["LEV", "#5ab3e6", "#0d2a4a"],
  "LOUD": ["LOUD", "#13ff00", "#0b0b0b"], "MIBR": ["MIBR", "#2b5fab", "#ffffff"], "NRG": ["NRG", "#f26b1d", "#111111"],
  "Sentinels": ["SEN", "#ce0037", "#ffffff"], "G2 Esports": ["G2", "#ed1c24", "#ffffff"], "ENVY": ["NV", "#1d4fa1", "#ffffff"],
  "All Gamers": ["AG", "#d81e3a", "#111111"], "Bilibili Gaming": ["BLG", "#00a1d6", "#ffffff"], "EDward Gaming": ["EDG", "#1a1a1a", "#e7c66c"],
  "FunPlus Phoenix": ["FPX", "#e64425", "#111111"], "JD Gaming": ["JDG", "#c8102e", "#ffffff"], "Nova Esports": ["NOVA", "#f7b500", "#111111"],
  "Titan Esports Club": ["TEC", "#2b2b2b", "#e0b04a"], "Trace Esports": ["TE", "#f3c623", "#111111"], "TYLOO": ["TYL", "#e60012", "#111111"],
  "Wolves Esports": ["WOL", "#f39800", "#1a1a1a"], "Dragon Ranger Gaming": ["DRG", "#1e9e5a", "#111111"], "XLG Esports": ["XLG", "#7b3fe4", "#ffffff"],
  "Weibo Gaming": ["WBG", "#e6162d", "#f5d000"], "BBL Esports": ["BBL", "#1a1a1a", "#e2001a"], "Fnatic": ["FNC", "#ff5900", "#1a1a1a"],
  "FUT Esports": ["FUT", "#d71920", "#111111"], "Karmine Corp": ["KC", "#00a3e0", "#0c1b33"], "Natus Vincere": ["NAVI", "#ffee00", "#111111"],
  "Team Heretics": ["TH", "#1a1a1a", "#e3b23c"], "Team Liquid": ["TL", "#0a1d3f", "#ffffff"], "Team Vitality": ["VIT", "#f6e500", "#111111"],
  "GIANTX": ["GX", "#3c2f8f", "#ffffff"], "Gentle Mates": ["M8", "#ff4fa7", "#1a1a1a"], "PCIFIC Esports": ["PCF", "#00b6d6", "#111111"],
  "Eternal Fire": ["EF", "#e55b13", "#1a1a1a"], "ULF Esports": ["ULF", "#c7a64a", "#111111"], "DetonatioN FocusMe": ["DFM", "#1f3a93", "#ffffff"],
  "DRX": ["DRX", "#1a5bd8", "#ffffff"], "Gen.G Esports": ["GEN", "#aa8a00", "#111111"], "Global Esports": ["GE", "#7d2ae8", "#ffffff"],
  "Paper Rex": ["PRX", "#e63a95", "#1a1a1a"], "Rex Regum Qeon": ["RRQ", "#f2a900", "#111111"], "T1": ["T1", "#e2012d", "#111111"],
  "Team Secret": ["TS", "#111111", "#ffffff"], "ZETA DIVISION": ["ZETA", "#111111", "#d4d4d4"], "FULL SENSE": ["FS", "#e3262f", "#111111"],
  "Nongshim RedForce": ["NS", "#d52b1e", "#ffffff"], "VARREL": ["VL", "#17b0a5", "#111111"], "Crazy Raccoon": ["CR", "#e60033", "#111111"],
  "GAM Esports": ["GAM", "#1a1a1a", "#d8b75b"],
};

const PALETTE = ["#d6453d", "#3d7bd6", "#e07a2f", "#1fa2a6", "#8e5bd6", "#2e9d57", "#c43c7a", "#d1a32c", "#4b6fa8", "#a8503b", "#5b8f2e", "#7a7a8c"];

function hash(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

function shortOf(name: string) {
  const words = name.replace(/\b(Team|Esports|E-?Sports|Gaming|Club|Academy|GC)\b/gi, "").trim().split(/[\s.\-_]+/).filter(Boolean);
  if (!words.length) return name.slice(0, 4).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase();
}

// ---------------------------------------------------------------- players

const CLS: AgentClass[] = ["duelist", "initiator", "controller", "sentinel"];

function toPlayer(rng: Rng, d: DbPlayer, teamRegion: RegionId, teamCc: string | null, tier1: boolean, date: string): Player {
  const cls = (CLS.includes(d.cls as AgentClass) ? d.cls : CLS.includes(d.sh as AgentClass) ? d.sh : "initiator") as AgentClass;
  const roles = {} as Record<TeamRole, number>;
  ROLES.forEach((r, i) => { roles[r] = d.rf[i] ?? 8; });
  const primaryRole: TeamRole = d.igl ? "igl" : d.cls === "flex" ? "flex" : ROLES.filter((r) => r !== "igl").sort((a, b) => roles[b] - roles[a])[0];
  // attributes fitted to the player's pro numbers (scripts/calibrate), else the database estimate
  const cal = CALIBRATED[d.id];
  const attrs = {} as Record<AttrKey, number>;
  ATTR_KEYS.forEach((k, i) => { attrs[k] = cal ? cal[0][i] : d.a[i] ?? 10; });
  const hidden = {} as Record<HiddenKey, number>;
  HIDDEN_KEYS.forEach((k, i) => { hidden[k] = d.hd[i] ?? 10; });
  const nat = d.nat && COUNTRIES[d.nat] ? d.nat : teamCc && COUNTRIES[teamCc] ? teamCc : ({ americas: "US", emea: "TR", pacific: "KR", china: "CN" } as const)[teamRegion];
  const age = d.age ?? 21;
  const [first, ...rest] = (d.fn ?? "").split(" ");
  const agents: Record<string, number> = {};
  for (const [a, v] of Object.entries(d.ag)) if (ALL_AGENTS.includes(a)) agents[a] = v;
  const maps: Record<string, number> = {};
  for (const m of ALL_MAPS) maps[m] = d.mp[m] ?? clamp(Math.round(rng.gauss(tier1 ? 12 : 9, 2.5)), 3, 19);
  const p: Player = {
    id: d.id, handle: d.h, firstName: first ?? "", lastName: rest.join(" "), nationality: nat,
    residency: (d.res as RegionId | null) ?? teamRegion, birth: d.b ?? `${2026 - age}-07-01`,
    languages: [...(COUNTRIES[nat]?.lang ?? ["en"])], cls, primaryRole, roles, attrs, hidden, pa: d.pa, agents, maps,
    teamId: null, contract: null, tier: tier1 ? "tier1" : "challengers", morale: rng.int(55, 80), fatigue: rng.int(5, 25),
    reputation: 0, story: [], stats: { maps: 0, rounds: 0, k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0, mapsWon: 0 }, caHistory: [],
  };
  if (!p.languages.includes("en") && (tier1 || rng.chance(0.4))) p.languages.push("en");
  // the database CA uses the same weighting; close the small rounding gap so CA matches exactly
  for (let i = 0; i < 3 && !cal; i++) {
    const diff = (d.ca - computeCA(p)) / 10;
    if (Math.abs(diff) < 0.05) break;
    for (const k of ATTR_KEYS) p.attrs[k] = clamp(p.attrs[k] + diff, 1, 20);
  }
  for (const k of ATTR_KEYS) p.attrs[k] = Math.round(p.attrs[k] * 10) / 10;
  const ca = computeCA(p);
  p.pa = Math.max(ca, cal ? cal[2] : d.pa);
  if (d.ph) p.photo = d.ph;
  if (d.s) p.career = { rating: d.s[0], acs: d.s[1] ?? 0, kast: d.s[2], kpr: d.s[3], dpr: d.s[4], maps: d.s[5] ?? 0 };
  if (Object.keys(d.pm).length) p.mapStats = Object.fromEntries(Object.entries(d.pm).map(([m, v]) => [m, [v[0] ?? 0, v[1] ?? null]]));
  p.honours = d.pr.map(([ev, team, place]) => `${place === "1" ? "Juara" : `Peringkat ${place}`} ${ev.replace(/\//g, " ").replace(/^VCT /, "VCT ")} (${team})`);
  if (d.tr.length) p.traits = d.tr.filter((x) => x[0] && traitDef(x[0])).slice(0, MAX_TRAITS).map(([id]) => ({ id: id!, name: traitDef(id!)!.name }));
  p.reputation = clamp(Math.round((designCA(ca) - 70) * 0.75 + d.pr.length * 4 + rng.gauss(0, 4)), 1, 100);
  p.story = p.honours.slice(0, 3);
  if (!p.story.length) p.story = [tier1 ? "Pemain VCT." : `Pemain Challengers ${COUNTRIES[nat]?.name ?? ""}.`.replace(" .", ".")];
  p.caHistory.push({ date, ca });
  return p;
}

function contractFor(rng: Rng, p: Player, t: Team, d: DbPlayer | null, date: string) {
  const endYear = d?.end ? Number(d.end.slice(0, 4)) - (d.end.slice(5) === "01" ? 1 : 0) : 2027 + rng.int(0, 1);
  // tier-2 contracts are not public: estimates, scaled to the club's local market
  const mk = wageMarket(t);
  const wage = d?.w ? Math.round(d.w * mk / 1000) * 1000 : Math.round(wageDemand(p, date, t.reputation, mk) * rng.range(0.8, 1.05) / 1000) * 1000;
  p.teamId = t.id;
  p.contract = { teamId: t.id, wage: Math.max(t.tier ? Math.round(12000 * mk / 1000) * 1000 : 50000, wage), start: "2026-11-01", end: `${clamp(endYear, 2027, 2031)}-11-30`, buyout: 0 };
  p.contract.buyout = d?.bo ?? Math.round(marketValue(p, date) * rng.range(1.4, 2.4) / 5000) * 5000;
  p.tier = t.tier ? "challengers" : "tier1";
  t.playerIds.push(p.id);
}

// ---------------------------------------------------------------- staff

const STAFF_KEYS: StaffAttr[] = ["taktik", "latihMekanik", "latihTaktik", "latihMuda", "manManagement", "analisis", "motivasi"];

function staffRole(j: string, i: number): StaffRole {
  const s = j.toLowerCase();
  if (s.includes("head coach")) return "headCoach";
  if (s.includes("analyst")) return "analyst";
  if (s.includes("psycholog")) return "psychologist";
  if (s.includes("scout")) return "scout";
  if (/perfor?mance/.test(s)) return "performanceCoach";
  if (s.includes("instructor")) return "aimCoach";
  if (s.includes("coach")) return i % 2 ? "aimCoach" : "tacticalCoach";
  return "gm";
}

// ---------------------------------------------------------------- world

export interface RealBuild { league: Record<RegionId, string[]>; notes: string[] }

/** Real staff: names and jobs from the database, skills estimated from the club's level. Staff without a
 * club go on the free market; with freeOnly only those are added (older saves, migrate.ts). */
export function addRealStaff(rng: Rng, ids: IdGen, teams: Record<string, Team>, staff: Record<string, Staff>, date: string, freeOnly = false) {
  db.staff.forEach((d, i) => {
    const t = d.tm ? teams[d.tm] : undefined;
    if (t && freeOnly) return;
    // no club, or a club that folded in the offseason: on the free market
    const old = t ? undefined : db.teams.find((x) => x.id === d.tm);
    const region = (t?.region ?? old?.r ?? d.r) as RegionId;
    if (!REGIONS.includes(region) || staff[d.id]) return;
    const role = staffRole(d.j, i);
    const lvl = clamp(6 + (t?.reputation ?? old?.rep ?? 1500) / 800, 6, 15);
    const s: Staff = makeStaff(rng, ids, role, lvl, region, date);
    s.id = d.id;
    s.name = d.fn && d.fn.includes(d.n) ? d.fn : d.fn ? `${d.fn.split(" ")[0]} "${d.n}" ${d.fn.split(" ").slice(1).join(" ")}`.trim() : d.n;
    if (d.nat && COUNTRIES[d.nat]) s.nationality = d.nat;
    if (d.end) s.contractEnd = `${clamp(Number(d.end.slice(0, 4)), 2027, 2030)}-11-30`;
    // database ratings (estimates from the coach's record) replace the generated ones the role uses
    if (d.a) STAFF_KEYS.forEach((k, j) => { const v = d.a![j]; if (v != null && (k in s.attrs || role === "headCoach")) s.attrs[k] = clamp(v, 1, 20); });
    if (d.rep != null) s.reputation = clamp(Math.round(d.rep / 100), 1, 100);
    s.wage = staffWorth(s);
    s.pot = staffPotential(rng, staffLevel(s), ageOn(s.birth, date));
    staff[s.id] = s;
    if (t) { s.teamId = t.id; t.staffIds.push(s.id); return; }
    s.contractEnd = s.freeSince = date;
    const last = old?.n ?? d.last;
    if (last) s.past = [`${last} (s.d. ${date.slice(0, 4)})`];
  });
}

/** Teams, players and staff from the database, written into the build context. */
export function buildRealWorld(c: BuildCtx): RealBuild {
  const { rng, players, teams, staff, chemistry, date } = c;
  const dbPlayers = new Map(db.players.map((p) => [p.id, p]));
  const notes: string[] = [];
  for (const p of db.players) c.used.add(p.h);
  // pick the twelve league teams per region
  const league = {} as Record<RegionId, string[]>;
  const tier1 = new Set<string>();
  for (const r of REGIONS) {
    const pool = db.teams.filter((t) => t.r === r);
    const partners = pool.filter((t) => t.p27).sort((a, b) => b.rep - a.rep);
    const rest = pool.filter((t) => !t.p27 && t.pl.length >= 4).sort((a, b) => Number(b.p26) - Number(a.p26) || b.rep - a.rep);
    const ids = [...partners, ...rest].slice(0, LEAGUE_SIZE).map((t) => t.id);
    league[r] = ids;
    ids.forEach((id) => tier1.add(id));
    const extra = ids.filter((id) => !partners.some((t) => t.id === id)).map((id) => db.teams.find((t) => t.id === id)!.n);
    if (extra.length) notes.push(`${r}: ${extra.join(", ")} mengisi slot liga yang belum diumumkan.`);
  }
  // teams
  for (const d of db.teams) {
    const isT1 = tier1.has(d.id);
    const [short, c1, c2] = LOOK[d.n] ?? [shortOf(d.n), PALETTE[hash(d.n) % PALETTE.length], "#f0f0f0"];
    const t: Team = {
      id: d.id, name: d.n, short, region: d.r as RegionId, colors: [c1, c2], reputation: d.rep, partner: d.p27,
      balance: Math.round(d.saldo / 1000) * 1000, fans: d.fans, facilities: clamp(d.fas, 1, 5), playerIds: [], starters: [], staffIds: [],
      tactics: undefined as unknown as Team["tactics"], aiStyle: rng.pick(["agresif", "hemat", "pengembang"] as const), champPoints: 0,
      ...(isT1 ? {} : { tier: 2 as const }),
      ...(d.sr ? { subregion: d.sr } : {}),
      ...(d.cc ? { country: d.cc } : {}),
      ...(d.city ? { city: d.city } : {}),
      ...(d.lg ? { logo: d.lg } : {}),
      ...(d.res.length ? { history: d.res.map(([ev, pl]) => `${pl === "1" ? "Juara" : `#${pl}`} ${ev.replace(/\//g, " ")}`) } : {}),
    };
    teams[t.id] = t;
    for (const pid of d.pl) {
      const dp = dbPlayers.get(pid);
      if (!dp || players[pid]) continue;
      const p = toPlayer(rng, dp, t.region, d.cc, isT1, date);
      players[p.id] = p;
      contractFor(rng, p, t, dp, date);
    }
  }
  // unattached players (the database's "Bebas transfer" pools): on the market, no fee
  const free = new Set<string>();
  for (const [r, ids] of Object.entries(db.free ?? {})) {
    if (!REGIONS.includes(r as RegionId)) continue;
    for (const pid of ids) {
      const dp = dbPlayers.get(pid);
      if (!dp || players[pid]) continue;
      const p = toPlayer(rng, dp, r as RegionId, null, false, date);
      p.tier = "free"; p.club = "Bebas transfer";
      players[p.id] = p;
      free.add(p.id);
    }
  }
  const caMemo = new Map<string, number>();
  const ca = (id: string) => { let v = caMemo.get(id); if (v === undefined) { v = computeCA(players[id]); caMemo.set(id, v); } return v; };
  const sign = (p: Player, to: Team) => {
    const from = p.teamId ? teams[p.teamId] : null;
    if (from) { from.playerIds = from.playerIds.filter((x) => x !== p.id); from.starters = from.starters.filter((x) => x !== p.id); }
    contractFor(rng, p, to, null, date);
    p.story = [...p.story.slice(0, 2), from ? `Pindah dari ${from.name} di offseason 2027.` : "Direkrut dari status bebas transfer di offseason 2027."];
    if (!from) { free.delete(p.id); p.club = undefined; p.tier = "tier1"; }
  };
  // league rosters below six (five starters and a sub): sign the best tier-2 players of the region
  const t1Teams = Object.values(teams).filter((t) => !t.tier).sort((a, b) => b.reputation - a.reputation);
  for (const t of t1Teams) {
    while (t.playerIds.length < 6) {
      let best: Player | null = null;
      // free agents cost no fee, so a club takes one unless a tier-2 player is clearly better
      const score = (p: Player) => ca(p.id) + (free.has(p.id) ? 4 : 0);
      for (const p of Object.values(players)) {
        const ok = p.teamId ? !!teams[p.teamId].tier && teams[p.teamId].region === t.region : free.has(p.id) && p.residency === t.region;
        if (ok && (!best || score(p) > score(best))) best = p;
      }
      if (!best) break;
      sign(best, t);
    }
  }
  // tier-2 clubs: tiny ones fold (players become unsigned), small ones fill up with Premier talent
  for (const t of Object.values(teams)) {
    if (!t.tier) continue;
    if (t.playerIds.length < 3) {
      for (const id of t.playerIds) {
        const p = players[id];
        p.teamId = null; p.contract = null; p.club = `Tanpa tim (eks ${t.name})`;
      }
      delete teams[t.id];
      continue;
    }
    const avg = t.playerIds.reduce((s, id) => s + ca(id), 0) / t.playerIds.length;
    while (t.playerIds.length < 5) {
      const p = makePlayer(rng, c.ids, c.used, { region: t.region, ca: Math.round(clamp(rng.gauss(avg - 6, 6), 70, 150)), age: rng.int(17, 22), tier: "challengers", date });
      p.story = [`Naik dari Premier ${COUNTRIES[p.nationality]?.name ?? ""} ke ${t.name}.`];
      players[p.id] = p;
      contractFor(rng, p, t, null, date);
    }
  }
  // starters, tactics, chemistry
  for (const t of Object.values(teams)) {
    // the club's own listed starters first (a signing's "starter" tag is from his old team), then ability,
    // with an IGL and a controller in the five (lineup.ts)
    const own = (id: string) => (dbPlayers.get(id)?.st === "starter" && dbPlayers.get(id)?.tm === t.id ? 1 : 0);
    const order = [...t.playerIds].sort((a, b) => own(b) - own(a) || ca(b) - ca(a));
    t.starters = balancedFive(t.playerIds.map((id) => players[id]), order);
    t.tactics = defaultTactics(t.starters.map((id) => players[id]));
    t.tactics.sliders = randomSliders(rng, t.aiStyle);
    const ids = t.playerIds;
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) chemistry[pairKey(ids[a], ids[b])] = clamp(Math.round(rng.gauss(62, 10)), 35, 92);
  }
  addRealStaff(rng, c.ids, teams, staff, date);
  // league teams get the backroom staff the database does not list
  const NEED: StaffRole[] = ["headCoach", "aimCoach", "tacticalCoach", "analyst", "performanceCoach", "scout", "gm"];
  for (const t of Object.values(teams)) {
    if (t.tier) continue;
    const have = new Set(t.staffIds.map((id) => staff[id].role));
    for (const r of NEED) if (!have.has(r)) {
      const s = makeStaff(rng, c.ids, r, clamp(7 + t.reputation / 900, 7, 15), t.region, date);
      s.teamId = t.id; staff[s.id] = s; t.staffIds.push(s.id);
    }
  }
  return { league, notes };
}

/** Teams a new manager can pick in a region: the league, strongest first. */
/** Tier-2 clubs of a region a career can start at (not in the league, a roster of four or more). */
export function realTier2Teams(region: RegionId, n = 40) {
  const league = new Set(realLeagueTeams(region).map((t) => t.id));
  return db.teams.filter((t) => t.r === region && !league.has(t.id) && t.pl.length >= 4 && !/\bAcadem(y|ia|ie)\b/i.test(t.n))
    .sort((a, b) => b.rep - a.rep).slice(0, n).map((t) => {
      const [short, c1, c2] = LOOK[t.n] ?? [shortOf(t.n), PALETTE[hash(t.n) % PALETTE.length], "#f0f0f0"];
      return { name: t.n, short, colors: [c1, c2] as [string, string], rep: t.rep, id: t.id, sub: t.sr ?? "", players: t.pl.length };
    });
}

export function realLeagueTeams(region: RegionId) {
  const pool = db.teams.filter((t) => t.r === region);
  const partners = pool.filter((t) => t.p27).sort((a, b) => b.rep - a.rep);
  const rest = pool.filter((t) => !t.p27 && t.pl.length >= 4).sort((a, b) => Number(b.p26) - Number(a.p26) || b.rep - a.rep);
  return [...partners, ...rest].slice(0, LEAGUE_SIZE).map((t, i) => {
    const [short, c1, c2] = LOOK[t.n] ?? [shortOf(t.n), PALETTE[hash(t.n) % PALETTE.length], "#f0f0f0"];
    return { name: t.n, short, colors: [c1, c2] as [string, string], index: i, rep: t.rep, partner: t.p27, id: t.id };
  });
}
