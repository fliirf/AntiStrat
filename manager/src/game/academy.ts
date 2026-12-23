// Youth academy (GDD "Akademi & regen"). Optional: a club pays to open one (OPEN_COST) and then a
// monthly running cost. Unsigned teenagers can join; they train with the first-team coaches at lower
// attention and can be promoted to the main roster from age 18. Each new season brings an intake of
// regens, mostly from the club's home sub-region. In VCT 2027 the academy side plays the Youth & Campus
// circuit (youth.ts), not the Opens, unless Riot grants an exception to enter it as a separate team.
import { onYouthSide } from "./freeagents";
import { addXp, LEVEL } from "./growth";
import { ageOn } from "./dates";
import { COUNTRIES, TALENT_MAP } from "./data/countries";
import { countryHome, isImport, teamHome } from "./subregions";
import { addMsg, ledger } from "./inbox";
import { caFromDesign, computeCA, designCA } from "./player";
import { clamp, Rng, sigmoid } from "./rng";
import { MAX_ROSTER, minWage, refillStarters, signPlayer, transferWindowOpen } from "./transfers";
import type { GameState, Player, Team } from "./types";
import { defaultTactics } from "./tactics";
import { IdGen, makePlayer } from "./world";

type AcademyState = NonNullable<GameState["academy"]>;

export const academy = (g: GameState): AcademyState => (g.academy ??= { level: 1, season: { w: 0, l: 0 } });
export const academyOpen = (g: GameState) => !!g.academy?.open;
export const OPEN_COST = 150000;
export const EXC_FEE = 15000;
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

/** VCT 2027: Riot ended academy rosters in official play (one VCT team per owner, Game Changers
 * excepted), so the side plays the Youth & Campus circuit unless it holds an Opens exception. */
export const academyBanned = (g: GameState) => g.world === "asli" && g.ruleset === "2027";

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
  if (g.world !== "asli" || g.unemployed || !parent || !academyOpen(g)) return academyTeam(g);
  let t = academyTeam(g);
  if (t?.defunct) { t.defunct = undefined; t.tier = 2; }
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

/** Open the academy: a one-off set-up cost, then the monthly running cost. */
export function openAcademy(g: GameState, rng: Rng): string {
  const t = g.teams[g.userTeamId];
  if (academyOpen(g)) return "Akademi sudah buka.";
  if (t.balance < OPEN_COST) return `Butuh ${OPEN_COST.toLocaleString("id-ID")} dolar untuk membuka akademi.`;
  t.balance -= OPEN_COST;
  ledger(g, "Akademi", -OPEN_COST, "Membuka akademi (fasilitas, pelatih, scouting lokal)");
  const a = academy(g);
  a.open = true;
  ensureAcademyTeam(g);
  academyIntake(g, rng, true);
  return "Akademi dibuka. Angkatan pertama sudah masuk.";
}

/** Close the academy: players leave, the side folds, the running cost stops. */
export function closeAcademy(g: GameState): string {
  if (!academyOpen(g)) return "Akademi sudah tutup.";
  for (const p of academyPlayers(g)) {
    const cur = p.teamId ? g.teams[p.teamId] : null;
    if (cur && !p.loan) { cur.playerIds = cur.playerIds.filter((id) => id !== p.id); cur.starters = cur.starters.filter((id) => id !== p.id); }
    p.academyOf = undefined;
    if (!p.loan) { p.teamId = null; p.club = "Tanpa tim (eks akademi)"; }
  }
  const side = academyTeam(g);
  if (side) { side.playerIds = side.playerIds.filter((id) => g.players[id]?.teamId === side.id); side.starters = []; side.defunct = g.date; side.tier = 3; }
  g.academy = { ...academy(g), open: false, exc: undefined };
  return "Akademi ditutup.";
}

/** Riot's exception (VCT Global Policies 2027, Art. 15-18): an owner controls one VCT team, so the
 * academy may enter the Opens only as a separate team, case by case (Art. 17). It needs its own name
 * without the parent's brand (Art. 40, 43) and its own coach (Art. 116), and the club gives up
 * operational control of it (Art. 19-20): the academy coach runs it alone. */
export function opensNameProblem(g: GameState, name: string): string | null {
  const n = name.trim();
  if (n.length < 3 || n.length > 28) return "Nama 3-28 karakter.";
  const parent = g.teams[g.userTeamId];
  const words = (x: string) => x.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !["esports", "gaming", "team", "club", "the"].includes(w));
  const brand = new Set([...words(parent.name), parent.short.toLowerCase()]);
  if (words(n).some((w) => brand.has(w)) || n.toLowerCase().includes(parent.short.toLowerCase())) return `Nama tidak boleh memakai brand ${parent.name} (Art. 40 dan 43).`;
  if (/\bAcadem(y|ia|ie)\b|\bjunior|\byouth/i.test(n)) return "Nama tidak boleh menandakan tim akademi atau tim kedua.";
  if (Object.values(g.teams).some((t) => t.name.toLowerCase() === n.toLowerCase())) return "Nama sudah dipakai tim lain.";
  return null;
}

export function requestOpensException(g: GameState, name: string): string {
  const a = academy(g), side = academyTeam(g), parent = g.teams[g.userTeamId];
  if (!academyOpen(g) || !side) return "Buka akademi dulu.";
  if (a.exc) return "Permohonan sebelumnya masih diproses Riot.";
  if (side.opensExcUntil && g.date <= side.opensExcUntil) return `Pengecualian masih berlaku sampai ${side.opensExcUntil}.`;
  const bad = opensNameProblem(g, name);
  if (bad) return bad;
  const ready = side.playerIds.map((id) => g.players[id]).filter((p) => p && !p.loan && ageOn(p.birth, g.date) >= 16);
  if (ready.length < 5) return "Butuh minimal 5 pemain akademi umur 16+ yang tidak sedang dipinjamkan.";
  if (parent.balance < EXC_FEE) return "Saldo tidak cukup untuk biaya administrasi dan legal.";
  parent.balance -= EXC_FEE;
  ledger(g, "Akademi", -EXC_FEE, "Permohonan pengecualian Riot (legal & administrasi)");
  const d = new Date(`${g.date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 14);
  a.exc = { name: name.trim(), decide: d.toISOString().slice(0, 10) };
  return `Permohonan dikirim ke Riot. Keputusan sekitar ${a.exc.decide}.`;
}

/** Daily: Riot answers a pending exception request. */
export function academyDaily(g: GameState, rng: Rng) {
  const a = g.academy, side = academyTeam(g);
  if (!a?.exc || g.date < a.exc.decide) return;
  const { name } = a.exc;
  a.exc = undefined;
  if (!side || side.defunct) return;
  const parent = g.teams[g.userTeamId];
  // case by case: a partner's second team in the same Opens is a harder sell
  if (!rng.chance(parent.partner ? 0.45 : 0.65)) {
    addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: "Pengecualian akademi ditolak",
      body: `Riot menolak pendaftaran ${name} sebagai tim terpisah (Art. 15: satu pemilik satu tim VCT). Akademi tetap main di sirkuit Youth & Campus. Kamu bisa mengajukan lagi nanti.`, link: "/academy" });
    return;
  }
  const until = new Date(`${g.date}T00:00:00Z`); until.setUTCFullYear(until.getUTCFullYear() + 1);
  side.name = name;
  side.short = name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 4) || name.slice(0, 3).toUpperCase();
  side.logo = undefined;
  side.opensExcUntil = until.toISOString().slice(0, 10);
  for (const id of side.playerIds) { const p = g.players[id]; if (p) p.club = name; }
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${name} boleh ikut Opens`,
    body: `Riot memberi pengecualian (Art. 17) sampai ${side.opensExcUntil}. Syaratnya: nama dan brand terpisah dari ${parent.name}, pelatih sendiri, dan klub tidak mengatur tim ini (Art. 19-20): pelatih akademi yang memilih lineup dan menjalankan pertandingan. ${name} masuk Open Qualifier berikutnya di subregionnya, dan bisa saja bertemu tim utama kita.`, link: "/academy" });
}

/** Academy roster = players marked academyOf the user team; starters = the five best. */
export function syncAcademyTeam(g: GameState) {
  const t = academyTeam(g);
  if (!t || t.defunct) return;
  // players out on loan sit on the borrowing club's roster
  const squad = academyPlayers(g).filter((p) => !p.loan).sort((a, b) => computeCA(b) - computeCA(a));
  for (const p of squad) p.teamId = t.id;
  // anyone who left the academy is no longer on the side
  for (const id of t.playerIds) { const p = g.players[id]; if (p && p.teamId === t.id && (p.academyOf !== g.userTeamId || p.loan)) p.teamId = null; }
  t.playerIds = squad.map((p) => p.id);
  t.starters = squad.slice(0, 5).map((p) => p.id);
  t.tactics = defaultTactics(t.starters.map((id) => g.players[id]));
}

/** Unsigned teenagers and youth-side players the user could bring into the academy. */
export const academyCandidates = (g: GameState) => Object.values(g.players).filter((p) => (!p.teamId || onYouthSide(g, p)) && !p.academyOf && !p.inactiveUntil && ageOn(p.birth, g.date) <= 20);

export function joinAcademy(g: GameState, p: Player): string {
  if (!academyOpen(g)) return "Klub belum punya akademi.";
  if ((p.teamId && !onYouthSide(g, p)) || p.academyOf) return "Pemain ini tidak tersedia.";
  if (academyPlayers(g).length >= capacity(g)) return `Akademi penuh (${capacity(g)} pemain). Tingkatkan level untuk menambah kapasitas.`;
  if (designCA(computeCA(p)) >= 140) return `${p.handle} merasa sudah siap untuk kontrak tim utama, bukan akademi.`;
  const parent = g.teams[g.userTeamId];
  if (parent && isImport(g, p, parent)) {
    const list = academyPlayers(g), imp = academyImports(g, list) + 1, home = list.length + 1 - imp;
    if (imp > 2 || imp >= home + (list.length ? 0 : 1))
      return `Akademi harus mayoritas pemain lokal (${teamHome(parent)}). Sekarang ${home} lokal, ${imp - 1} impor: rekrut pemain lokal dulu.`;
  }
  const from = p.teamId ? g.teams[p.teamId] : null;
  if (from) {
    from.playerIds = from.playerIds.filter((id) => id !== p.id);
    from.starters = from.starters.filter((id) => id !== p.id);
    p.teamId = null;
    refillStarters(g, from);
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
  signPlayer(g, rng, p, t, 0, { wage: minWage(t), years: 3, signingBonus: 0, buyout: 500000, starter: false, streaming: false });
  addMsg(g, { from: "Akademi", kind: "player", subject: `${p.handle} naik ke tim utama`, body: `Kontrak 3 musim dengan gaji minimum. Dari akademi ke tim utama.`, link: `/player/${p.id}` });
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
  if (!academyOpen(g)) return;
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
    // 2027: the side plays the Youth & Campus circuit (youth.ts), or the Opens with an exception;
    // between events it scrims tier-2 clubs, which gives less than competitive minutes
    const home = academyPlayers(g).filter((p) => !p.loan);
    const out = academyPlayers(g).length - home.length;
    for (const p of home) { p.fatigue = clamp(p.fatigue + 2, 0, 100); addXp(p, side?.starters.includes(p.id) ? 3 : 2, LEVEL.challengers); }
    const from = new Date(`${g.date}T00:00:00Z`); from.setUTCMonth(from.getUTCMonth() - 1);
    const since = from.toISOString().slice(0, 10), seasonStart = `${g.season - 1}-11-01`;
    const mine = (f: GameState["fixtures"][number]) => !!side && !!f.result && (f.home === side.id || f.away === side.id);
    const played = g.fixtures.filter((f) => mine(f) && f.date >= seasonStart);
    a.season = { w: played.filter((f) => f.result!.winner === side!.id).length, l: played.filter((f) => f.result!.winner !== side!.id).length };
    const month = played.filter((f) => f.date >= since && f.date < g.date);
    const w = month.filter((f) => f.result!.winner === side!.id).length;
    const tail = `${home.length < 5 ? " Skuad kurang dari 5 pemain." : ""}${out ? ` ${out} pemain dipinjamkan ke klub tier 2.` : ""}`;
    a.lastMonth = month.length ? `Bulan ini ${w}-${month.length - w} di turnamen (Youth & Campus${side?.opensExcUntil ? " / Opens" : ""}).${tail}` : `Tidak ada turnamen bulan ini: scrim melawan klub tier 2.${tail}`;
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
export function academyIntake(g: GameState, rng: Rng, first = false) {
  if (!academyOpen(g)) return;
  const a = academy(g);
  if (!first) a.season = { w: 0, l: 0 };
  const slots = Math.min(1 + a.level, capacity(g) - academyPlayers(g).length);
  if (slots <= 0) return;
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  const names: string[] = [];
  const parent = g.teams[g.userTeamId];
  let imp = academyImports(g), home = academyPlayers(g).length - imp;
  // youth titles make the academy a draw for the best local teenagers (youth.ts)
  const pr = a.prestige ?? 0;
  for (let i = 0; i < slots; i++) {
    const ca = Math.round(clamp(rng.gauss(88 + a.level * 4 + pr * 0.6, 8), 65, 118 + pr));
    // intake is scouted at home: mostly local, an outsider only while locals stay a clear majority
    const outsider = imp < 2 && imp + 1 < home && rng.chance(0.2);
    const nationality = outsider ? rng.weighted(TALENT_MAP[parent.region]) : homeNationality(g, rng, parent);
    const p = makePlayer(rng, gen, used, { region: g.region, nationality, ca: caFromDesign(ca), age: rng.int(16, 17), tier: "challengers", date: g.date,
      pa: caFromDesign(Math.round(clamp(rng.gauss(120 + a.level * 8 + pr * 1.5, 20), ca + 10, 195))) });
    if (isImport(g, p, parent)) imp++; else home++;
    p.story = [`Lulus seleksi akademi ${g.teams[g.userTeamId].short} dari ${COUNTRIES[p.nationality].name}.`];
    p.academyOf = g.userTeamId;
    p.club = `${g.teams[g.userTeamId].short} Academy`;
    g.players[p.id] = p;
    g.knowledge[p.id] = 45;
    names.push(p.handle);
  }
  if (!first) a.prestige = Math.floor(pr / 2);
  g.idCounter = gen.n;
  syncAcademyTeam(g);
  addMsg(g, { from: "Akademi", kind: "staff", important: true, subject: `Intake akademi: ${names.length} pemain baru`, body: `${names.join(", ")} bergabung lewat seleksi musim ini.`, link: "/academy" });
}
