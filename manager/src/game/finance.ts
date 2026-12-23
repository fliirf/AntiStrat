// Money model (GDD "Keuangan, sponsor, dan owner"). Tuned so an average partner team roughly
// breaks even only with some prize money and performance bonus; wages are the main brake.
import type { GameState, Team } from "./types";
import { ledger } from "./inbox";
import { userSponsorYearly } from "./sponsors";
import { fanMerchMul } from "./board";
import { arenaNet, clubFx, infraUpkeep } from "./infra";

export const FIN = {
  // VCT 2027 partners get $600k to $5M a year: a base payment, a performance bonus and team
  // capsule (skin) sales, which follow the club's popularity
  partnerBase: 600000,          // Riot partner payment per year (base)
  capsuleBase: 150000,          // team capsule sales per year, partners only
  capsulePerRep: 70,            // ... plus this per reputation point
  nonPartnerLeague: 0,          // non-partners get milestone pay per event instead (milestonePay)
  bonusPerCP: 50000,            // season-end performance bonus per Championship Point
  sponsorPerRep: 60,            // sponsor value per year per reputation point
  merchPerFan: 0.45,            // merch & content per fan per year
  facilityMonthly: 12000,       // per facility level per month (AI clubs; the user pays per item, infra.ts)
  travelMonthly: 8000,          // base travel & bootcamp per month
  travelPerFacility: 2000,
  backerCover: 0.5,             // share of a non-partner's wages its backers keep paying while it is in the VCT
};

/** Pass g to use the user club's signed sponsor deals instead of the reputation-based flow. */
export function monthlyFlows(t: Team, g?: GameState) {
  const sponsorYear = g && t.id === g.userTeamId ? userSponsorYearly(g) : t.reputation * FIN.sponsorPerRep;
  // a non-partner does not lose its tier-2 backers the day it qualifies: without them reaching the VCT
  // was the surest way into debt (wages, travel and a house against milestone pay alone)
  const w = g && !t.partner && !t.tier ? annualWages(g, t) : null;
  const backers = w ? (w.players + w.staff) * FIN.backerCover : 0;
  return {
    partner: Math.round((t.partner ? FIN.partnerBase + FIN.capsuleBase + t.reputation * FIN.capsulePerRep : FIN.nonPartnerLeague) / 12),
    sponsor: Math.round((sponsorYear + backers) / 12),
    merch: Math.round((t.fans * FIN.merchPerFan * (g && t.id === g.userTeamId ? fanMerchMul(g.board?.fanMood ?? 60) * clubFx(g, t).content : 1)) / 12),
    facilities: g && t.id === g.userTeamId ? -infraUpkeep(t) : -t.facilities * FIN.facilityMonthly,
    travel: -(FIN.travelMonthly + t.facilities * FIN.travelPerFacility),
  };
}

export function annualWages(g: GameState, t: Team) {
  const players = t.playerIds.reduce((s, id) => s + (g.players[id]?.contract?.wage ?? 0), 0);
  const staff = t.staffIds.reduce((s, id) => s + (g.staff[id]?.wage ?? 0), 0);
  return { players, staff };
}

/** Projected result for a full year at current wages, reputation and fans, before prizes and bonus. */
export function projectedYear(g: GameState, t: Team) {
  const m = monthlyFlows(t, g);
  const w = annualWages(g, t);
  const income = (m.partner + m.sponsor + m.merch + (t.id === g.userTeamId ? arenaNet(g, t) : 0)) * 12;
  const costs = -(m.facilities + m.travel) * 12 + w.players + w.staff;
  return { income, costs, net: income - costs };
}

/** VCT 2027 milestone pay for non-partner clubs, paid when the event starts: Kickoff or a Cup
 * $100k, Masters $200k, Champions $400k. */
export function milestonePay(g: GameState, c: import("./types").Competition) {
  const amount = c.id.startsWith("champions") ? 400000 : c.id.startsWith("masters") ? 200000 : 100000;
  const ids = new Set<string>([...(c.seeds ?? []), ...(c.groups?.A ?? []), ...(c.groups?.B ?? []), ...(c.field ?? []), ...(c.swiss ?? []),
    ...Object.values(c.gsl ?? {}).flat()]);
  for (const id of ids) {
    const t = g.teams[id];
    if (!t || t.partner) continue;
    t.balance += amount;
    if (t.id === g.userTeamId) ledger(g, "Milestone pay Riot", amount, `Lolos ke ${c.name}`);
  }
}
