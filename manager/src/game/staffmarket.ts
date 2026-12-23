// The staff market. A few hundred free staff in every region, from VCT-class names to cheap beginners,
// next to the real staff in the database: those without a club are free, the rest can be bought out of
// their contract. Each month new names enter, some of the long-term unemployed leave the scene, and
// staff improve or lose their name. A tier-3 club can hire tier-3 staff at once (staffing.ts).
import { COUNTRIES, TALENT_MAP } from "./data/countries";
import { ageOn, daysBetween } from "./dates";
import { addMsg } from "./inbox";
import { clamp, Rng } from "./rng";
import { contractEndIn, isRealStaff, releaseStaff, staffLevel, staffTier, staffWorth, type StaffTier } from "./staffing";
import { countryHome, HOME_POOLS, teamHome } from "./subregions";
import type { GameState, RegionId, Staff, StaffAttr, StaffRole, Team } from "./types";
import { addRealStaff } from "./realworld";
import { IdGen, makeStaff, staffPotential, STAFF_ROLE_LABEL, userClubId } from "./world";

/** GameState.staffMarket: 1 = hundreds of free staff in three tiers, wages by ability and name. */
export const STAFF_MARKET = 1;

/** Free staff wanted per region, by role; the user's region gets HOME_BOOST times as many. */
const PER_REGION: Record<StaffRole, number> = {
  headCoach: 16, aimCoach: 14, tacticalCoach: 14, analyst: 16, performanceCoach: 10, psychologist: 10, scout: 14, gm: 10,
};
const HOME_BOOST = 1.4;
const TIER_SHARE: Record<StaffTier, number> = { 1: 0.12, 2: 0.33, 3: 0.55 };
const TIER_LEVEL: Record<StaffTier, [number, number]> = { 1: [12.3, 16.5], 2: [8.4, 11], 3: [3.5, 7] };
const TIER_AGE: Record<StaffTier, [number, number]> = { 1: [30, 54], 2: [25, 50], 3: [21, 46] };
const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
const RETIRE_AGE = 62;

const BIO: Record<StaffTier, Partial<Record<StaffRole, string[]>> & { any: string[] }> = {
  1: { any: ["Bertahun-tahun di panggung internasional", "Pernah kerja di klub VCT", "Dikenal luas di scene pro"],
    headCoach: ["Pernah membawa tim ke playoff VCT", "Eks pelatih kepala klub partner"], psychologist: ["Psikolog olahraga dengan klien atlet nasional"],
    performanceCoach: ["Eks pelatih fisik atlet profesional"] },
  2: { any: ["Lama berkarier di Challengers", "Pindahan dari scene CS2", "Eks pemain pro tier 2"],
    psychologist: ["Psikolog klinis yang pindah ke esports"], performanceCoach: ["Fisioterapis klub olahraga"], gm: ["Eks manajer operasional tim Challengers"] },
  3: { any: ["Pelatih tim kampus", "Baru lulus, cari kerja pertama di esports", "Aktif di komunitas Premier", "Eks pemain ranked Radiant"],
    analyst: ["Pembuat konten analisis VOD", "Mahasiswa statistik yang hobi VALORANT"], psychologist: ["Lulusan psikologi, belum pernah pegang tim"],
    performanceCoach: ["Instruktur gym yang suka esports"], scout: ["Rajin memantau ranked dan turnamen kecil"], gm: ["Pengurus tim komunitas"] },
};

/** Weighted nationalities: the club's home scene gets a good share of its region's market. */
function pickNat(rng: Rng, region: RegionId, home?: string): string {
  const all = TALENT_MAP[region];
  const local = home ? all.filter(([c]) => countryHome(c, region) === home) : [];
  return rng.weighted(local.length && rng.chance(0.35) ? local : all);
}

function newcomer(g: GameState, rng: Rng, ids: IdGen, names: Set<string>, role: StaffRole, tier: StaffTier, region: RegionId, home?: string): Staff {
  let s!: Staff;
  const nat = pickNat(rng, region, home), level = rng.range(...TIER_LEVEL[tier]);
  for (let i = 0; i < 6; i++) { s = makeStaff(rng, ids, role, level, region, g.date, { nat, age: rng.int(...TIER_AGE[tier]) }); if (!names.has(s.name)) break; }
  names.add(s.name);
  // the name does not always match the ability: bargains and overrated names
  s.reputation = clamp(Math.round(s.reputation + rng.gauss(0, 5)), 5, 95);
  s.wage = staffWorth(s);
  s.contractEnd = g.date;
  s.freeSince = g.date;
  const own = BIO[tier][role];
  s.bio = rng.pick(own && rng.chance(0.6) ? own : BIO[tier].any);
  return s;
}

const cell = (region: string, role: string, tier: number) => `${region}|${role}|${tier}`;

/** The staff scene a person belongs to: his country's region. */
export const staffRegion = (s: Staff): RegionId => COUNTRIES[s.nationality]?.region ?? "emea";

/** Fill the free market towards its target size: at once for a new game, half the gap each month later. */
export function staffMarketTopUp(g: GameState, rng: Rng, full = false, home?: string) {
  const all = Object.values(g.staff);
  const have = new Map<string, number>();
  for (const s of all) if (!s.teamId) { const k = cell(staffRegion(s), s.role, staffTier(s)); have.set(k, (have.get(k) ?? 0) + 1); }
  const names = new Set(all.map((s) => s.name));
  const ids = new IdGen(g.idCounter);
  const club = g.teams[g.userTeamId];
  const h = home ?? (club ? teamHome(club) : undefined);
  for (const region of REGIONS) for (const [role, per] of Object.entries(PER_REGION) as [StaffRole, number][]) for (const tier of [1, 2, 3] as StaffTier[]) {
    const want = Math.round(per * (region === g.region ? HOME_BOOST : 1) * TIER_SHARE[tier]);
    const gap = want - (have.get(cell(region, role, tier)) ?? 0);
    const n = gap <= 0 ? 0 : full ? gap : Math.ceil(gap / 2);
    for (let i = 0; i < n; i++) { const s = newcomer(g, rng, ids, names, role, tier, region, region === g.region ? h : undefined); g.staff[s.id] = s; }
  }
  g.idCounter = ids.n;
}

/** Older saves: fill the market once and put everyone outside the user's club on the new wage scale. */
export function upgradeStaffMarket(g: GameState) {
  if (!g.staff || (g.staffMarket ?? 0) >= STAFF_MARKET) return;
  const rng = new Rng(g.rngSeed ^ 0x57aff);
  if (g.world === "asli") {
    const ids = new IdGen(g.idCounter);
    addRealStaff(rng, ids, g.teams, g.staff, g.date, true);
    g.idCounter = ids.n;
  }
  for (const s of Object.values(g.staff)) {
    s.pot ??= staffPotential(rng, staffLevel(s), ageOn(s.birth, g.date));
    if (!s.teamId) s.freeSince ??= g.date;
    if (s.teamId !== g.userTeamId) s.wage = staffWorth(s);
  }
  staffMarketTopUp(g, rng, true);
  g.staffMarket = STAFF_MARKET;
  addMsg(g, { from: "Manajemen", kind: "staff", subject: "Bursa staf jauh lebih ramai",
    body: "Ratusan staf bebas dari tier 1 sampai tier 3 sekarang ada di bursa, dan staf klub lain bisa direkrut dengan membayar kompensasi. Staf tier 3 mau bergabung ke klub mana pun.", link: "/staff" });
}

/** Monthly: people retire or leave the scene, others improve, names follow results, new faces arrive. */
export function staffMonthly(g: GameState, rng: Rng) {
  for (const s of Object.values(g.staff)) {
    const age = ageOn(s.birth, g.date);
    if (!s.teamId) {
      s.freeSince ??= g.date;
      const idle = daysBetween(s.freeSince, g.date);
      // real people stay available until they retire; generated ones find other work after a while
      if (age > RETIRE_AGE || (!isRealStaff(s) && idle > 240 && rng.chance(0.15))) { delete g.staff[s.id]; continue; }
    }
    const lvl = staffLevel(s);
    if (lvl < (s.pot ?? 0) && rng.chance(s.teamId ? 0.12 : 0.03)) {
      const k = rng.pick((Object.keys(s.attrs) as StaffAttr[]).filter((a) => s.attrs[a]! < 20));
      if (k) {
        s.attrs[k] = s.attrs[k]! + 1;
        if (s.teamId === g.userTeamId && !g.unemployed) addMsg(g, { from: "Manajemen", kind: "staff", subject: `${s.name} makin matang`,
          body: `${s.name} (${STAFF_ROLE_LABEL[s.role]}) berkembang setelah bekerja di klub kita. Cek atribut barunya di layar Staf.`, link: "/staff" });
      }
    }
    // the name slowly catches up with the ability while he works, and fades while he does not
    const target = lvl * 5;
    if (s.teamId && s.reputation < target && rng.chance(0.4)) s.reputation++;
    else if (!s.teamId && s.reputation > target - 5 && s.reputation > 10 && rng.chance(0.2)) s.reputation--;
    if (!s.teamId) s.wage = staffWorth(s);
  }
  staffMarketTopUp(g, rng);
}

/** An AI club fills a role from the market with the best person who would come; makes one if nobody
 * fits. `not` is the id or name of someone it just let go. */
export function hireForClub(g: GameState, rng: Rng, t: Team, role: StaffRole, not?: string): Staff {
  const cap = t.reputation / 100 + 20;
  let s = Object.values(g.staff).filter((x) => x.role === role && !x.teamId && x.id !== not && x.name !== not && x.reputation <= cap)
    .sort((a, b) => fit(b, t) - fit(a, t))[0];
  if (!s) {
    const ids = new IdGen(g.idCounter);
    s = makeStaff(rng, ids, role, clamp(Math.round(7 + t.reputation / 1200 + rng.int(-1, 1)), 6, 15), t.region, g.date);
    g.idCounter = ids.n;
    g.staff[s.id] = s;
  }
  s.teamId = t.id; s.joined = g.date; s.freeSince = undefined;
  s.contractEnd = contractEndIn(g.date, rng.int(1, 3));
  t.staffIds.push(s.id);
  return s;
}
const fit = (s: Staff, t: Team) => s.reputation + staffLevel(s) * 2 + (staffRegion(s) === t.region ? 15 : 0);

/** Contract over at an AI club: most renew, the others go to the market and are replaced. */
export function aiStaffExpiry(g: GameState, rng: Rng, s: Staff) {
  const t = g.teams[s.teamId!];
  if (t && !t.defunct && rng.chance(0.8)) { s.contractEnd = contractEndIn(g.date, rng.int(2, 3)); return; }
  if (t) t.staffIds = t.staffIds.filter((id) => id !== s.id);
  releaseStaff(g, s);
  if (t && !t.defunct) hireForClub(g, rng, t, s.role, s.id);
}

/** The user buys someone out of an AI club: that club looks for a replacement. A league club without a
 * head coach opens a vacancy instead (jobs.ts), which the user can apply for too. */
export function replacePoached(g: GameState, rng: Rng, t: Team, s: Staff) {
  if (t.id === userClubId(g) || (s.role === "headCoach" && !t.tier)) return;
  if (!t.staffIds.some((id) => g.staff[id]?.role === s.role)) hireForClub(g, rng, t, s.role, s.id);
}

/** First head coach of a small club: a willing local beginner or Challengers coach, not a star. */
export function starterCoach(g: GameState, rng: Rng, t: Team): Staff | undefined {
  const home = teamHome(t);
  const free = Object.values(g.staff).filter((s) => s.role === "headCoach" && !s.teamId && staffRegion(s) === t.region && staffTier(s) === 3);
  const local = free.filter((s) => HOME_POOLS[t.region].includes(home) && countryHome(s.nationality, t.region) === home);
  const pool = local.length ? local : free;
  return pool.length ? rng.pick(pool) : undefined;
}
