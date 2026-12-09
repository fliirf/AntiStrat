// Sub-regions of the VCT 2027 Opens. A team plays the Opens of its home sub-region (a non-partner
// picks it when it registers and can change it only between seasons); at least three of its five
// starters must be residents of that sub-region, so two imports at most (Riot's 2027 Opens rules).
// Pacific: Thailand, Indonesia and Vietnam have their own Cup Opens but are part of SEA for
// Kickoff; South Asia and Oceania only have the Last Chance Qualifier ("LCQ" lane).
import { COUNTRIES } from "./data/countries";
import type { GameState, RegionId, Team } from "./types";

export type OpensCycleId = "kickoff" | "cup1" | "cup2";

const SEA = ["ID", "PH", "TH", "VN", "MY", "SG", "KH", "MM", "LA", "BN", "TL", "MN", "TW", "HK", "MO"];
const SOUTH_ASIA = ["IN", "PK", "BD", "LK", "NP", "BT", "MV", "AF"];
const OCEANIA = ["AU", "NZ", "FJ", "PG", "WS", "TO"];
const LATAM_SOUTH = ["AR", "CL", "UY", "PY", "BO"];
const MENA = ["SA", "AE", "EG", "MA", "DZ", "TN", "JO", "KW", "QA", "BH", "OM", "LB", "IQ", "IR", "PS", "SY", "YE", "LY"];

/** Home sub-regions a club can pick, per region. */
export const HOME_POOLS: Record<RegionId, string[]> = {
  pacific: ["Korea", "Japan", "Thailand", "Indonesia", "Vietnam", "Southeast Asia", "South Asia", "Oceania"],
  americas: ["North America", "Brazil", "LATAM North", "LATAM South"],
  emea: ["Europe", "Türkiye", "MENA"],
  china: ["China"],
};

/** Home sub-region of a country inside a region ("" if the country is not in it). */
export function countryHome(country: string, region: RegionId): string {
  const known = COUNTRIES[country]?.region;
  if (known && known !== region) return "";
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
    case "americas": return country === "BR" ? "Brazil" : ["US", "CA"].includes(country) ? "North America" : LATAM_SOUTH.includes(country) ? "LATAM South" : "LATAM North";
    case "emea": return country === "TR" ? "Türkiye" : MENA.includes(country) ? "MENA" : "Europe";
    default: return "China";
  }
}

/** The Opens lane a home sub-region plays in for a cycle. */
export function laneOf(home: string, region: RegionId, cycle: OpensCycleId): string {
  if (region === "americas") return home === "LATAM North" || home === "LATAM South" ? "Latin America" : home;
  if (region !== "pacific") return home;
  if (home === "South Asia" || home === "Oceania" || !home) return "LCQ";
  if (cycle === "kickoff" && ["Thailand", "Indonesia", "Vietnam"].includes(home)) return "Southeast Asia";
  return home;
}

/** A club's home sub-region: its own pick, else its country / Challengers league. */
export function teamHome(t: Team): string {
  if (t.homePool && HOME_POOLS[t.region].includes(t.homePool)) return t.homePool;
  if (t.region === "china") return "China";
  const byCountry = t.country ? countryHome(t.country, t.region) : "";
  if (byCountry) return byCountry;
  const sub = t.subregion ?? "";
  if (HOME_POOLS[t.region].includes(sub)) return sub;
  if (t.region === "pacific" && ["Philippines", "Malaysia", "Singapore"].includes(sub)) return "Southeast Asia";
  return t.region === "pacific" ? "South Asia" : HOME_POOLS[t.region][0];
}

/** Residency granted by Riot outside the player's nationality (2027 roster season). */
const RESIDENT_OVERRIDES: Record<string, string> = { Jemkin: "Indonesia", something: "Southeast Asia" };

/** The home sub-region a player is a resident of, within a region ("" if none). */
export function playerHome(p: { handle?: string; nationality: string; residency?: string }, region: RegionId): string {
  const ov = p.handle ? RESIDENT_OVERRIDES[p.handle] : undefined;
  if (ov && HOME_POOLS[region].includes(ov)) return ov;
  if (p.residency && p.residency !== region) return "";
  return countryHome(p.nationality, region);
}

/** Article 108 (2027): a resident of the team's home sub-region ("Pacific-Indonesia"), not just its region. */
export function isHomeResident(p: { handle?: string; nationality: string; residency?: string }, t: Team): boolean {
  if (t.region === "china") return !p.residency || p.residency === "china";
  return playerHome(p, t.region) === teamHome(t);
}

/** Does a player take an import slot in this team's starting five? Real 2027 world: by home
 * sub-region (a Filipino or a Korean is an import at an Indonesian club); otherwise by region. */
export function isImport(g: { world?: string; ruleset?: string }, p: { handle?: string; nationality: string; residency?: string; legacyExc?: string }, t: Team): boolean {
  if (g.world === "asli" && g.ruleset === "2027") return p.legacyExc !== t.id && !isHomeResident(p, t);
  return p.residency !== t.region;
}

/** Opens fixture -> its cycle (null for any other match). */
export function opensCycleOfFixture(compId: string): OpensCycleId | null {
  const m = compId.match(/^t2-(?:oq|pi|po|lcq)-(kickoff|cup1|cup2)-/);
  return m ? (m[1] as OpensCycleId) : null;
}

export const MIN_LANE_RESIDENTS = 3;

/**
 * Real world, VCT 2027: every club gets a home sub-region. A partner's is its organisation's country
 * when that country is in the region (else its roster's majority); any other club's is its roster's
 * majority (club HQ data is often off: an Argentine org listed in Mexico). A partner's imports at
 * the start of 2027 hold a legacy exception (Articles 109-112) while they stay at that club.
 */
export function assignHomes(g: GameState): boolean {
  if (g.world !== "asli" || g.ruleset !== "2027" || g.homesAssigned) return false;
  for (const t of Object.values(g.teams)) {
    if (t.region !== "china" && !t.homePool) {
      const cnt = new Map<string, number>();
      for (const id of t.playerIds) { const p = g.players[id]; const h = p ? playerHome(p, t.region) : ""; if (h) cnt.set(h, (cnt.get(h) ?? 0) + 1); }
      const best = [...cnt].sort((a, b) => b[1] - a[1])[0];
      const own = t.country ? countryHome(t.country, t.region) : "";
      if ((t.partner || t.id.startsWith("org-user-")) && own) t.homePool = own;
      else if (best && (best[1] >= 3 || best[1] > (cnt.get(own || teamHome(t)) ?? 0))) t.homePool = best[0];
      else t.homePool = teamHome(t);
    }
    if (t.partner) for (const id of t.playerIds) { const p = g.players[id]; if (p && !isHomeResident(p, t)) p.legacyExc = t.id; }
  }
  g.homesAssigned = true;
  return true;
}

/** Pay level of a tier-2 scene relative to North America (VCT partners pay league rates everywhere).
 * Tier-2 salaries follow local living costs: a top Indonesian or Filipino tier-2 player earns about
 * $1-2k a month, a North American one several times that. */
const WAGE_MARKET: Record<string, number> = {
  "North America": 1, Brazil: 0.45, "LATAM North": 0.4, "LATAM South": 0.4, "Latin America": 0.4,
  Europe: 0.8, "Türkiye": 0.5, MENA: 0.6,
  Korea: 0.75, Japan: 0.8, Thailand: 0.35, Indonesia: 0.35, Vietnam: 0.35, "Southeast Asia": 0.4, "South Asia": 0.3, Oceania: 0.7,
  China: 0.8,
};
/** Wage multiplier of a club's market: 1 for VCT league teams, the local tier-2 level otherwise. */
export function wageMarket(t?: Team | null): number {
  if (!t || !t.tier) return 1;
  return WAGE_MARKET[teamHome(t)] ?? 0.6;
}
/** Wage multiplier for an unattached player: his home scene. */
export function playerWageMarket(p: { handle?: string; nationality: string; residency?: string }): number {
  return WAGE_MARKET[playerHome(p, (p.residency ?? COUNTRIES[p.nationality]?.region ?? "americas") as RegionId)] ?? 0.6;
}
