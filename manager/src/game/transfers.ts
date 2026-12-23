// Transfers, contracts and staff hiring (GDD "Transfer, kontrak, agen, dan visa", "Staf").
import { wageMarket } from "./subregions";
import { aiStarters } from "./lineup";
import { contractStarterPromise } from "./promises";
import { socialTransfer } from "./social";
import { isRosterLocked } from "./calendar";
import { addDays, ageOn } from "./dates";
import { REGION_NAMES } from "./data/countries";
import { computeCA, marketValue, wageDemand } from "./player";
import { Rng, clamp } from "./rng";
import { repairComps } from "./tactics";
import type { Contract, GameState, Player, Staff, StaffRole, Team } from "./types";
import { pairKey, STAFF_ROLE_LABEL, userClubId } from "./world";
import { addMsg, ledger } from "./inbox";
import { fansEvent } from "./board";

export interface ContractOffer {
  wage: number; years: number; signingBonus: number; buyout: number; starter: boolean; streaming: boolean;
  winBonus?: number;            // paid per series won while in the lineup
}

// ---------- agents ----------

const AGENT_FIRST = ["Rafi", "Dario", "Mina", "Hugo", "Sena", "Kenji", "Lena", "Omar", "Tara", "Viktor", "Yuna", "Marco"];
const AGENT_LAST = ["Halim", "Varga", "Okafor", "Lindqvist", "Tan", "Moreau", "Sato", "Reyes", "Novak", "Kaplan"];
export type AgentStyle = "keras" | "wajar" | "lunak";

/** Every player is represented by an agent; derived from the id so it never needs saving. */
export function agentOf(p: Player): { name: string; style: AgentStyle; patience: number; feePct: number } {
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const style: AgentStyle = (["keras", "wajar", "wajar", "lunak"] as const)[h % 4];
  return { name: `${AGENT_FIRST[h % AGENT_FIRST.length]} ${AGENT_LAST[(h >> 4) % AGENT_LAST.length]}`, style,
    patience: style === "keras" ? 2 : style === "wajar" ? 3 : 4, feePct: style === "keras" ? 0.1 : style === "wajar" ? 0.07 : 0.05 };
}

export interface AgentReply { accept: boolean; walked: boolean; text: string; counter?: Partial<ContractOffer>; patienceCost: number }

/** How far a player is above a tier-2 club's five (0 for VCT clubs and own players). */
function levelGap(g: GameState, p: Player, team: Team): number {
  if (!team.tier || p.teamId === team.id) return 0;
  const five = team.playerIds.map((id) => computeCA(g.players[id])).sort((a, b) => b - a).slice(0, 5);
  return five.length ? Math.max(0, computeCA(p) - five.reduce((a, b) => a + b, 0) / five.length) : 0;
}
const GAP_FREE = 8, GAP_MAX = 24;
/** What the player asks from this club: a partner team pays at least the league minimum; a player well
 * above a tier-2 squad's level wants more money to join it, so a small club climbs step by step. */
export const demandFor = (g: GameState, p: Player, team: Team) => Math.max(minWage(team),
  Math.round(wageDemand(p, g.date, team.reputation, wageMarket(team)) * (1 + Math.max(0, levelGap(g, p, team) - GAP_FREE) * 0.05) / 1000) * 1000);

/** One round of talks: the agent accepts, counters with a wage and a clause, or walks away. */
export function agentRespond(g: GameState, p: Player, team: Team, o: ContractOffer, patienceLeft: number): AgentReply {
  const ag = agentOf(p);
  const d = playerDecision(g, p, team, o);
  if (d.ok) return { accept: true, walked: false, text: `${ag.name}: "Deal. Klien saya siap tanda tangan."`, patienceCost: 0 };
  const demand = demandFor(g, p, team);
  const lowball = d.score < 0.5 || o.wage + o.signingBonus / Math.max(1, o.years) < demand * 0.75;
  const cost = lowball ? 2 : 1;
  if (patienceLeft - cost <= 0) return { accept: false, walked: true, patienceCost: cost,
    text: `${ag.name} menghentikan negosiasi: "Kami tidak merasa dihargai." ${p.handle} tidak mau bicara dengan klub kamu selama 30 hari.` };
  const counter: Partial<ContractOffer> = { wage: Math.max(o.wage, Math.round(demand * (ag.style === "keras" ? 1.12 : 1.03) / 1000) * 1000) };
  const asks: string[] = [`gaji ${Math.round(counter.wage! / 1000)}rb/thn`];
  const value = marketValue(p, g.date);
  if (p.hidden.ambisi >= 14 && o.buyout > value * 1.6) { counter.buyout = Math.round(value * 1.4 / 5000) * 5000; asks.push(`release clause diturunkan ke ${Math.round(counter.buyout / 1000)}rb`); }
  if (ag.style === "keras" && o.signingBonus < counter.wage! * 0.1) { counter.signingBonus = Math.round(counter.wage! * 0.1 / 1000) * 1000; asks.push(`bonus tanda tangan ${Math.round(counter.signingBonus / 1000)}rb`); }
  if ((o.winBonus ?? 0) < 2000 && ag.style !== "lunak") { counter.winBonus = 3000; asks.push("bonus 3rb per seri menang"); }
  const why = d.reasons[0] ? ` Alasan utama: ${d.reasons[0].toLowerCase()}.` : "";
  return { accept: false, walked: false, counter, patienceCost: cost,
    text: `${ag.name}${lowball ? " (tersinggung)" : ""}: "Kami minta ${asks.join(", ")}."${why}` };
}

export interface Decision { ok: boolean; score: number; reasons: string[]; counterWage?: number }

export const MAX_ROSTER = 10;
export const MIN_WAGE = 50000;
/** Lowest wage a club may offer: the league minimum in the VCT, the local tier-2 floor below it. */
export const minWage = (t: Team) => (t.tier ? Math.round(12000 * wageMarket(t) / 1000) * 1000 : MIN_WAGE);

export function transferWindowOpen(g: GameState): { open: boolean; reason?: string } {
  const lock = isRosterLocked(g.comps, g.date);
  if (lock) return { open: false, reason: `Roster lock ${lock.short} sampai ${lock.rosterLock![1]}` };
  return { open: true };
}

function squadRankIfJoins(g: GameState, team: Team, p: Player): number {
  const cas = team.playerIds.filter((id) => id !== p.id).map((id) => computeCA(g.players[id])).sort((a, b) => b - a);
  const mine = computeCA(p);
  return cas.filter((c) => c > mine).length;
}

/** Player's view of an offer: Skor = 0.35 Uang + 0.25 Ambisi x Reputasi + 0.15 MenitMain + 0.15 Lokasi + 0.10 Loyalitas. */
export function playerDecision(g: GameState, p: Player, team: Team, o: ContractOffer): Decision {
  const demand = demandFor(g, p, team);
  const reasons: string[] = [];
  // a win bonus is worth roughly ten series wins a year to the player, discounted for uncertainty
  const pay = o.wage + o.signingBonus / Math.max(1, o.years) + (o.winBonus ?? 0) * 8;
  const uang = clamp((pay / demand - 0.7) / 0.5, 0, 1.2);
  const maxRep = Math.max(...Object.values(g.teams).map((t) => t.reputation));
  const repRatio = team.reputation / maxRep;
  const amb = p.hidden.ambisi / 20;
  const ambisi = clamp(1 - amb + amb * repRatio * 1.1, 0, 1);
  const rank = squadRankIfJoins(g, team, p);
  const menit = o.starter ? 1 : rank < 5 ? 0.8 : 0.35;
  const lokasi = p.residency === team.region ? 1 : 0.65 + p.hidden.adaptabilitas / 60;
  const leavingClub = p.teamId && p.teamId !== team.id;
  const loyal = leavingClub ? 1 - p.hidden.loyalitas / 25 : p.teamId === team.id ? 0.6 + p.hidden.loyalitas / 50 : 0.8;
  const years = o.years;
  const ageNow = Number(g.date.slice(0, 4)) - Number(p.birth.slice(0, 4));
  const yearsFit = ageNow <= 22 && years >= 3 && p.hidden.ambisi >= 14 ? -0.05 : 0;
  const mv = marketValue(p, g.date);
  const buyoutFit = o.buyout < mv * 1.2 ? 0.03 : p.hidden.ambisi >= 14 && o.buyout > mv * 3 ? -0.04 : 0;
  const tooGood = levelGap(g, p, team) > GAP_MAX;
  const score = 0.35 * uang + 0.25 * ambisi + 0.15 * menit + 0.15 * lokasi + 0.1 * loyal + yearsFit + buyoutFit + (o.streaming ? 0.02 : 0) - (tooGood ? 0.3 : 0);
  if (tooGood) reasons.push("Levelnya jauh di atas skuad ini. Perkuat tim dulu");
  if (uang < 0.6) reasons.push(`Gaji di bawah harapan (minta sekitar $${Math.round(demand / 1000)}rb/tahun)`);
  if (ambisi < 0.6) reasons.push("Ingin bergabung dengan organisasi yang lebih besar");
  if (menit < 0.5) reasons.push("Khawatir jarang jadi starter");
  if (lokasi < 0.8) reasons.push(`Ragu pindah ke region ${REGION_NAMES[team.region]}`);
  if (yearsFit < 0) reasons.push("Tidak mau terikat kontrak panjang");
  const ok = score >= 0.68 && o.wage >= minWage(team);
  if (o.wage < minWage(team)) reasons.push(`Di bawah gaji minimum ${team.tier ? "tier 2" : "liga partner"} ($${Math.round(minWage(team) / 1000)}rb)`);
  return { ok, score, reasons, counterWage: ok ? undefined : Math.round((demand * (uang < 0.6 ? 1.05 : 1.15)) / 1000) * 1000 };
}

export type ClubAnswer = { ok: true } | { ok: false; counter?: number; reason: string };

/** `sellOnPct` offered to the selling club counts for part of its expected future value. */
export function clubResponse(g: GameState, p: Player, fee0: number, sellOnPct = 0): ClubAnswer {
  if (!p.teamId) return { ok: true };
  const t = g.teams[p.teamId];
  if (t.youth) return { ok: true };   // youth and campus players have no professional contract
  const value = marketValue(p, g.date);
  if (p.loan) return { ok: false, reason: `${p.handle} sedang dipinjam. Hubungi klub induknya setelah masa pinjaman.` };
  if (p.contract && fee0 >= p.contract.buyout) return { ok: true };
  const fee = fee0 + value * sellOnPct / 100 * (ageOn(p.birth, g.date) <= 21 ? 1.2 : 0.6);
  const starter = t.starters.includes(p.id);
  const need = (starter ? 1.35 : 0.9) * (t.aiStyle === "hemat" ? 0.9 : t.aiStyle === "agresif" ? 1.15 : 1) * (p.transferListed ? 0.75 : 1);
  if (fee >= value * need) return { ok: true };
  const counter = Math.max(0, Math.round((value * need * 1.05 - (fee - fee0)) / 5000) * 5000);
  if (fee < value * 0.5) return { ok: false, reason: `${t.name} menganggap tawaran itu menghina.`, counter };
  return { ok: false, reason: `${t.name} meminta lebih.`, counter };
}

export function signPlayer(g: GameState, rng: Rng, p: Player, to: Team, fee: number, o: ContractOffer, sellOnPct = 0) {
  const from = p.teamId ? g.teams[p.teamId] : null;
  // sell-on clause from an earlier move
  if (from && fee > 0 && p.sellOn && g.teams[p.sellOn.teamId] && p.sellOn.teamId !== to.id) {
    const cut = Math.round(fee * p.sellOn.pct / 100 / 1000) * 1000;
    const holder = g.teams[p.sellOn.teamId];
    from.balance -= cut; holder.balance += cut;
    if (from.id === g.userTeamId) ledger(g, "Sell-on clause", -cut, `${p.sellOn.pct}% ke ${holder.name} (${p.handle})`);
    if (holder.id === g.userTeamId) {
      ledger(g, "Sell-on clause", cut, `${p.sellOn.pct}% dari penjualan ${p.handle}`);
      addMsg(g, { from: "Manajemen", kind: "finance", subject: `Sell-on clause: ${p.handle} dijual lagi`, body: `${from.name} menjual ${p.handle} ke ${to.name}. Kita dapat ${p.sellOn.pct}% dari biaya transfer: $${cut.toLocaleString("id-ID")}.` });
    }
  }
  p.sellOn = from && sellOnPct > 0 ? { teamId: from.id, pct: sellOnPct } : from ? undefined : p.sellOn;
  p.loan = undefined; p.preContract = undefined;
  if (!g.unemployed && (from?.id === g.userTeamId || to.id === g.userTeamId)) {
    const user = g.teams[g.userTeamId];
    const top = [...user.playerIds].map((id) => computeCA(g.players[id])).sort((a, b) => b - a);
    const ca = computeCA(p);
    if (from?.id === g.userTeamId && ca >= (top[1] ?? 0)) fansEvent(g, -8, `${p.handle}, salah satu bintang tim, dijual ke ${to.name}.`);
    if (to.id === g.userTeamId && ca >= (top[0] ?? 999) - 2) fansEvent(g, 6, `${p.handle} resmi bergabung.`);
  }
  if (from) {
    from.playerIds = from.playerIds.filter((id) => id !== p.id);
    from.starters = from.starters.filter((id) => id !== p.id);
    from.balance += fee;
    if (from.id === g.userTeamId) ledger(g, "Penjualan pemain", fee, `${p.handle} ke ${to.name}`);
    refillStarters(g, from);
  }
  to.balance -= fee + o.signingBonus;
  if (to.id === g.userTeamId) {
    if (fee) ledger(g, "Pembelian pemain", -fee, `${p.handle}${from ? ` dari ${from.name}` : ""}`);
    if (o.signingBonus) ledger(g, "Bonus tanda tangan", -o.signingBonus, p.handle);
  }
  const contract: Contract = {
    teamId: to.id, wage: o.wage, start: g.date, end: `${Number(g.date.slice(0, 4)) + o.years - (g.date.slice(5) < "11-30" ? 1 : 0)}-11-30`,
    buyout: o.buyout, signingBonus: o.signingBonus, streaming: o.streaming, winBonus: o.winBonus,
  };
  p.contract = contract;
  p.teamId = to.id;
  p.tier = to.tier ? "challengers" : "tier1";
  p.club = undefined;
  p.transferListed = false;
  p.promisedStarter = o.starter;
  p.morale = clamp(p.morale + 10, 0, 100);
  to.playerIds.push(p.id);
  for (const other of to.playerIds) if (other !== p.id) g.chemistry[pairKey(p.id, other)] = 30;
  if (p.residency !== to.region) p.visaUntil = addDays(g.date, rng.int(14, 56));
  // AI clubs rebuild their five around the signing (best players, with an IGL and a controller); the user picks their own
  if (to.id !== userClubId(g)) to.starters = aiStarters(g, to);
  else if (to.starters.length < 5) to.starters.push(p.id);
  repairComps(to.tactics, to.starters.map((id) => g.players[id]));
  g.knowledge[p.id] = Math.max(g.knowledge[p.id] ?? 0, to.id === g.userTeamId ? 100 : 0);
  if (o.starter && to.id === g.userTeamId) contractStarterPromise(g, p);
  if (to.id === g.userTeamId) socialTransfer(g, p, true, fee);
  else if (from?.id === g.userTeamId) socialTransfer(g, p, false, fee);
}

export function refillStarters(g: GameState, t: Team) {
  if (t.id !== userClubId(g)) t.starters = aiStarters(g, t);
  for (const id of t.playerIds) if (t.starters.length < 5 && !t.starters.includes(id)) t.starters.push(id);
  repairComps(t.tactics, t.starters.map((id) => g.players[id]).filter(Boolean));
}

export function releasePlayer(g: GameState, p: Player, compensate: boolean) {
  const t = p.teamId ? g.teams[p.teamId] : null;
  if (!t) return;
  if (compensate && p.contract) {
    const yearsLeft = Math.max(0, (new Date(p.contract.end).getTime() - new Date(g.date).getTime()) / 3.15e10);
    const pay = Math.round(p.contract.wage * yearsLeft * 0.5);
    t.balance -= pay;
    if (t.id === g.userTeamId) ledger(g, "Pesangon", -pay, `Pemutusan kontrak ${p.handle}`);
  }
  t.playerIds = t.playerIds.filter((id) => id !== p.id);
  t.starters = t.starters.filter((id) => id !== p.id);
  p.teamId = null; p.contract = null; p.transferListed = false;
  // young players released by a Challengers club go back to Premier and keep chasing a contract
  if (t.tier && ageOn(p.birth, g.date) <= 23) { p.tier = "challengers"; p.club = `Tanpa tim (eks ${t.name})`; p.regenSeason = undefined; }
  else { p.tier = "free"; p.club = "Agen bebas"; }
  refillStarters(g, t);
}

// ---------- staff ----------

export const STAFF_LIMITS: Partial<Record<StaffRole, number>> = { headCoach: 1, gm: 1, analyst: 2, scout: 3, performanceCoach: 1, psychologist: 1 };
const COACH_ROLES: StaffRole[] = ["headCoach", "aimCoach", "tacticalCoach"];

export function canHire(g: GameState, s: Staff): string | null {
  const t = g.teams[g.userTeamId];
  const mine = t.staffIds.map((id) => g.staff[id]);
  const lim = STAFF_LIMITS[s.role];
  if (lim && mine.filter((x) => x.role === s.role).length >= lim) return `Batas ${STAFF_ROLE_LABEL[s.role]} sudah penuh (${lim}).`;
  if (COACH_ROLES.includes(s.role) && mine.filter((x) => COACH_ROLES.includes(x.role)).length >= 3) return "Aturan liga: maksimal 3 coach resmi.";
  if (s.reputation > t.reputation / 70 + 30) return `${s.name} merasa reputasi tim belum cukup besar (butuh reputasi klub sekitar ${Math.round((s.reputation - 30) * 70)}).`;
  return null;
}

export function hireStaff(g: GameState, s: Staff, wage: number) {
  const t = g.teams[g.userTeamId];
  s.teamId = t.id; s.wage = wage; s.contractEnd = `${Number(g.date.slice(0, 4)) + 2}-11-30`;
  if (s.role === "scout") s.scoutFocus = g.region;
  t.staffIds.push(s.id);
  addMsg(g, { from: "Manajemen", kind: "staff", subject: `${s.name} bergabung sebagai ${STAFF_ROLE_LABEL[s.role]}`, body: `Kontrak sampai ${s.contractEnd}, gaji $${Math.round(wage / 1000)}rb per tahun.` });
}

export function fireStaff(g: GameState, s: Staff) {
  const t = g.teams[g.userTeamId];
  const pay = Math.round(s.wage / 4);
  ledger(g, "Pesangon", -pay, `Pemutusan kontrak ${s.name}`);
  t.balance -= pay;
  t.staffIds = t.staffIds.filter((id) => id !== s.id);
  s.teamId = null;
}

export const staffDemand = (s: Staff) => Math.round(s.wage * 1.1 / 1000) * 1000;
