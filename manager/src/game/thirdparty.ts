// Third-party offseason events (December, before Kickoff). Invitational single-elimination brackets
// run by organisers outside the VCT: prize money, reputation and fans, match practice for new
// rosters. No Championship Points, no roster lock, no milestone pay.
// Line-up modelled on the 2026 offseason (thespike.gg, "VALORANT offseason events to watch ahead of
// the 2027 season"): Shanghai Esports Masters, Radiant International Invitational (Xiamen),
// Red Bull Home Ground (Los Angeles), Project Blender Phase 3 (Paris).
import { addDays, ageOn } from "./dates";
import { REGION_NAMES } from "./data/countries";
import { addMsg, ledger, newId } from "./inbox";
import { recordResult } from "./history";
import { computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import type { Competition, Fixture, GameState, RegionId, Team } from "./types";

interface Def { key: string; name: string; short: string; md: string; days: number; city: string; country: string; size: number; prize: number[];
  // invitations per region (best available by reputation, then a little luck), filled up from `fill`
  invites: Partial<Record<RegionId, number>>; fill: RegionId[]; tier2?: boolean }

const DEFS: Def[] = [
  { key: "sem", name: "Shanghai Esports Masters", short: "SEM", md: "12-05", days: 1, city: "Shanghai", country: "CN", size: 4, prize: [40000, 20000, 10000, 10000],
    invites: { china: 3 }, fill: ["pacific", "emea", "americas"] },
  { key: "radiant", name: "Radiant International Invitational", short: "Radiant", md: "12-07", days: 5, city: "Xiamen", country: "CN", size: 6, prize: [60000, 30000, 15000, 15000, 7500, 7500],
    invites: { china: 3, pacific: 1, americas: 1, emea: 1 }, fill: ["china"] },
  { key: "rbhg", name: "Red Bull Home Ground", short: "RBHG", md: "12-10", days: 3, city: "Los Angeles", country: "US", size: 8, prize: [40000, 20000, 10000, 10000, 5000, 5000, 5000, 5000],
    invites: { americas: 5, emea: 1, pacific: 1, china: 1 }, fill: ["americas"] },
  { key: "blender", name: "Project Blender", short: "Blender", md: "12-18", days: 2, city: "Paris", country: "FR", size: 8, prize: [20000, 10000, 5000, 5000, 2500, 2500, 2500, 2500],
    invites: { emea: 8 }, fill: ["emea"], tier2: true },
];

export const THIRD_PARTY_RE = new RegExp(DEFS.map((d) => d.name).join("|"), "i");

/** The offseason events that lead into `season` (they are played in December of the year before). */
export function thirdPartyComps(season: number, after: string): Competition[] {
  const y = season - 1;
  return DEFS.filter((d) => `${y}-${d.md}` > after).map((d) => ({
    id: `tp-${d.key}-${season}`, name: `${d.name} ${y}`, short: d.short, kind: "event" as const, format: "single" as const, thirdParty: true,
    start: `${y}-${d.md}`, end: addDays(`${y}-${d.md}`, d.days), status: "upcoming" as const, prize: d.prize, champPoints: [],
    host: { city: d.city, country: d.country },
  }));
}

const defOf = (c: Competition) => DEFS.find((d) => c.id.startsWith(`tp-${d.key}-`))!;
const strength = (g: GameState, t: Team) => t.starters.map((id) => g.players[id]).filter(Boolean).reduce((s, p) => s + computeCA(p), 0) / 5;
const ready = (g: GameState, t: Team) => t.playerIds.filter((id) => ageOn(g.players[id].birth, g.date) >= 17).length >= 5;

/** Invitations: the organiser wants big names, so reputation first, then a little luck. A club is in
 * one event at a time. */
function invite(g: GameState, rng: Rng, c: Competition, d: Def): string[] {
  const busy = new Set(g.comps.filter((x) => x.thirdParty && x.id !== c.id && x.seeds && x.start <= c.end && x.end >= c.start).flatMap((x) => x.seeds!));
  // a place the user's club already confirmed at an overlapping event comes before this invitation
  const promised = !c.requested?.includes(g.userTeamId)
    && g.comps.some((x) => x.thirdParty && x.id !== c.id && x.status !== "done" && x.requested?.includes(g.userTeamId) && x.start <= c.end && x.end >= c.start);
  if (promised) busy.add(g.userTeamId);
  const pick: string[] = [];
  const pool = (r: RegionId) => Object.values(g.teams).filter((t) => t.region === r && t.tier !== 3 && !t.academyOf && (d.tier2 ? !t.partner : !t.tier) && !busy.has(t.id) && !pick.includes(t.id) && ready(g, t))
    .map((t) => ({ t, s: t.reputation * rng.range(0.75, 1.25) })).sort((a, b) => b.s - a.s).map((x) => x.t.id);
  // the user's club when the organiser accepted its request
  if (c.requested?.includes(g.userTeamId) && !busy.has(g.userTeamId) && ready(g, g.teams[g.userTeamId])) pick.push(g.userTeamId);
  for (const [r, n] of Object.entries(d.invites) as [RegionId, number][]) pick.push(...pool(r).slice(0, Math.max(0, n - pick.filter((id) => g.teams[id].region === r).length)));
  for (const r of d.fill) if (pick.length < d.size) pick.push(...pool(r).slice(0, d.size - pick.length));
  return pick.slice(0, d.size);
}

/** Can the user's club ask for a place (and why not)? */
export function inviteStatus(g: GameState, c: Competition): { can: boolean; why: string } {
  const t = g.teams[g.userTeamId];
  const d = defOf(c);
  if (c.status !== "upcoming" || c.seeds) return { can: false, why: "Peserta sudah ditentukan." };
  if (c.requested?.includes(t.id)) return { can: false, why: "Tempat sudah dikonfirmasi." };
  if (c.declined?.includes(t.id)) return { can: false, why: "Organiser menolak permintaan kita." };
  if (d.tier2 && t.partner) return { can: false, why: "Khusus tim non-partner." };
  const clash = g.comps.find((x) => x.thirdParty && x.id !== c.id && x.requested?.includes(t.id) && x.start <= c.end && x.end >= c.start);
  if (clash) return { can: false, why: `Bentrok dengan ${clash.short}.` };
  return { can: true, why: "" };
}

/** The manager asks the organiser for a place: big names are welcome, smaller clubs need luck. */
export function requestInvite(g: GameState, rng: Rng, c: Competition): { ok: boolean; text: string } {
  const st = inviteStatus(g, c);
  if (!st.can) return { ok: false, text: st.why };
  const d = defOf(c);
  const t = g.teams[g.userTeamId];
  // reputation against the clubs the organiser would invite anyway
  const others = Object.values(g.teams).filter((x) => x.id !== t.id && x.tier !== 3 && !x.academyOf && (d.tier2 ? !x.partner : !x.tier) && (x.region in d.invites || d.fill.includes(x.region)))
    .map((x) => x.reputation).sort((a, b) => b - a);
  const bar = others[Math.min(others.length - 1, d.size - 1)] ?? 0;
  const home = t.region in d.invites || d.fill.includes(t.region);
  const p = clamp(0.3 + (t.reputation - bar) / 3000 + (home ? 0.15 : -0.15), 0.1, 0.95);
  const ok = rng.chance(p);
  if (ok) (c.requested ??= []).push(t.id); else (c.declined ??= []).push(t.id);
  const text = ok ? `${d.name} menerima ${t.name}: tempat di ${c.name} (${c.start}) sudah dikonfirmasi.`
    : `${d.name} menolak: slot undangan sudah penuh untuk tim dengan profil seperti kita.`;
  addMsg(g, { from: d.name, kind: "riot", important: ok, subject: ok ? `Tempat di ${c.name} dikonfirmasi` : `Permintaan ke ${c.name} ditolak`, body: text, link: `/competitions/${c.id}` });
  return { ok, text };
}

const roundName = (left: number) => (left <= 2 ? "Final" : left <= 4 ? "Semifinal" : left <= 8 ? "Perempat final" : `Babak ${left}`);

function pushRound(g: GameState, c: Competition, ids: string[], date: string, size = ids.length) {
  const name = roundName(size);
  const bo = name === "Final" ? 5 : 3;
  for (let i = 0; i < ids.length / 2; i++)
    g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round: ids.length > 2 ? `${name} ${i + 1}` : name, date, home: ids[i], away: ids[ids.length - 1 - i], bestOf: bo });
}

export function startThirdParty(g: GameState, rng: Rng, c: Competition) {
  const d = defOf(c);
  const field = invite(g, rng, c, d).sort((a, b) => strength(g, g.teams[b]) - strength(g, g.teams[a]));
  if (field.length < 2) { c.status = "done"; return; }
  c.seeds = field;
  // a field that is not a power of two: the top seeds get byes into the next round
  const n = 2 ** Math.ceil(Math.log2(field.length));
  const byes = n - field.length;
  // matches start the next day (today's games are already played when the event opens)
  const day = addDays(g.date, 1);
  if (day > c.end) c.end = day;
  pushRound(g, c, field.slice(byes), day, n);
  if (field.includes(g.userTeamId)) addMsg(g, { from: d.name, kind: "riot", important: true, subject: `Undangan ${c.name}`,
    body: `${g.teams[g.userTeamId].name} diundang ke ${c.name} di ${d.city} (${c.start}). Turnamen offseason pihak ketiga, single elimination, total hadiah $${Math.round(d.prize.reduce((a, b) => a + b, 0) / 1000)}rb. Tidak ada Championship Points, tapi bagus untuk jam terbang roster baru.\nPeserta: ${field.map((id) => g.teams[id].short).join(", ")}.`, link: `/competitions/${c.id}` });
}

/** Next round once the current one is played; placings, prize and archive at the end. */
export function progressThirdParty(g: GameState, c: Competition) {
  if (!c.seeds || c.status === "done") return;
  const fx = g.fixtures.filter((f) => f.compId === c.id);
  if (!fx.length || fx.some((f) => !f.result)) return;
  const n = 2 ** Math.ceil(Math.log2(c.seeds.length));
  const byes = c.seeds.slice(0, n - c.seeds.length);
  // rounds are a day apart, so the latest date is the round just finished
  const last = fx.reduce((m, f) => (f.date > m ? f.date : m), fx[0].date);
  const lastRound = fx.filter((f) => f.date === last);
  const winners = lastRound.map((f) => f.result!.winner);
  const alive = fx.length === lastRound.length ? [...byes, ...winners] : winners;
  if (alive.length > 1) {
    // the next day, or tomorrow when the round finished late (the user's match is played after the day)
    const day = [addDays(last, 1), addDays(g.date, 1)].sort()[1];
    if (day > c.end) c.end = day;
    pushRound(g, c, alive, day);
    return;
  }
  // final played: order by the round a team went out in
  const outRound = new Map<string, number>();
  fx.forEach((f, i) => { const loser = f.result!.winner === f.home ? f.away : f.home; outRound.set(loser, i); });
  const champ = lastRound[0].result!.winner;
  const order = [champ, ...[...outRound.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)];
  const labels = (i: number) => (i === 0 ? "Juara" : i === 1 ? "Runner-up" : i <= 3 ? "3-4" : i <= 7 ? "5-8" : "9+");
  c.placings = Object.fromEntries(order.map((id, i) => [id, labels(i)]));
  c.champion = champ;
  c.status = "done";
  order.forEach((id, i) => {
    const t = g.teams[id];
    const prize = c.prize?.[i] ?? 0;
    t.balance += prize;
    t.reputation = clamp(t.reputation + ([120, 60, 30, 30][i] ?? 10), 500, 10000);
    t.fans += [15000, 8000, 4000, 4000][i] ?? 1500;
    if (id === g.userTeamId && prize) ledger(g, "Hadiah turnamen", prize, `${c.name}: ${c.placings![id]}`);
  });
  recordResult(g, { season: g.season, compId: c.id, name: c.name, short: c.short, kind: "offseason", host: c.host?.city }, order, (id) => c.placings![id]);
  const mine = order.includes(g.userTeamId);
  const regions = new Set(order.map((id) => g.teams[id].region));
  if (mine || regions.has(g.region)) addMsg(g, { from: "Media", kind: "news", important: mine, subject: `${g.teams[champ].name} juara ${c.name}`,
    body: `${g.teams[champ].name} (${REGION_NAMES[g.teams[champ].region]}) menang ${lastRound[0].result!.score.join("-")} atas ${g.teams[order[1]].name} di final ${c.host?.city ?? ""}.` +
      (mine ? `\nTim kamu: ${c.placings[g.userTeamId]}.` : ""), link: `/competitions/${c.id}` });
}

/** Fixtures of the offseason events for one team (calendar helpers). */
export const thirdPartyFixtures = (g: GameState, teamId: string): Fixture[] =>
  g.fixtures.filter((f) => f.compId.startsWith("tp-") && (f.home === teamId || f.away === teamId));
