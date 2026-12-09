// Sub-regions of the VCT 2027 Opens. A team plays the Opens of its home sub-region (a non-partner
// picks it when it registers and can change it only between seasons); at least three of its five
// starters must be residents of that sub-region, so two imports at most (Riot's 2027 Opens rules).
// Pacific: Thailand, Indonesia and Vietnam have their own Cup Opens but are part of SEA for
// Kickoff; South Asia and Oceania only have the Last Chance Qualifier ("LCQ" lane).
import type { RegionId, Team } from "./types";

export type OpensCycleId = "kickoff" | "cup1" | "cup2";

const SEA = ["ID", "PH", "TH", "VN", "MY", "SG", "KH", "MM", "LA", "BN", "TL"];
const SOUTH_ASIA = ["IN", "PK", "BD", "LK", "NP", "BT", "MV", "AF"];
const OCEANIA = ["AU", "NZ", "FJ", "PG", "WS", "TO"];
const MENA = ["SA", "AE", "EG", "MA", "DZ", "TN", "JO", "KW", "QA", "BH", "OM", "LB", "IQ", "IR", "PS", "SY", "YE", "LY"];

/** Home sub-regions a club can pick, per region. */
export const HOME_POOLS: Record<RegionId, string[]> = {
  pacific: ["Korea", "Japan", "Thailand", "Indonesia", "Vietnam", "Southeast Asia", "South Asia", "Oceania"],
  americas: ["North America", "Brazil", "Latin America"],
  emea: ["Europe", "Türkiye", "MENA"],
  china: ["China"],
};

/** Home sub-region of a country inside a region ("" if the country is not in it). */
export function countryHome(country: string, region: RegionId): string {
  switch (region) {
    case "pacific":
      if (country === "KR") return "Korea";
      if (country === "JP") return "Japan";
      if (country === "TH") return "Thailand";
      if (country === "ID") return "Indonesia";
      if (country === "VN") return "Vietnam";
      if (SEA.includes(country)) return "Southeast Asia";
      if (SOUTH_ASIA.includes(country)) return "South Asia";
      if (OCEANIA.includes(country)) return "Oceania";
      return "";
    case "americas": return country === "BR" ? "Brazil" : ["US", "CA"].includes(country) ? "North America" : "Latin America";
    case "emea": return country === "TR" ? "Türkiye" : MENA.includes(country) ? "MENA" : "Europe";
    default: return "China";
  }
}

/** The Opens lane a home sub-region plays in for a cycle. */
export function laneOf(home: string, region: RegionId, cycle: OpensCycleId): string {
  if (region !== "pacific") return home;
  if (home === "South Asia" || home === "Oceania" || !home) return "LCQ";
  if (cycle === "kickoff" && ["Thailand", "Indonesia", "Vietnam"].includes(home)) return "Southeast Asia";
  return home;
}

/** A club's home sub-region: its own pick, else its country / Challengers league. */
export function teamHome(t: Team): string {
  if (t.homePool && HOME_POOLS[t.region].includes(t.homePool)) return t.homePool;
  const sub = t.subregion ?? "";
  if (HOME_POOLS[t.region].includes(sub)) return sub;
  if (t.region === "pacific" && ["Philippines", "Malaysia", "Singapore"].includes(sub)) return "Southeast Asia";
  return countryHome(t.country ?? "", t.region) || (t.region === "pacific" ? "South Asia" : HOME_POOLS[t.region][0]);
}

/** Is a player (by nationality, within the club's region) a resident of the club's lane? */
export function isLaneResident(p: { nationality: string; residency?: string }, t: Team, cycle: OpensCycleId): boolean {
  if (p.residency && p.residency !== t.region) return false;
  return laneOf(countryHome(p.nationality, t.region), t.region, cycle) === laneOf(teamHome(t), t.region, cycle);
}

/** Opens fixture -> its cycle (null for any other match). */
export function opensCycleOfFixture(compId: string): OpensCycleId | null {
  const m = compId.match(/^t2-(?:oq|pi|po|lcq)-(kickoff|cup1|cup2)-/);
  return m ? (m[1] as OpensCycleId) : null;
}

export const MIN_LANE_RESIDENTS = 3;
