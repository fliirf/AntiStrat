// The tier-2 circuit: third-party cups run by tournament organisers, community leagues and LAN
// operators. The official tier-2 path only covers part of the year (VCT 2027: the Open Qualifier in
// Nov-Dec, the Opens play-ins Jan-Mar and May-Jul, the Open Playoffs before each Cup; Challengers
// splits and Ascension in the older rules), and only the best clubs of an area get a place. Everyone
// else, and everyone in the long gap after the Opens (Aug-Oct) and in the offseason, plays these cups
// for prize money and exposure, which is what keeps a tier-2 organisation alive.
//
// Real tier-2 cups are online brackets over a week or two; here a cup is a Competition (tier2events.ts)
// with an 8-team double elimination (16 teams: a Bo3 round of 16 first), Bo3 with a Bo5 grand final.
// The user's matches are played like any match; AI-vs-AI ones use the light tier-2 model. A compact
// log of each cup (podium, final score) stays in g.circuit for the Sirkuit screen.
import { isAcademyTeam } from "./challengers";
import { onTier2Done } from "./tier2events";
import { REGION_NAMES } from "./data/countries";
import { addMsg, ledger } from "./inbox";
import { computeCA } from "./player";
import type { Rng } from "./rng";
import type { GameState, RegionId, Team } from "./types";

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
  { md: "11-30", prev: true, size: 16, prize: 30000 },
  { md: "12-13", prev: true, size: 16, prize: 60000, lan: true },
  { md: "01-09", size: 8, prize: 20000 },
  { md: "02-20", size: 8, prize: 10000 },   // during the play-ins: for clubs without a place
  { md: "04-25", size: 16, prize: 30000 },
  { md: "06-12", size: 8, prize: 10000 },   // during the play-ins: for clubs without a place
  { md: "07-27", size: 8, prize: 20000 },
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

/** Clubs already in a tier-2 bracket that is not finished, or with a match in the next ten days. */
function booked(g: GameState, from: string, to: string) {
  const out = new Set<string>();
  for (const c of g.comps) if (c.tier2 && c.status !== "done") for (const id of c.seeds ?? []) out.add(id);
  for (const f of g.fixtures) if (!f.result && f.date >= from && f.date <= to) { out.add(f.home); out.add(f.away); }
  return out;
}

/** Daily: run the cups that start today. */
export function circuitDaily(g: GameState, rng: Rng) {
  if (g.circuit?.season !== g.season) g.circuit = { season: g.season, cups: [], prev: g.circuit?.cups };
  const i = SLOTS.findIndex((sl) => slotDate(g.season, sl) === g.date);
  if (i < 0) return;
  const sl = SLOTS[i];
  const busy = booked(g, g.date, addDays(g.date, 10));
  const inLeague = new Set((g.challengers?.leagues ?? []).flatMap((l) => l.teams));
  for (const r of REGIONS) {
    // a non-partner VCT user can sign up too (g.circuitOptIn) when it has no VCT match that weekend
    const userFree = !busy.has(g.userTeamId);
    const pool = Object.values(g.teams).filter((t) => (t.tier === 2 || (t.id === g.userTeamId && !t.tier && !t.partner && g.circuitOptIn && userFree)) && t.region === r && !t.defunct && t.playerIds.length >= 5
      && t.academyOf !== g.userTeamId && !t.youth && !busy.has(t.id));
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
      const size: 8 | 16 = scored.length >= 16 && sl.size === 16 ? 16 : 8;
      const field = scored.slice(0, size).map((x) => x.t);
      if (field.length < 8) break;
      left = left.filter((t) => !field.includes(t));
      const names = ORGS[r];
      const name = `${sl.lan ? `${REGION_NAMES[r]} LAN Finals` : names[(i + k * 3) % names.length]} ${g.season}${sl.lan ? "" : ` #${i + 1}`}`;
      startCup(g, { id: `cc-${r}-${g.season}-${i}${k ? `-${k}` : ""}`, name, region: r, date: g.date, size, prize: sl.prize * (r === "china" ? 1.2 : 1), lan: !!sl.lan, top: [], entrants: field.length }, field);
    }
  }
}

function startCup(g: GameState, cup: CircuitCup, field: Team[]) {
  const seeds = [...field].sort((a, b) => strength(g, b) - strength(g, a)).map((t) => t.id);
  const split = SPLIT[cup.size];
  g.comps.push({ id: `t2-${cup.id}`, name: cup.name, short: "Sirkuit", kind: "event", start: cup.date, end: addDays(cup.date, cup.size === 16 ? 9 : 8),
    status: "upcoming", format: cup.size === 16 ? "de16" : "de8", seeds, region: cup.region,
    prize: split.map((x) => Math.round(cup.prize * x / 500) * 500), tier2: { kind: "circuit", prize: cup.prize, lan: cup.lan } });
  if (seeds.includes(g.userTeamId)) addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `Kita main di ${cup.name}`,
    body: `${cup.size} tim, double elimination${cup.size === 16 ? " setelah babak 16 besar" : ""}, Bo3 dan grand final Bo5. Hadiah total $${Math.round(cup.prize / 1000)}k. Pertandingannya kamu mainkan sendiri seperti match biasa.`, link: `/competitions/t2-${cup.id}` });
}

onTier2Done("circuit", (g, _rng, c, order) => {
  const size = (c.format === "de16" ? 16 : 8) as 8 | 16;
  const lan = !!c.tier2?.lan;
  const gf = g.fixtures.find((f) => f.compId === c.id && f.round === "Grand Final");
  const cup: CircuitCup = { id: c.id.slice(3), name: c.name, region: c.region!, date: c.start, size, prize: c.tier2?.prize ?? 0, lan, top: order.slice(0, 4),
    final: gf?.result ? [Math.max(...gf.result.score), Math.min(...gf.result.score)] : undefined, entrants: c.seeds?.length ?? size };
  order.forEach((id, k) => {
    const t = g.teams[id];
    if (!t) return;
    const money = c.prize?.[k] ?? 0;
    t.balance += money;
    if (id === g.userTeamId && money) ledger(g, "Hadiah turnamen", money, cup.name);
    t.reputation += k === 0 ? (lan ? 40 : 20) : k === 1 ? (lan ? 20 : 10) : k < 4 ? 4 : 0;
    if (k === 0) t.history = [`Juara ${cup.name}`, ...(t.history ?? [])].slice(0, 40);
  });
  if (g.circuit?.season !== g.season) g.circuit = { season: g.season, cups: [], prev: g.circuit?.cups };
  g.circuit.cups.push(cup);
  if (order.includes(g.userTeamId)) {
    const k = order.indexOf(g.userTeamId);
    const won = c.prize?.[k] ?? 0;
    // sponsor contracts carry a performance clause, and a title brings new fans
    const u = g.teams[g.userTeamId];
    const bonus = k === 0 ? (lan ? 8000 : 3000) : k === 1 ? (lan ? 3000 : 1000) : 0;
    const fans = k === 0 ? (lan ? 4000 : 1500) : k === 1 ? (lan ? 1500 : 500) : k < 4 ? 200 : 0;
    if (bonus) { u.balance += bonus; ledger(g, "Bonus sponsor", bonus, `Bonus prestasi ${cup.name}`); }
    u.fans += fans;
    addMsg(g, { from: "Manajemen", kind: "match", subject: `${cup.name}: ${k === 0 ? "juara!" : `finis ${c.placings?.[g.userTeamId]}`}`,
      body: `Hasil ${cup.name} (${cup.entrants} tim, hadiah total $${Math.round(cup.prize / 1000)}k): ${k === 0 ? "kita juara" : `kita finis ${c.placings?.[g.userTeamId]}`}${won ? `, hadiah $${Math.round(won / 1000)}k` : ""}${bonus ? `, bonus sponsor $${Math.round(bonus / 1000)}k` : ""}${fans ? `, fans +${fans.toLocaleString("id-ID")}` : ""}. Juara: ${g.teams[order[0]]?.name}.`, link: `/competitions/${c.id}` });
  }
  if (cup.region === g.region && lan) {
    const w = g.teams[order[0]], ru = g.teams[order[1]];
    addMsg(g, { from: "Media", kind: "news", subject: `${w?.name} juara ${cup.name}`,
      body: `${w?.name} mengalahkan ${ru?.name} ${cup.final?.join("-")} di grand final dan membawa pulang $${Math.round((c.prize?.[0] ?? 0) / 1000)}k. Untuk klub tier 2, hadiah seperti ini menentukan apakah gaji bulan depan bisa dibayar.`, link: "/challengers/sirkuit" });
  }
});

/** Prize money a club has won from podium finishes on the circuit this season. */
export function circuitEarnings(g: GameState, teamId: string) {
  let sum = 0;
  for (const c of g.circuit?.cups ?? []) {
    const k = c.top.indexOf(teamId);
    if (k >= 0) sum += Math.round(c.prize * SPLIT[c.size][k] / 500) * 500;
  }
  return sum;
}
