// Youth academy and its Challengers side (GDD "Akademi & regen"). Unsigned teenagers can join the
// academy; they train with the first-team coaches at lower attention, play a monthly Challengers
// block that gives them minutes, and can be promoted to the main roster from age 18. Each new season
// brings an intake of regens whose quality depends on the academy level.
import { addXp, LEVEL } from "./growth";
import { ageOn } from "./dates";
import { COUNTRIES, TALENT_MAP } from "./data/countries";
import { countryHome, isImport, teamHome } from "./subregions";
import { addMsg, ledger } from "./inbox";
import { caFromDesign, computeCA, designCA } from "./player";
import { clamp, Rng, sigmoid } from "./rng";
import { MAX_ROSTER, MIN_WAGE, signPlayer, transferWindowOpen } from "./transfers";
import type { GameState, Player, Team } from "./types";
import { defaultTactics } from "./tactics";
import { IdGen, makePlayer } from "./world";

type AcademyState = NonNullable<GameState["academy"]>;

export const academy = (g: GameState): AcademyState => (g.academy ??= { level: 1, season: { w: 0, l: 0 } });
export const academyPlayers = (g: GameState) => Object.values(g.players).filter((p) => p.academyOf === g.userTeamId);
export const capacity = (g: GameState) => 4 + academy(g).level * 2;
export const upgradeCost = (level: number) => (level === 1 ? 150000 : level === 2 ? 300000 : 0);
export const monthlyCost = (g: GameState) => academy(g).level * 8000 + academyPlayers(g).length * 1500;
export const academyAttention = (g: GameState) => 0.45 + academy(g).level * 0.1;

/**
 * The academy's Challengers side. In the real world (with tier 2) the academy is a club of its own:
 * "<Team> Academy", tier 2, in the parent's subregional Challengers league, never promotable. Academy
 * players carry teamId = this side (still marked academyOf) so they play real Challengers series.
 */
export const academyTeamId = (g: GameState) => `${g.userTeamId}__academy`;
export const academyTeam = (g: GameState): Team | undefined => g.teams[academyTeamId(g)];

/** VCT 2027: Riot ended academy rosters (one active roster per organisation, Game Changers excepted),
 * so the academy is a youth programme without a competitive side. Its players get minutes from
 * internal scrims and community/third-party cups, or on loan at a tier-2 club. */
export const academyBanned = (g: GameState) => g.world === "asli" && g.ruleset === "2027";

/** Players of the academy who are not out on loan. */
const atAcademy = (g: GameState) => academyPlayers(g).filter((p) => !p.loan);

/** Import count of the academy: same rule as the first team (home sub-region in 2027, region before). */
export function academyImports(g: GameState, list = academyPlayers(g)) {
  const parent = g.teams[g.userTeamId];
  return parent ? list.filter((p) => isImport(g, p, parent)).length : 0;
}

/** A nationality from the parent club's home (sub-region in 2027, region otherwise). */
function homeNationality(g: GameState, rng: Rng, parent: Team): string {
  const home = teamHome(parent);
  const w = new Map(TALENT_MAP[parent.region]);
  const pool = Object.keys(COUNTRIES).filter((c) => COUNTRIES[c].region === parent.region
    && (!(g.world === "asli" && g.ruleset === "2027") || countryHome(c, parent.region) === home));
  if (!pool.length) return rng.weighted(TALENT_MAP[parent.region]);
  return rng.weighted(pool.map((c) => [c, w.get(c) ?? 0.02] as [string, number]));
}

export function ensureAcademyTeam(g: GameState): Team | undefined {
  const parent = g.teams[g.userTeamId];
  if (academyBanned(g)) { disbandAcademySide(g); return undefined; }
  // a tier-2 club has no academy side of its own
  if (g.world !== "asli" || g.unemployed || parent?.tier === 2) return academyTeam(g);
  let t = academyTeam(g);
  if (!t) {
    t = {
      id: academyTeamId(g), name: `${parent.name} Academy`, short: `${parent.short}A`.slice(0, 5), region: parent.region,
      colors: parent.colors, reputation: Math.round(Math.max(900, parent.reputation * 0.15)), partner: false, balance: 0, fans: Math.round(parent.fans * 0.05),
      facilities: parent.facilities, playerIds: [], starters: [], staffIds: [], tactics: defaultTactics([]), aiStyle: "pengembang", champPoints: 0,
      country: parent.country, tier: 2, academyOf: parent.id,
      ...(parent.subregion ? { subregion: parent.subregion } : {}), ...(parent.logo ? { logo: parent.logo } : {}),
    } as Team;
    g.teams[t.id] = t;
  }
  syncAcademyTeam(g);
  return t;
}

/** 2027: the academy side stops existing as a team; its players stay in the programme. */
function disbandAcademySide(g: GameState) {
  const t = academyTeam(g);
  if (!t || t.defunct) return;
  for (const id of t.playerIds) { const p = g.players[id]; if (p && p.teamId === t.id) p.teamId = null; }
  t.playerIds = []; t.starters = []; t.defunct = g.date;
  if (g.challengers) for (const lg of g.challengers.leagues) lg.teams = lg.teams.filter((id) => id !== t.id);
}

/** Academy roster = players marked academyOf the user team; starters = the five best. */
export function syncAcademyTeam(g: GameState) {
  const t = academyTeam(g);
  if (!t || t.defunct) return;
  const squad = academyPlayers(g).sort((a, b) => computeCA(b) - computeCA(a));
  for (const p of squad) p.teamId = t.id;
  // anyone who left the academy is no longer on the side
  for (const id of t.playerIds) { const p = g.players[id]; if (p && p.teamId === t.id && p.academyOf !== g.userTeamId) p.teamId = null; }
  t.playerIds = squad.map((p) => p.id);
  t.starters = squad.slice(0, 5).map((p) => p.id);
  t.tactics = defaultTactics(t.starters.map((id) => g.players[id]));
}

/** Unsigned teenagers the user could bring into the academy. */
export const academyCandidates = (g: GameState) => Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && ageOn(p.birth, g.date) <= 20);

export function joinAcademy(g: GameState, p: Player): string {
  if (p.teamId || p.academyOf) return "Pemain ini tidak tersedia.";
  if (academyPlayers(g).length >= capacity(g)) return `Akademi penuh (${capacity(g)} pemain). Tingkatkan level untuk menambah kapasitas.`;
  if (designCA(computeCA(p)) >= 140) return `${p.handle} merasa sudah siap untuk kontrak tim utama, bukan akademi.`;
  const parent = g.teams[g.userTeamId];
  if (parent && isImport(g, p, parent)) {
    const list = academyPlayers(g), imp = academyImports(g, list) + 1, home = list.length + 1 - imp;
    if (imp > 2 || imp >= home + (list.length ? 0 : 1))
      return `Akademi harus mayoritas pemain lokal (${teamHome(parent)}). Sekarang ${home} lokal, ${imp - 1} impor: rekrut pemain lokal dulu.`;
  }
  p.academyOf = g.userTeamId;
  p.club = `${g.teams[g.userTeamId].short} Academy`;
  g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 25, 0, 95);
  syncAcademyTeam(g);
  return `${p.handle} bergabung dengan akademi.`;
}

export function releaseFromAcademy(g: GameState, p: Player) {
  p.academyOf = undefined;
  if (p.teamId === academyTeamId(g)) p.teamId = null;
  p.club = "Tanpa tim (Premier)";
  syncAcademyTeam(g);
}

export function promote(g: GameState, rng: Rng, p: Player): string {
  const t = g.teams[g.userTeamId];
  if (p.loan) return `${p.handle} sedang dipinjamkan sampai ${p.loan.until}.`;
  if (ageOn(p.birth, g.date) < 18) return "Umur minimal 18 untuk tim utama di liga partner.";
  if (t.playerIds.length >= MAX_ROSTER) return "Roster tim utama sudah penuh.";
  const w = transferWindowOpen(g);
  if (!w.open) return w.reason!;
  p.academyOf = undefined;
  syncAcademyTeam(g);
  if (p.teamId === academyTeamId(g)) p.teamId = null;
  signPlayer(g, rng, p, t, 0, { wage: MIN_WAGE, years: 3, signingBonus: 0, buyout: 500000, starter: false, streaming: false });
  addMsg(g, { from: "Akademi", kind: "player", subject: `${p.handle} naik ke tim utama`, body: `Kontrak 3 musim dengan gaji minimum liga. Dari akademi ke panggung VCT.`, link: `/player/${p.id}` });
  return `${p.handle} dipromosikan.`;
}

export function upgradeAcademy(g: GameState): string {
  const a = academy(g);
  const cost = upgradeCost(a.level);
  const t = g.teams[g.userTeamId];
  if (!cost) return "Akademi sudah level maksimum.";
  if (t.balance < cost) return "Saldo tidak cukup.";
  t.balance -= cost;
  ledger(g, "Akademi", -cost, `Upgrade ke level ${a.level + 1}`);
  a.level++;
  return `Akademi naik ke level ${a.level}.`;
}

/** Monthly: running costs and a block of four Challengers matches. */
export function academyMonthly(g: GameState, rng: Rng) {
  const a = academy(g);
  const t = g.teams[g.userTeamId];
  const cost = monthlyCost(g);
  t.balance -= cost;
  ledger(g, "Akademi", -cost, "Operasional dan uang saku pemain akademi");
  const squad = academyPlayers(g).sort((x, y) => computeCA(y) - computeCA(x));
  const side = academyTeam(g);
  const lg = side && g.challengers?.leagues.find((l) => l.teams.includes(side.id));
  if (side && lg) {
    // real Challengers results of last month (series are played in challengers.ts)
    const from = new Date(`${g.date}T00:00:00Z`); from.setUTCMonth(from.getUTCMonth() - 1);
    const since = from.toISOString().slice(0, 10);
    const ss = lg.series.filter((x) => x.winner && x.date >= since && x.date < g.date && (x.a === side.id || x.b === side.id));
    const w = ss.filter((x) => x.winner === side.id).length;
    const all = lg.series.filter((x) => x.winner && (x.a === side.id || x.b === side.id));
    a.season = { w: all.filter((x) => x.winner === side.id).length, l: all.filter((x) => x.winner !== side.id).length };
    a.lastMonth = ss.length ? `Challengers ${lg.name} bulan ini: ${w}-${ss.length - w}.${squad.length < 5 ? " Skuad kurang dari 5, main dengan pemain pinjaman Premier." : ""}` : `Tidak ada jadwal Challengers ${lg.name} bulan ini.`;
    if (ss.length >= 3 && w === ss.length) addMsg(g, { from: "Akademi", kind: "staff", subject: `Akademi menyapu bersih Challengers bulan ini`, body: `${side.name} menang ${w}-0 di ${lg.name}. Cek siapa yang siap naik ke tim utama.`, link: "/academy" });
    return;
  }
  if (academyBanned(g)) {
    // no VCT side in 2027: scrims against tier-2 clubs and community / third-party cups (Premier, LAN cafés)
    const home = atAcademy(g).sort((x, y) => computeCA(y) - computeCA(x));
    const out = academyPlayers(g).filter((p) => p.loan).length;
    if (home.length < 5) { a.lastMonth = `Kurang dari 5 pemain di akademi: hanya latihan dan ranked.${out ? ` ${out} pemain sedang dipinjamkan.` : ""}`; return; }
    const top = home.slice(0, 5);
    const str = top.reduce((s, p) => s + computeCA(p), 0) / 5;
    let w = 0;
    for (let i = 0; i < 4; i++) if (rng.chance(sigmoid((str - (caFromDesign(106) + rng.gauss(0, 8))) / 7))) w++;
    a.season.w += w; a.season.l += 4 - w;
    // scrims and community cups give less than real competitive minutes
    for (const p of home) { p.fatigue = clamp(p.fatigue + 3, 0, 100); addXp(p, top.includes(p) ? 5 : 2, LEVEL.challengers); }
    const star = rng.pick(top);
    a.lastMonth = `Scrim & turnamen komunitas bulan ini: ${w}-${4 - w}.${w >= 3 ? ` ${star.handle} menonjol.` : ""}${out ? ` ${out} pemain dipinjamkan ke klub tier 2.` : ""}`;
    return;
  }
  if (squad.length < 5) { a.lastMonth = "Kurang dari 5 pemain: tim Challengers tidak bisa bertanding."; return; }
  const top = squad.slice(0, 5);
  const str = top.reduce((s, p) => s + computeCA(p), 0) / 5;
  let w = 0;
  for (let i = 0; i < 4; i++) if (rng.chance(sigmoid((str - (106 + rng.gauss(0, 8))) / 7))) w++;
  a.season.w += w; a.season.l += 4 - w;
  for (const p of top) { p.morale = clamp(p.morale + (w >= 3 ? 3 : w <= 1 ? -2 : 0), 0, 100); p.fatigue = clamp(p.fatigue + 4, 0, 100); addXp(p, 8, LEVEL.challengers); }
  const star = rng.pick(top);
  a.lastMonth = `Challengers bulan ini: ${w}-${4 - w}. ${w >= 3 ? `${star.handle} menonjol.` : ""}`.trim();
  if (w === 4) addMsg(g, { from: "Akademi", kind: "staff", subject: `Akademi menyapu bersih Challengers bulan ini`, body: `${star.handle} jadi bintang. Pertimbangkan promosi ke tim utama.`, link: "/academy" });
}

/** Season start: intake of regens straight into the academy. */
export function academyIntake(g: GameState, rng: Rng) {
  const a = academy(g);
  a.season = { w: 0, l: 0 };
  const slots = Math.min(1 + a.level, capacity(g) - academyPlayers(g).length);
  if (slots <= 0) return;
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  const names: string[] = [];
  const parent = g.teams[g.userTeamId];
  let imp = academyImports(g), home = academyPlayers(g).length - imp;
  for (let i = 0; i < slots; i++) {
    const ca = Math.round(clamp(rng.gauss(88 + a.level * 4, 8), 65, 118));
    // intake is scouted at home: mostly local, an outsider only while locals stay a clear majority
    const outsider = imp < 2 && imp + 1 < home && rng.chance(0.2);
    const nationality = outsider ? rng.weighted(TALENT_MAP[parent.region]) : homeNationality(g, rng, parent);
    const p = makePlayer(rng, gen, used, { region: g.region, nationality, ca: caFromDesign(ca), age: rng.int(16, 17), tier: "challengers", date: g.date,
      pa: caFromDesign(Math.round(clamp(rng.gauss(120 + a.level * 8, 20), ca + 10, 195))) });
    if (isImport(g, p, parent)) imp++; else home++;
    p.story = [`Lulus seleksi akademi ${g.teams[g.userTeamId].short} dari ${COUNTRIES[p.nationality].name}.`];
    p.academyOf = g.userTeamId;
    p.club = `${g.teams[g.userTeamId].short} Academy`;
    g.players[p.id] = p;
    g.knowledge[p.id] = 45;
    names.push(p.handle);
  }
  g.idCounter = gen.n;
  syncAcademyTeam(g);
  addMsg(g, { from: "Akademi", kind: "staff", important: true, subject: `Intake akademi: ${names.length} pemain baru`, body: `${names.join(", ")} bergabung lewat seleksi musim ini.`, link: "/academy" });
}
