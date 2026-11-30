// Money model (GDD "Keuangan, sponsor, dan owner"). Tuned so an average partner team roughly
// breaks even only with some prize money and performance bonus; wages are the main brake.
import type { GameState, Team } from "./types";
import { userSponsorYearly } from "./sponsors";
import { fanMerchMul } from "./board";

export const FIN = {
  partnerBase: 900000,          // Riot partner payment per year (base)
  bonusPerCP: 30000,            // season-end performance bonus per Championship Point
  sponsorPerRep: 60,            // sponsor value per year per reputation point
  merchPerFan: 0.45,            // merch & content per fan per year
  facilityMonthly: 12000,       // per facility level per month
  travelMonthly: 8000,          // base travel & bootcamp per month
  travelPerFacility: 2000,
};

/** Pass g to use the user club's signed sponsor deals instead of the reputation-based flow. */
export function monthlyFlows(t: Team, g?: GameState) {
  const sponsorYear = g && t.id === g.userTeamId ? userSponsorYearly(g) : t.reputation * FIN.sponsorPerRep;
  return {
    partner: Math.round(FIN.partnerBase / 12),
    sponsor: Math.round(sponsorYear / 12),
    merch: Math.round((t.fans * FIN.merchPerFan * (g && t.id === g.userTeamId ? fanMerchMul(g.board?.fanMood ?? 60) : 1)) / 12),
    facilities: -t.facilities * FIN.facilityMonthly,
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
  const income = (m.partner + m.sponsor + m.merch) * 12;
  const costs = -(m.facilities + m.travel) * 12 + w.players + w.staff;
  return { income, costs, net: income - costs };
}
