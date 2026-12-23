// What a staff member is worth and whether he would join a club: tier, asking wage, interest and
// the compensation his current employer wants. No state changes here (see staffmarket.ts, loans.ts).
import { COUNTRIES } from "./data/countries";
import { addDays, daysBetween } from "./dates";
import { clamp } from "./rng";
import { countryHome, teamHome, wageMarket } from "./subregions";
import type { GameState, Staff, StaffRole, Team } from "./types";

export type StaffTier = 1 | 2 | 3;
export const STAFF_TIER_LABEL: Record<StaffTier, string> = { 1: "Tier 1 · kelas VCT", 2: "Tier 2 · Challengers", 3: "Tier 3 · lokal & pemula" };

/** Average of the attributes his role uses (1-20). */
export function staffLevel(s: Pick<Staff, "attrs">): number {
  const v = Object.values(s.attrs) as number[];
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 1;
}

/** Half ability, half name. In the real database VCT staff average about 60 and Challengers staff about 40. */
export function staffTier(s: Pick<Staff, "attrs" | "reputation">): StaffTier {
  const x = (staffLevel(s) * 5 + s.reputation) / 2;
  return x >= 58 ? 1 : x >= 38 ? 2 : 3;
}

/** Staff from the real database keep their database id ("s_nbs"); generated ones have a counter. */
export const isRealStaff = (s: Pick<Staff, "id">) => s.id.startsWith("s_");

const ROLE_PAY: Record<StaffRole, number> = {
  headCoach: 1.3, gm: 1.15, tacticalCoach: 1, aimCoach: 0.9, performanceCoach: 0.9, psychologist: 0.9, analyst: 0.85, scout: 0.75,
};

/** Yearly wage at VCT rates: about $6k for a volunteer-level coach, $50k for a solid one, $150k+ for the best. */
export function staffWorth(s: Pick<Staff, "attrs" | "reputation" | "role">): number {
  const x = staffLevel(s) * 0.6 + (s.reputation / 5) * 0.4;
  return Math.max(4000, Math.round((3000 + 27 * x ** 3) * ROLE_PAY[s.role] / 500) * 500);
}

/** How attractive a club is, on the staff reputation scale (a new organisation 40, a VCT club 75-90). */
export function clubPull(t: Team): number {
  const r = t.reputation;
  return 30 + Math.min(r, 2800) / 70 + Math.max(0, r - 2800) / 170 + (t.tier ? 0 : 3);
}

export type StaffMood = "antusias" | "tertarik" | "ragu" | "berat" | "tolak";
export const STAFF_MOOD_LABEL: Record<StaffMood, string> = {
  antusias: "Sangat tertarik", tertarik: "Tertarik", ragu: "Masih ragu", berat: "Minta mahal", tolak: "Tidak tertarik",
};
export interface StaffInterest { mood: StaffMood; gap: number; premium: number; reasons: string[] }

/** Gap beyond which no wage convinces him. */
const REFUSE = 12;

/** Would he join this club, and at what premium? Free tier-3 staff take a job at any club. */
export function staffInterest(g: GameState, s: Staff, t: Team = g.teams[g.userTeamId]): StaffInterest {
  const reasons: string[] = [];
  const pull = clubPull(t) + (t.id === g.userTeamId ? g.manager.reputation / 20 : 0);
  let need = s.reputation;
  const from = s.teamId && s.teamId !== t.id ? g.teams[s.teamId] : null;
  if (from) {
    // leaving a job: the new club has to be worth the move
    need = Math.max(need, Math.min(clubPull(from), need + 18)) + 3;
    reasons.push(clubPull(from) > pull ? `Klubnya sekarang, ${from.name}, lebih besar` : `Klub kita langkah maju dari ${from.name}`);
  }
  const region = COUNTRIES[s.nationality]?.region;
  if (region === t.region && countryHome(s.nationality, t.region) === teamHome(t)) { need -= 5; reasons.push("Kerja di kandang sendiri"); }
  else if (region !== t.region) { need += 3; reasons.push("Harus pindah region"); }
  if (!s.teamId && s.freeSince) {
    const months = daysBetween(s.freeSince, g.date) / 30;
    if (months >= 2) { need -= Math.min(10, months); reasons.push(`Menganggur ${Math.floor(months)} bulan`); }
  }
  let gap = need - pull;
  if (!s.teamId && staffTier(s) === 3 && gap > 0) { gap = 0; reasons.push("Mencari kesempatan pertama di klub mana pun"); }
  if (gap > 0) reasons.push("Namanya lebih besar dari klub kita");
  else if (gap < -12) reasons.push("Klub kita besar di matanya");
  const mood: StaffMood = gap <= -12 ? "antusias" : gap <= 0 ? "tertarik" : gap <= 6 ? "ragu" : gap <= REFUSE ? "berat" : "tolak";
  return { mood, gap, premium: gap <= -12 ? 0.95 : 1 + clamp(gap, 0, REFUSE) * 0.03, reasons };
}

/** Living costs count fully for tier 2-3 staff; tier-1 names have offers from richer scenes too. */
function localRate(s: Staff, t: Team) {
  const m = wageMarket(t);
  return staffTier(s) === 1 ? (1 + m) / 2 : m;
}

const round = (n: number) => Math.max(1500, Math.round(n / 500) * 500);

/** What he asks per year: his value in this club's market, more if he has doubts, a raise to renew. */
export function staffAsk(g: GameState, s: Staff, t: Team = g.teams[g.userTeamId]): number {
  const base = staffWorth(s) * localRate(s, t);
  if (s.teamId === t.id) return round(Math.max(s.wage * 1.05, base));
  return round(base * staffInterest(g, s, t).premium);
}

/** Compensation to the club that employs him: part of the wages left on the contract. */
export function staffCompensation(g: GameState, s: Staff): number {
  const from = s.teamId && s.teamId !== g.userTeamId ? g.teams[s.teamId] : null;
  if (!from) return 0;
  const yearly = Math.min(s.wage, staffWorth(s) * 1.3) * wageMarket(from);
  const years = clamp(daysBetween(g.date, s.contractEnd) / 365, 0.25, 2);
  return Math.round(yearly * years * 0.6 / 500) * 500;
}

/** Leaves his club for the free market. The caller removes him from Team.staffIds. */
export function releaseStaff(g: GameState, s: Staff) {
  const from = s.teamId ? g.teams[s.teamId] : null;
  if (from) noteClub(s, from.name, s.joined, g.date);
  s.teamId = null;
  s.joined = undefined;
  s.freeSince = g.date;
  s.wage = staffWorth(s);
}

export function noteClub(s: Staff, club: string, from: string | undefined, to: string) {
  const a = from?.slice(0, 4), b = to.slice(0, 4);
  s.past = [...(s.past ?? []), `${club} (${!a ? `s.d. ${b}` : a === b ? b : `${a}–${b}`})`].slice(-5);
}

export const contractEndIn = (date: string, years: number) => {
  // contracts end on 30 November; one signed in December runs to the end of the season that is starting
  const y = Number(addDays(date, 31).slice(0, 4));
  return `${y + years - 1}-11-30`;
};
