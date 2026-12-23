// Loans, pre-contracts and staff negotiation (GDD "Transfer, kontrak, agen, dan visa", "Staf").
// A loan moves a player to another roster until the end of the season while the parent club keeps
// the contract; the borrowing club pays the wage. A pre-contract lets a club sign a player whose
// contract runs out this year for free; he joins on the day it ends.
import { addDays, ageOn } from "./dates";
import { addMsg, ledger } from "./inbox";
import { computeCA, marketValue } from "./player";
import { clamp, type Rng } from "./rng";
import { lineupFor } from "./sim";
import { aiStarters } from "./lineup";
import { MAX_ROSTER, refillStarters, signPlayer, transferWindowOpen, type ContractOffer } from "./transfers";
import type { GameState, Player, Staff, Team } from "./types";
import { aiStaffExpiry, replacePoached } from "./staffmarket";
import { contractEndIn, releaseStaff, staffAsk, staffCompensation } from "./staffing";
import { leagueTeams, pairKey, userClubId } from "./world";

const loanEnd = (g: GameState) => `${g.season}-10-30`;

function move(g: GameState, p: Player, from: Team, to: Team) {
  from.playerIds = from.playerIds.filter((id) => id !== p.id);
  from.starters = from.starters.filter((id) => id !== p.id);
  to.playerIds.push(p.id);
  for (const other of to.playerIds) if (other !== p.id) g.chemistry[pairKey(p.id, other)] ??= 30;
  p.teamId = to.id;
  refillStarters(g, from);
}

/** Why a loan is not possible right now, or null. */
export function loanBlock(g: GameState, p: Player, dir: "out" | "in"): string | null {
  const w = transferWindowOpen(g);
  if (!w.open) return w.reason ?? "Jendela transfer tutup.";
  if (p.loan) return "Pemain ini sedang dipinjam.";
  if (g.date >= addDays(loanEnd(g), -21)) return "Musim hampir selesai.";
  const user = g.teams[g.userTeamId];
  if (dir === "in") {
    if (!p.teamId || p.teamId === user.id) return "Hanya pemain klub lain yang bisa dipinjam.";
    const from = g.teams[p.teamId];
    if (from.starters.includes(p.id)) return `${from.name} tidak meminjamkan starter.`;
    if (user.playerIds.length >= MAX_ROSTER) return "Roster sudah penuh.";
    if (user.playerIds.some((id) => g.players[id]?.loan && g.players[id].loan!.from !== user.id)) return "Aturan klub: hanya satu pemain pinjaman di roster dalam satu waktu.";
    const age = ageOn(p.birth, g.date);
    // the parent club keeps six players and its first sub; young players go out for minutes,
    // and an out-of-favour player is easier to get
    if (from.playerIds.length <= 6) return `${from.name} butuh ${p.handle} untuk menjaga roster tetap enam pemain.`;
    const bench = from.playerIds.filter((id) => !from.starters.includes(id)).sort((a, b) => computeCA(g.players[b]) - computeCA(g.players[a]));
    if (bench[0] === p.id && age > 21 && !p.transferListed) return `${p.handle} cadangan utama ${from.name}; mereka tidak mau melepasnya.`;
    // clubs do not strengthen a direct rival with an established pro
    if (!from.tier && from.region === user.region && age > 21 && !p.transferListed) return `${from.name} tidak meminjamkan pemain senior ke rival satu liga.`;
    // the player wants minutes: he says yes to a starting place, or when he is young or unhappy
    const weakest = Math.min(...user.starters.map((id) => computeCA(g.players[id])));
    if (computeCA(p) < weakest - 3 && age > 21 && p.morale >= 50) return `${p.handle} tidak mau pindah hanya untuk jadi cadangan lagi.`;
  } else if (p.academyOf === user.id) {
    if (ageOn(p.birth, g.date) < 16) return "Umur minimal 16 untuk bermain di Opens tier 2.";
  } else {
    if (p.teamId !== user.id) return "Bukan pemain kita.";
    if (user.playerIds.length <= 5) return "Roster terlalu tipis untuk meminjamkan pemain.";
  }
  return null;
}

/** Clubs in the league that would take this player on loan, best playing-time chance first. */
export function loanTargets(g: GameState, p: Player) {
  const ca = computeCA(p);
  // VCT clubs of the league, plus the region's Challengers clubs (regular minutes at a lower level)
  const pool = [...leagueTeams(g), ...Object.values(g.teams).filter((t) => t.tier === 2 && !t.youth && !t.academyOf && t.region === g.region)];
  return pool.filter((t) => t.id !== g.userTeamId && t.playerIds.length < MAX_ROSTER)
    .map((t) => {
      const weakest = Math.min(...lineupFor(g, t).map((id) => computeCA(g.players[id])));
      return { t, starts: ca >= weakest - 2, weakest };
    })
    .filter((x) => ca >= x.weakest - 12)
    .sort((a, b) => Number(b.starts) - Number(a.starts) || Number(!!a.t.tier) - Number(!!b.t.tier) || (a.t.tier ? b.weakest - a.weakest : a.weakest - b.weakest))
    .slice(0, 12);
}

export function loanOut(g: GameState, p: Player, to: Team) {
  const user = g.teams[g.userTeamId];
  const fromAcademy = p.academyOf === user.id;
  if (fromAcademy) {
    const side = p.teamId ? g.teams[p.teamId] : null;
    if (side) { side.playerIds = side.playerIds.filter((id) => id !== p.id); side.starters = side.starters.filter((id) => id !== p.id); }
    to.playerIds.push(p.id);
    for (const other of to.playerIds) if (other !== p.id) g.chemistry[pairKey(p.id, other)] ??= 30;
    p.teamId = to.id;
  } else move(g, p, user, to);
  p.loan = { from: user.id, until: loanEnd(g) };
  // the borrowing club picks its five again (keeps its caller and controller)
  to.starters = aiStarters(g, to);
  const starts = to.starters.includes(p.id);
  p.morale = clamp(p.morale + (starts ? 6 : -4), 0, 100);
  addMsg(g, { from: "Manajemen", kind: "transfer", subject: `${p.handle} dipinjamkan ke ${to.name}`,
    body: `Sampai ${p.loan.until}. ${fromAcademy ? "Tetap pemain akademi kita; ia main Opens dan turnamen tier 2 bersama mereka." : `${to.name} menanggung gaji.`} ${starts ? "Ia diproyeksikan jadi starter di sana." : "Menit bermainnya belum pasti."}`, link: `/player/${p.id}` });
}

/** A season's loan costs 10-15% of the player's value (more when he stays in the same league). */
export const loanFee = (g: GameState, p: Player) => {
  const from = p.teamId ? g.teams[p.teamId] : null;
  const same = from && !from.tier && from.region === g.teams[g.userTeamId]?.region;
  return Math.round(marketValue(p, g.date) * (same ? 0.15 : 0.1) / 5000) * 5000;
};

export function loanIn(g: GameState, p: Player): string {
  const block = loanBlock(g, p, "in");
  if (block) return block;
  const user = g.teams[g.userTeamId];
  const from = g.teams[p.teamId!];
  const fee = loanFee(g, p);
  if (user.balance < fee) return "Saldo tidak cukup untuk biaya pinjaman.";
  user.balance -= fee; from.balance += fee;
  if (fee) ledger(g, "Biaya pinjaman", -fee, `${p.handle} dari ${from.name}`);
  move(g, p, from, user);
  p.loan = { from: from.id, until: loanEnd(g) };
  addMsg(g, { from: "Manajemen", kind: "transfer", subject: `${p.handle} dipinjam dari ${from.name}`,
    body: `Sampai ${p.loan.until}. Biaya pinjaman ${fee ? `$${fee.toLocaleString("id-ID")}` : "gratis"}, gaji ditanggung kita.`, link: `/player/${p.id}` });
  return `${p.handle} bergabung dengan status pinjaman.`;
}

/** Daily: loans that ran out go home; pre-contracts take effect when the old contract ends. */
export function loansDaily(g: GameState, rng: Rng) {
  for (const p of Object.values(g.players)) {
    if (p.loan && p.loan.until <= g.date) {
      const parent = g.teams[p.loan.from], cur = p.teamId ? g.teams[p.teamId] : null;
      p.loan = undefined;
      if (p.academyOf && cur && cur.id !== p.academyOf) {
        // academy loanee: back to the programme (no roster spot)
        cur.playerIds = cur.playerIds.filter((id) => id !== p.id); cur.starters = cur.starters.filter((id) => id !== p.id);
        refillStarters(g, cur);
        p.teamId = null;
        const side = g.teams[`${p.academyOf}__academy`];
        if (side && !side.defunct) { side.playerIds.push(p.id); p.teamId = side.id; }
        if (p.academyOf === g.userTeamId) addMsg(g, { from: "Akademi", kind: "transfer", subject: `Masa pinjaman ${p.handle} selesai`,
          body: `${p.handle} kembali ke akademi dari ${cur.name}.`, link: `/player/${p.id}` });
      } else if (parent && cur && cur.id !== parent.id) {
        move(g, p, cur, parent);
        if (parent.id === g.userTeamId || cur.id === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "transfer", subject: `Masa pinjaman ${p.handle} selesai`,
          body: `${p.handle} kembali ke ${parent.name}.`, link: `/player/${p.id}` });
      }
    }
    if (p.preContract && p.contract && p.contract.end <= g.date) {
      const to = g.teams[p.preContract.teamId];
      const pc = p.preContract;
      if (!to || to.playerIds.length >= MAX_ROSTER) { p.preContract = undefined; continue; }
      const o: ContractOffer = { wage: pc.wage, years: pc.years, signingBonus: 0, buyout: pc.buyout, starter: pc.starter, streaming: false, winBonus: pc.winBonus };
      signPlayer(g, rng, p, to, 0, o);
      if (to.id === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "transfer", important: true, subject: `${p.handle} bergabung (pra-kontrak)`,
        body: `Kontrak lamanya habis hari ini. ${p.handle} resmi pemain kita tanpa biaya transfer.`, link: `/player/${p.id}` });
    }
  }
}

/** A player at another club can sign a pre-contract from 1 June if his contract ends this year. */
export function preContractOpen(g: GameState, p: Player): boolean {
  return !!p.contract && !!p.teamId && p.teamId !== g.userTeamId && !p.loan && !p.preContract &&
    p.contract.end <= `${g.season}-11-30` && g.date >= `${g.season}-06-01`;
}

// ---------- staff negotiation ----------

export interface StaffReply { accept: boolean; walked: boolean; text: string; counter?: number }

/** Staff weigh money and contract length; how big the club is to them is already in what they ask. */
export function staffRespond(g: GameState, s: Staff, wage: number, years: number, patienceLeft: number): StaffReply {
  const demand = staffAsk(g, s);
  const age = ageOn(s.birth, g.date);
  const security = years >= 3 ? (age >= 40 ? 0.06 : 0.02) : years === 1 ? -0.04 : 0;
  const ratio = wage / demand + security;
  const k = (n: number) => `$${(n / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb`;
  if (ratio >= 0.95) return { accept: true, walked: false, text: `${s.name} setuju: ${years} musim, ${k(wage)} per tahun.` };
  const counter = Math.round(demand * (1 - security) / 500) * 500;
  if (ratio < 0.7 || patienceLeft <= 1) return { accept: false, walked: true, text: `${s.name} merasa tidak dihargai dan menghentikan pembicaraan.` };
  return { accept: false, walked: false, counter, text: `${s.name} meminta sekitar ${k(counter)} per tahun${years === 1 ? " (kontrak 1 musim kurang menarik baginya)" : ""}.` };
}

/** Sign or renew. Someone under contract elsewhere costs compensation, and his club replaces him. */
export function hireStaffFor(g: GameState, rng: Rng, s: Staff, wage: number, years: number) {
  const t = g.teams[g.userTeamId];
  const renewing = s.teamId === t.id;
  const from = !renewing && s.teamId ? g.teams[s.teamId] : null;
  if (from) {
    const fee = staffCompensation(g, s);
    t.balance -= fee; from.balance += fee;
    ledger(g, "Kompensasi staf", -fee, `${s.name} dari ${from.name}`);
    from.staffIds = from.staffIds.filter((id) => id !== s.id);
    releaseStaff(g, s);
    replacePoached(g, rng, from, s);
  }
  s.teamId = t.id; s.wage = wage; s.contractEnd = contractEndIn(g.date, years); s.freeSince = undefined;
  if (!renewing) {
    s.joined = g.date;
    if (s.role === "scout") s.scoutFocus = g.region;
    t.staffIds.push(s.id);
  }
  addMsg(g, { from: "Manajemen", kind: "staff", subject: renewing ? `${s.name} memperpanjang kontrak` : `${s.name} bergabung`,
    body: `${from ? `Direkrut dari ${from.name}. ` : ""}Kontrak sampai ${s.contractEnd}, gaji $${(wage / 1000).toLocaleString("id-ID")}rb per tahun.` });
}

/** Daily: staff contracts. Most AI clubs renew; the user is warned and loses staff who are not renewed. */
export function staffContractsDaily(g: GameState, rng: Rng) {
  const mine = userClubId(g);
  for (const s of Object.values(g.staff)) {
    if (!s.teamId) continue;
    if (s.teamId === g.userTeamId && s.contractEnd === addDays(g.date, 60))
      addMsg(g, { from: "Manajemen", kind: "staff", important: true, subject: `Kontrak ${s.name} habis dalam 2 bulan`, body: "Perpanjang dari layar Staf, atau ia pergi.", link: "/staff" });
    if (s.contractEnd > g.date) continue;
    if (s.teamId !== mine) { aiStaffExpiry(g, rng, s); continue; }
    const t = g.teams[s.teamId];
    t.staffIds = t.staffIds.filter((id) => id !== s.id);
    releaseStaff(g, s);
    addMsg(g, { from: "Manajemen", kind: "staff", important: true, subject: `${s.name} meninggalkan klub`, body: "Kontraknya habis dan tidak diperpanjang.", link: "/staff" });
  }
}
