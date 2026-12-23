// How AI VCT clubs run their money. Every quarter a club looks at its projected year: a club in debt
// that is still losing money cuts (surplus players go, the house gets smaller, top earners take less),
// a rich one spends (better facilities). At season end the owner takes part of what lies unused above
// a working reserve, as real organisations fund their other teams with it. The user's club is never
// touched: its money is the manager's job.
import { addMsg } from "./inbox";
import { annualWages, monthlyFlows, projectedYear } from "./finance";
import { wageDemand } from "./player";
import { clamp } from "./rng";
import { wageMarket } from "./subregions";
import { MIN_WAGE, releasePlayer } from "./transfers";
import type { GameState, Team } from "./types";
import { userClubId } from "./world";

export const CLUBFIN = {
  DIVIDEND: 0.6,          // share of the unused surplus the owner takes at season end
  RESERVE_BASE: 700000,   // working reserve: this plus half a year of running costs
  PAY_CUT: 0.88,          // top earners' wages after a crisis cut
  MIN_FACILITIES: 1,
};

const aiVct = (g: GameState) => Object.values(g.teams).filter((t) => !t.tier && t.id !== userClubId(g));

/** Money a club wants to keep in hand. */
export function reserveOf(g: GameState, t: Team): number {
  const w = annualWages(g, t), m = monthlyFlows(t);
  return CLUBFIN.RESERVE_BASE + 0.5 * (w.players + w.staff) - 6 * (m.facilities + m.travel);
}

/** Quarterly review of every AI VCT club. */
export function clubFinanceReview(g: GameState) {
  for (const t of aiVct(g)) {
    const net = projectedYear(g, t).net;
    // an average season also brings some prize money, milestone pay and performance bonus
    const outlook = t.balance + net + 150000;
    if (t.balance < 0 && net < 0 || outlook < -300000) cutCosts(g, t);
    else if (t.balance > reserveOf(g, t) + 500000 && t.facilities < 5 && net > -200000) {
      t.facilities += 1;
      t.balance -= 150000 * t.facilities;
    }
  }
}

function cutCosts(g: GameState, t: Team) {
  const steps: string[] = [];
  // 1. surplus bench players, dearest first, down to a six-man roster (nobody on loan, no severance fight)
  const bench = t.playerIds.map((id) => g.players[id]).filter((p) => p && !t.starters.includes(p.id) && !p.loan)
    .sort((a, b) => (b.contract?.wage ?? 0) - (a.contract?.wage ?? 0));
  if (t.playerIds.length > 6 && bench.length) { const p = bench[0]; releasePlayer(g, p, true); steps.push(`melepas ${p.handle}`); }
  // 2. a smaller house
  if (t.facilities > CLUBFIN.MIN_FACILITIES) { t.facilities -= 1; steps.push("mengecilkan fasilitas"); }
  // 3. the two top earners take less or are put up for sale
  if (projectedYear(g, t).net < 0) {
    const top = t.playerIds.map((id) => g.players[id]).filter((p) => p?.contract && !p.loan && p.contract.wage > MIN_WAGE * 1.3)
      .sort((a, b) => b.contract!.wage - a.contract!.wage).slice(0, 2);
    for (const p of top) {
      if (p.hidden.loyalitas >= 9) { p.contract!.wage = Math.max(MIN_WAGE, Math.round(p.contract!.wage * CLUBFIN.PAY_CUT / 1000) * 1000); p.morale = clamp(p.morale - 5, 0, 100); }
      else p.transferListed = true;
    }
    if (top.length) steps.push(`memangkas beban gaji ${top.map((p) => p.handle).join(" dan ")}`);
  }
  if (steps.length && t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} berhemat`, body: `Keuangan ${t.name} memburuk. Klub ${steps.join(", ")}.`, link: `/team/${t.id}` });
}

/** Season end: the owner's share of unused money. */
export function clubDividends(g: GameState) {
  for (const t of aiVct(g)) {
    const extra = t.balance - reserveOf(g, t);
    if (extra > 0) t.balance -= Math.round(extra * CLUBFIN.DIVIDEND);
  }
}

/** A club in debt that drops out of the VCT cannot keep paying league wages: contracts fall to what its
 * home scene carries, and the players it can no longer afford are open to offers. */
export function shedVctWages(g: GameState, t: Team) {
  const market = wageMarket(t);
  for (const id of t.playerIds) {
    const p = g.players[id];
    if (!p?.contract || p.loan) continue;
    const cap = Math.max(12000, wageDemand({ ...p, tier: "challengers" }, g.date, t.reputation, market));
    if (p.contract.wage <= cap) continue;
    p.contract.wage = cap;
    p.transferListed = true;
    p.morale = clamp(p.morale - 8, 0, 100);
  }
}
