// Challengers league strength, from how each league's teams placed at Ascension (2023-2025).
//
// Inside a Challengers league the numbers are zero-sum: the average player of a weak league posts the
// same K/D as the average player of a strong one. The region offsets (attributes.py) fix this between
// the four VCT regions but not between, say, Korea and South Asia. Ascension is where the leagues meet,
// so a league's mean placement factor there, shrunk toward average, says how much to move its players'
// domestic numbers. Riot seeds Ascension by the same thing ("regions' performance at Ascension").
//
// Placements: vlr.gg / thespike.gg event pages (prize distribution). Only places that are stated on
// those pages are listed; partly known events contribute only their known places.
import DB from "../../src/game/data/realdb.json";

/** Team country (realdb `cc`) -> Challengers league. Unlisted countries use their region's "other". */
const LEAGUE: Record<string, string> = {
  KR: "Korea", JP: "Japan", IN: "South Asia", PK: "South Asia", BD: "South Asia", LK: "South Asia", NP: "South Asia",
  AU: "Oceania", NZ: "Oceania", HK: "HK/TW", TW: "HK/TW", MO: "HK/TW", MN: "SEA",
  ID: "SEA", PH: "SEA", SG: "SEA", MY: "SEA", TH: "SEA", VN: "SEA", KH: "SEA", MM: "SEA", LA: "SEA",
  US: "North America", CA: "North America", BR: "Brazil",
  TR: "Türkiye", FR: "France", BE: "France", DE: "DACH", AT: "DACH", CH: "DACH", ES: "Spain/Italy", PT: "Spain/Italy", IT: "Spain/Italy",
  GB: "Northern Europe", IE: "Northern Europe", SE: "Northern Europe", NO: "Northern Europe", DK: "Northern Europe", FI: "Northern Europe",
  PL: "East", CZ: "East", HU: "East", RU: "East", UA: "East", RS: "East", BG: "East", LT: "East", LV: "East", EE: "East", RO: "East",
  SA: "MENA", AE: "MENA", EG: "MENA", MA: "MENA", TN: "MENA", KW: "MENA", QA: "MENA", JO: "MENA", DZ: "MENA",
  CN: "China",
};
const OTHER: Record<string, string> = { americas: "Latin America", emea: "East", pacific: "SEA", china: "China" };

/** [event, teams in the event, [country, place (mean of a shared range)]...] */
const ASCENSION: [string, number, [string, number][]][] = [
  ["Pacific 2023", 10, [["SG", 1], ["JP", 2], ["PH", 3.5], ["ID", 3.5], ["VN", 5.5], ["AU", 5.5]]],
  ["Pacific 2024", 10, [["KR", 1], ["ID", 2], ["TH", 3], ["JP", 4], ["AU", 5.5], ["SG", 5.5], ["PH", 7.5], ["IN", 7.5], ["HK", 9.5], ["VN", 9.5]]],
  ["Pacific 2025", 10, [["KR", 1], ["KR", 2], ["ID", 3], ["SG", 4], ["PH", 5.5], ["IN", 5.5], ["TH", 7.5], ["TH", 7.5], ["JP", 9.5]]],
  ["Americas 2023", 8, [["US", 1], ["US", 2], ["BR", 3], ["CL", 4], ["BR", 5.5]]],
  ["Americas 2025", 8, [["US", 1], ["US", 2], ["BR", 3], ["US", 4], ["MX", 5.5], ["BR", 5.5], ["AR", 7.5], ["MX", 7.5]]],
  ["EMEA 2023", 10, [["FR", 1]]],
  ["EMEA 2024", 10, [["TR", 2], ["DE", 3]]],
  ["EMEA 2025", 8, [["TR", 1.5], ["TR", 1.5], ["FR", 3.5], ["IT", 3.5], ["FR", 5.5], ["SA", 5.5], ["PL", 7.5], ["GB", 7.5]]],
];
/** Prior weight (in Ascension teams) toward an average league. */
const PRIOR_TEAMS = 3;
/** Rating points per unit of placement factor; same scale as attributes.py REGION_RESULT_SCALE. */
const SCALE = 0.6;

const REGION_OF: Record<string, string> = { "Pacific": "pacific", "Americas": "americas", "EMEA": "emea" };
export const leagueOf = (cc: string | null | undefined, region: string) => (cc && LEAGUE[cc]) || OTHER[region] || "?";

interface DbT { id: string; t: number; r: string; cc: string | null; pl: string[] }
const teams = (DB as unknown as { teams: DbT[] }).teams;

/** Rating offset per "region|league", centred so each region's tier-2 players average zero. */
export function leagueOffsets(): Map<string, { delta: number; n: number; score: number }> {
  const f = new Map<string, number[]>();
  for (const [ev, N, rows] of ASCENSION) {
    const region = REGION_OF[ev.split(" ")[0]];
    for (const [cc, place] of rows) {
      const k = `${region}|${leagueOf(cc, region)}`;
      f.set(k, [...(f.get(k) ?? []), 1 - (place - 1) / (N - 1)]);
    }
  }
  const raw = new Map<string, { delta: number; n: number; score: number }>();
  for (const t of teams) if (t.t === 2) {
    const k = `${t.r}|${leagueOf(t.cc, t.r)}`;
    if (raw.has(k)) continue;
    const xs = f.get(k) ?? [];
    const score = (xs.reduce((s, x) => s + x, 0) + PRIOR_TEAMS * 0.5) / (xs.length + PRIOR_TEAMS);
    raw.set(k, { delta: SCALE * (score - 0.5), n: xs.length, score });
  }
  // centre per region, weighted by tier-2 players
  for (const region of ["americas", "emea", "pacific", "china"]) {
    let s = 0, w = 0;
    for (const t of teams) if (t.t === 2 && t.r === region) { s += raw.get(`${region}|${leagueOf(t.cc, region)}`)!.delta * t.pl.length; w += t.pl.length; }
    const m = w ? s / w : 0;
    for (const [k, v] of raw) if (k.startsWith(region + "|")) v.delta -= m;
  }
  return raw;
}

/** Offset for a tier-2 team's players (0 for others). */
export function teamLeagueDelta(teamId: string, offs = leagueOffsets()): number {
  const t = teams.find((x) => x.id === teamId);
  if (!t || t.t !== 2) return 0;
  return offs.get(`${t.r}|${leagueOf(t.cc, t.r)}`)?.delta ?? 0;
}
