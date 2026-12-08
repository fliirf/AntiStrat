// The tier-2 circuit: third-party cups run by tournament organisers, community leagues and LAN
// operators. The official tier-2 path only covers part of the year (VCT 2027: the Open Qualifier in
// Nov-Dec, the Opens play-ins Jan-Mar and May-Jul, the Open Playoffs before each Cup; Challengers
// splits and Ascension in the older rules), and only the best clubs of an area get a place. Everyone
// else, and everyone in the long gap after the Opens (Aug-Oct) and in the offseason, plays these cups
// for prize money and exposure, which is what keeps a tier-2 organisation alive.
//
// Cups are played in one weekend with the light tier-2 model (challengers.ts) and kept as a compact
// log (bracket finals only) to spare the save.
import { isAcademyTeam, play, setSeriesLabel } from "./challengers";
import { REGION_NAMES } from "./data/countries";
import { addMsg, ledger } from "./inbox";
import { computeCA } from "./player";
import type { Rng } from "./rng";
import type { ChSeries, GameState, RegionId, Team } from "./types";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];

export interface CircuitCup {
  id: string; name: string; region: RegionId; date: string;
  size: 8 | 16; prize: number; lan: boolean;
  top: string[];                 // champion, runner-up, semifinalists
  final?: [number, number];
  entrants: number;
}
export interface CircuitState { season: number; cups: CircuitCup[]; prev?: CircuitCup[] }

/** Regional organisers. Names are generic (no real organiser is implied). */
const ORGS: Record<RegionId, string[]> = {
  americas: ["Americas Open Cup", "LATAM Clash", "North America Showdown", "Brazil Masters Cup", "Southern Cone Invitational"],
  emea: ["EMEA Open Cup", "Nordic Clash", "Iberia Showdown", "DACH Masters Cup", "MENA Invitational", "Eastern Europe Series"],
  pacific: ["Pacific Open Cup", "SEA Clash", "Japan Showdown", "Korea Masters Cup", "South Asia Invitational", "Oceania Series"],
  china: ["China Open Cup", "Huadong Clash", "Huanan Showdown", "Xibu Masters Cup"],
};

interface Slot { md: string; prev?: boolean; size: 8 | 16; prize: number; lan?: boolean }
/** One season's cups per region (season `s` runs Nov s-1 to Oct s). Most of them sit in the gaps of
 * the official calendar: the offseason, April between the play-ins, and August to October. */
const SLOTS: Slot[] = [
  { md: "11-21", prev: true, size: 16, prize: 30000 },
  { md: "12-12", prev: true, size: 16, prize: 60000, lan: true },
  { md: "01-09", size: 8, prize: 20000 },
  { md: "02-20", size: 8, prize: 10000 },   // during the play-ins: for clubs without a place
  { md: "04-10", size: 16, prize: 30000 },
  { md: "06-12", size: 8, prize: 10000 },   // during the play-ins: for clubs without a place
  { md: "07-24", size: 8, prize: 20000 },
  { md: "08-14", size: 16, prize: 60000, lan: true },
  { md: "09-04", size: 16, prize: 30000 },
  { md: "09-25", size: 8, prize: 20000 },
  { md: "10-16", size: 16, prize: 40000 },
];
const SPLIT: Record<8 | 16, number[]> = { 8: [0.5, 0.25, 0.125, 0.125], 16: [0.4, 0.2, 0.1, 0.1, 0.05, 0.05, 0.05, 0.05] };

const slotDate = (s: number, sl: Slot) => `${sl.prev ? s - 1 : s}-${sl.md}`;
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** The season's cup dates (for the calendar screen). */
export const circuitDates = (season: number) => SLOTS.map((sl) => slotDate(season, sl));

const strength = (g: GameState, t: Team) => {
  const cas = t.playerIds.map((id) => g.players[id]).filter(Boolean).map(computeCA).sort((a, b) => b - a).slice(0, 5);
  return cas.length ? cas.reduce((x, y) => x + y, 0) / 5 : 0;
};

/** Clubs with an official tier-2 match within the cup weekend. */
function booked(g: GameState, from: string, to: string) {
  const out = new Set<string>();
  for (const lg of g.challengers?.leagues ?? []) for (const s of lg.series) if (s.date >= from && s.date <= to) { out.add(s.a); out.add(s.b); }
  for (const a of Object.values(g.challengers?.ascension ?? {})) for (const s of a?.series ?? []) if (s.date >= from && s.date <= to) { out.add(s.a); out.add(s.b); }
  return out;
}

/** Daily: run the cups that start today. */
export function circuitDaily(g: GameState, rng: Rng) {
  if (g.circuit?.season !== g.season) g.circuit = { season: g.season, cups: [], prev: g.circuit?.cups };
  const i = SLOTS.findIndex((sl) => slotDate(g.season, sl) === g.date);
  if (i < 0) return;
  const sl = SLOTS[i];
  const busy = booked(g, addDays(g.date, -1), addDays(g.date, 2));
  const inLeague = new Set((g.challengers?.leagues ?? []).flatMap((l) => l.teams));
  for (const r of REGIONS) {
    // a non-partner VCT user can sign up too (g.circuitOptIn) when it has no VCT match that weekend
    const userFree = !g.fixtures.some((f) => !f.result && !f.compId.startsWith("t2-") && (f.home === g.userTeamId || f.away === g.userTeamId) && f.date >= addDays(g.date, -1) && f.date <= addDays(g.date, 2));
    const pool = Object.values(g.teams).filter((t) => (t.tier === 2 || (t.id === g.userTeamId && !t.tier && !t.partner && g.circuitOptIn && userFree)) && t.region === r && !t.defunct && t.playerIds.length >= 5
      && t.academyOf !== g.userTeamId && !busy.has(t.id));
    // a big region runs two cups on the same weekend in different areas
    const cups = pool.length >= 40 && sl.size === 8 ? 2 : 1;
    let left = pool;
    for (let k = 0; k < cups; k++) {
      // invitations: the strongest names for the LANs, open sign-ups otherwise; clubs without an
      // official place are hungrier for the dates and the money
      const scored = left.map((t) => ({ t, w: (sl.lan ? strength(g, t) * 2 + t.reputation / 60 : 50 + strength(g, t) * 0.4)
        * (inLeague.has(t.id) ? 1 : 1.4) * (0.6 + rng.next() * 0.8) * (isAcademyTeam(t) ? 0.6 : 1) }));
      // a tier-2 user signs up for every open cup; a LAN invite still has to be earned
      for (const x of scored) if (x.t.id === g.userTeamId && !sl.lan) x.w = 1e9;
      scored.sort((a, b) => b.w - a.w);
      const field = scored.slice(0, sl.size).map((x) => x.t);
      if (field.length < 4) break;
      left = left.filter((t) => !field.includes(t));
      const names = ORGS[r];
      const name = `${sl.lan ? `${REGION_NAMES[r]} LAN Finals` : names[(i + k * 3) % names.length]} ${g.season}${sl.lan ? "" : ` #${i + 1}`}`;
      runCup(g, rng, { id: `cc-${r}-${g.season}-${i}${k ? `-${k}` : ""}`, name, region: r, date: g.date, size: sl.size, prize: sl.prize * (r === "china" ? 1.2 : 1), lan: !!sl.lan, top: [], entrants: field.length }, field);
    }
  }
}

function runCup(g: GameState, rng: Rng, cup: CircuitCup, field: Team[]) {
  // seeded by strength, single elimination Bo3, Bo5 final
  setSeriesLabel(cup.name);
  let alive = [...field].sort((a, b) => strength(g, b) - strength(g, a)).map((t) => t.id);
  const out: string[][] = [];
  let day = 0;
  while (alive.length > 1) {
    const n = 2 ** Math.ceil(Math.log2(alive.length));
    const next = alive.slice(0, n - alive.length);
    const rest = alive.slice(n - alive.length);
    const losers: string[] = [];
    for (let j = 0; j < rest.length / 2; j++) {
      const s: ChSeries = { a: rest[j], b: rest[rest.length - 1 - j], date: addDays(cup.date, Math.min(day, 1)), round: rest.length === 2 ? "Final" : rest.length === 4 ? "Semifinal" : rest.length === 8 ? "Perempat final" : `Babak ${rest.length}` };
      play(g, rng, s, rest.length === 2 ? 5 : 3);
      next.push(s.winner!);
      losers.push(s.winner === s.a ? s.b : s.a);
      if (rest.length === 2) cup.final = [Math.max(...s.score!), Math.min(...s.score!)];
    }
    out.unshift(losers);
    alive = next;
    day++;
  }
  const order = [alive[0], ...out.flat()];
  cup.top = order.slice(0, 4);
  const split = SPLIT[cup.size];
  order.forEach((id, k) => {
    const t = g.teams[id];
    if (!t) return;
    const money = Math.round(cup.prize * (split[k] ?? 0) / 500) * 500;
    t.balance += money;
    if (id === g.userTeamId && money) ledger(g, "Hadiah turnamen", money, cup.name);
    const rep = k === 0 ? (cup.lan ? 40 : 20) : k === 1 ? (cup.lan ? 20 : 10) : k < 4 ? 4 : 0;
    t.reputation += rep;
    if (k === 0) t.history = [`Juara ${cup.name}`, ...(t.history ?? [])].slice(0, 40);
  });
  g.circuit!.cups.push(cup);
  if (field.some((t) => t.id === g.userTeamId)) {
    const k = order.indexOf(g.userTeamId);
    addMsg(g, { from: "Manajemen", kind: "match", subject: `${cup.name}: ${k === 0 ? "juara!" : k === 1 ? "runner-up" : k < 4 ? "semifinal" : "tersingkir"}`,
      body: `Hasil ${cup.name} (${cup.entrants} tim, hadiah total $${Math.round(cup.prize / 1000)}k): ${k === 0 ? "kita juara" : `kita finis #${k + 1}`}. Juara: ${g.teams[order[0]]?.name}.`, link: "/challengers/sirkuit" });
  }
  if (cup.region === g.region && cup.lan) {
    const w = g.teams[order[0]], ru = g.teams[order[1]];
    addMsg(g, { from: "Media", kind: "news", subject: `${w?.name} juara ${cup.name}`,
      body: `${w?.name} mengalahkan ${ru?.name} ${cup.final?.join("-")} di final dan membawa pulang $${Math.round(cup.prize * split[0] / 1000)}k. Untuk klub tier 2, hadiah seperti ini menentukan apakah gaji bulan depan bisa dibayar.`, link: "/challengers" });
  }
}

/** Prize money a club has won from podium finishes on the circuit this season. */
export function circuitEarnings(g: GameState, teamId: string) {
  let sum = 0;
  for (const c of g.circuit?.cups ?? []) {
    const k = c.top.indexOf(teamId);
    if (k >= 0) sum += Math.round(c.prize * SPLIT[c.size][k] / 500) * 500;
  }
  return sum;
}
