// Host cities. Riot moves every event: Masters and Champions rotate between the four regions and
// regional events (Kickoff, Stage / Cup) travel between cities of their own region. 2026 and 2027
// are the real announced hosts; later years are drawn once from city pools (no city twice in three
// years, Champions cycles Pacific -> EMEA -> China -> Americas as it did 2024-2027) and stored in the
// save so a season's hosts never change after they are announced.
import type { GameState, RegionId } from "./types";
import { Rng } from "./rng";

export interface Host { city: string; country: string }
export interface SeasonHosts {
  masters1: Host; masters2: Host; champions: Host;
  kickoff: Record<RegionId, Host>; stage1: Record<RegionId, Host>; stage2: Record<RegionId, Host>;
}

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];

/** Cities that have hosted, or plausibly could host, a VCT event, by region. */
export const CITY_POOL: Record<RegionId, Host[]> = {
  americas: [
    { city: "Los Angeles", country: "US" }, { city: "Austin", country: "US" }, { city: "Toronto", country: "CA" },
    { city: "São Paulo", country: "BR" }, { city: "Rio de Janeiro", country: "BR" }, { city: "Mexico City", country: "MX" },
    { city: "Santiago", country: "CL" }, { city: "Buenos Aires", country: "AR" }, { city: "New York", country: "US" },
  ],
  emea: [
    { city: "Berlin", country: "DE" }, { city: "London", country: "GB" }, { city: "Paris", country: "FR" },
    { city: "Madrid", country: "ES" }, { city: "Valencia", country: "ES" }, { city: "Istanbul", country: "TR" },
    { city: "Warsaw", country: "PL" }, { city: "Copenhagen", country: "DK" }, { city: "Riyadh", country: "SA" },
  ],
  pacific: [
    { city: "Seoul", country: "KR" }, { city: "Tokyo", country: "JP" }, { city: "Bangkok", country: "TH" },
    { city: "Manila", country: "PH" }, { city: "Jakarta", country: "ID" }, { city: "Singapore", country: "SG" },
    { city: "Chiba", country: "JP" }, { city: "Ho Chi Minh City", country: "VN" },
  ],
  china: [
    { city: "Shanghai", country: "CN" }, { city: "Shenzhen", country: "CN" }, { city: "Hangzhou", country: "CN" },
    { city: "Wuhan", country: "CN" }, { city: "Chengdu", country: "CN" }, { city: "Beijing", country: "CN" },
  ],
};

const H = (city: string, country: string): Host => ({ city, country });

/** Announced hosts. 2026: Masters Santiago, Masters London, Champions Shanghai. 2027 (Riot, Oct 2026):
 * Kickoff São Paulo / Berlin / Bangkok / Hangzhou, Masters Seoul and Valencia, Champions Austin,
 * Cup 1 Mexico City / Warsaw / Manila / Wuhan, Cup 2 Rio / Istanbul / Tokyo / Shanghai. */
export const KNOWN_HOSTS: Record<number, SeasonHosts> = {
  2027: {
    masters1: H("Seoul", "KR"), masters2: H("Valencia", "ES"), champions: H("Austin", "US"),
    kickoff: { americas: H("São Paulo", "BR"), emea: H("Berlin", "DE"), pacific: H("Bangkok", "TH"), china: H("Hangzhou", "CN") },
    stage1: { americas: H("Mexico City", "MX"), emea: H("Warsaw", "PL"), pacific: H("Manila", "PH"), china: H("Wuhan", "CN") },
    stage2: { americas: H("Rio de Janeiro", "BR"), emea: H("Istanbul", "TR"), pacific: H("Tokyo", "JP"), china: H("Shanghai", "CN") },
  },
};

/** Champions host region by year: Seoul 2024, Paris 2025, Shanghai 2026, Austin 2027, then repeat. */
export function championsRegion(year: number): RegionId {
  const cycle: RegionId[] = ["pacific", "emea", "china", "americas"];
  return cycle[(((year - 2024) % 4) + 4) % 4];
}

/** Per-save salt so two careers do not share the same future hosts. */
export function saltOf(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function seedFor(year: number, salt: number) { return ((year * 2654435761) ^ salt) >>> 0 || 1; }

/** Every host used in the three seasons before `year`, from the save (or known table). */
function recentCities(g: GameState | null, year: number): Set<string> {
  const out = new Set<string>();
  for (let y = year - 3; y < year; y++) {
    const h = g?.hosts?.[y] ?? KNOWN_HOSTS[y];
    if (!h) continue;
    for (const x of [h.masters1, h.masters2, h.champions]) out.add(x.city);
    for (const r of REGIONS) for (const k of ["kickoff", "stage1", "stage2"] as const) out.add(h[k][r].city);
  }
  return out;
}

function draw(rng: Rng, pool: Host[], avoid: Set<string>): Host {
  const fresh = pool.filter((c) => !avoid.has(c.city));
  const pick = rng.pick(fresh.length ? fresh : pool);
  avoid.add(pick.city);
  return pick;
}

/** Hosts for a season: the save's stored entry, the announced table, or a fresh draw. */
export function generateHosts(g: GameState | null, year: number, salt = 0): SeasonHosts {
  const stored = g?.hosts?.[year];
  if (stored) return stored;
  if (KNOWN_HOSTS[year]) return KNOWN_HOSTS[year];
  const rng = new Rng(seedFor(year, salt));
  const avoid = recentCities(g, year);
  const champ = championsRegion(year);
  // the two Masters go to two different regions, neither the Champions region
  const others = rng.shuffle(REGIONS.filter((r) => r !== champ));
  const masters1 = draw(rng, CITY_POOL[others[0]], avoid);
  const masters2 = draw(rng, CITY_POOL[others[1]], avoid);
  const champions = draw(rng, CITY_POOL[champ], avoid);
  const per = () => Object.fromEntries(REGIONS.map((r) => [r, draw(rng, CITY_POOL[r], avoid)])) as Record<RegionId, Host>;
  return { masters1, masters2, champions, kickoff: per(), stage1: per(), stage2: per() };
}

/** Store and return the season's hosts (idempotent). */
export function ensureHosts(g: GameState, year: number): SeasonHosts {
  g.hosts ??= {};
  if (!g.hosts[year]) g.hosts[year] = generateHosts(g, year, saltOf(g.saveId));
  return g.hosts[year];
}

export const eventName = (kind: "masters1" | "masters2" | "champions", h: SeasonHosts, year: number) =>
  kind === "champions" ? `VCT Champions ${h.champions.city} ${year}` : `Masters ${h[kind].city} ${year}`;
