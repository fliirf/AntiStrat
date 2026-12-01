// Travel, jet lag and bootcamps. Events held in a host city put teams on a plane: the further the
// time zones, the longer players need to adjust (about one zone per day). Until they have, they
// play below themselves. A manager can fly out early, or run a bootcamp in the host region, which
// also builds chemistry and playbook familiarity. A short bootcamp at home is available any time.
import { addDays, daysBetween } from "./dates";
import { addMsg, ledger } from "./inbox";
import { clamp } from "./rng";
import { pairKey } from "./world";
import type { Competition, GameState, RegionId, Team } from "./types";

/** UTC offset per country (standard time, rounded). */
const TZ: Record<string, number> = {
  KR: 9, JP: 9, CN: 8, TW: 8, HK: 8, SG: 8, PH: 8, MY: 8, ID: 7, TH: 7, VN: 7, IN: 5.5, AU: 10,
  US: -6, CA: -5, MX: -6, BR: -3, AR: -3, CL: -4, CO: -5, PE: -5,
  GB: 0, PT: 0, IE: 0, FR: 1, DE: 1, ES: 1, IT: 1, NL: 1, BE: 1, PL: 1, DK: 1, SE: 1, NO: 1, CZ: 1, AT: 1,
  FI: 2, UA: 2, TR: 3, RU: 3, SA: 3, AE: 4, MA: 1, EG: 2,
};
const CITY_TZ: Record<string, number> = { "Los Angeles": -8, "New York": -5, Austin: -6, Toronto: -5, "São Paulo": -3, "Rio de Janeiro": -3 };
const REGION_TZ: Record<RegionId, number> = { americas: -5, emea: 1, pacific: 8, china: 8 };

export const homeTz = (t: Team) => (t.city && CITY_TZ[t.city] !== undefined ? CITY_TZ[t.city] : t.country && TZ[t.country] !== undefined ? TZ[t.country] : REGION_TZ[t.region]);
export const hostTz = (c: Competition) => (c.host ? CITY_TZ[c.host.city] ?? TZ[c.host.country] ?? 0 : 0);
export function zoneGap(t: Team, c: Competition) {
  if (!c.host) return 0;
  const d = Math.abs(homeTz(t) - hostTz(c));
  return Math.round(Math.min(d, 24 - d));
}

export type TripKind = "standar" | "awal" | "bootcamp";
export const TRIPS: Record<TripKind, { label: string; days: number; cost: number; help: string }> = {
  standar: { label: "Berangkat 2 hari sebelum", days: 2, cost: 0, help: "Termasuk anggaran perjalanan. Jet lag masih terasa di laga awal kalau beda zonanya jauh." },
  awal: { label: "Tiba seminggu lebih awal", days: 7, cost: 15_000, help: "Hotel dan latihan di lokasi. Hampir semua jet lag hilang sebelum laga pertama." },
  bootcamp: { label: "Bootcamp 14 hari di region tuan rumah", days: 14, cost: 40_000, help: "Scrim lawan tim lokal, chemistry dan familiaritas playbook naik, jet lag hilang. Sedikit menambah kelelahan." },
};
export const HOME_CAMP = { days: 7, cost: 20_000, cooldown: 60 };

export interface TravelState {
  plans: Record<string, { kind: TripKind; booked: string }>;
  camp?: { start: string; end: string };
  lastCamp?: string;
  notified?: string[];
}
const tr = (g: GameState): TravelState => (g.travel ??= { plans: {} });

/** First day this team plays in the competition (null if it has no fixture there yet). */
function firstMatch(g: GameState, c: Competition, teamId: string): string | null {
  let d: string | null = null;
  for (const f of g.fixtures) if (f.compId === c.id && (f.home === teamId || f.away === teamId) && (!d || f.date < d)) d = f.date;
  return d;
}

/** The day a team lands for an event. AI teams fly out about a week before. */
export function arrival(g: GameState, c: Competition, teamId: string): string | null {
  const first = firstMatch(g, c, teamId);
  if (!first) return null;
  if (teamId !== g.userTeamId) return addDays(first, -7);
  return addDays(first, -TRIPS[tr(g).plans[c.id]?.kind ?? "standar"].days);
}

/** Hours of jet lag a team still carries on a date (0 once adjusted). */
export function jetlagHours(g: GameState, team: Team, date = g.date): number {
  const c = hostedCompToday(g, team.id, date);
  if (!c) return 0;
  const gap = zoneGap(team, c);
  if (gap < 3) return 0;
  const arr = arrival(g, c, team.id);
  if (!arr) return 0;
  return Math.max(0, Math.round((gap - daysBetween(arr, date) * 1.5) * 10) / 10);
}

const memo = new Map<string, number>();
/** Modifier (≤ 0) from jet lag, cached per team and day. */
export function jetlagMod(g: GameState, team: Team): number {
  const k = `${g.saveId}|${g.date}|${team.id}`;
  let v = memo.get(k);
  if (v === undefined) {
    if (memo.size > 500) memo.clear();
    v = -Math.min(0.6, jetlagHours(g, team) / 10 * 0.5);
    memo.set(k, v);
  }
  return v;
}

/** A hosted competition this team is involved in around this date (event or travelling league stage). */
function hostedCompToday(g: GameState, teamId: string, date: string): Competition | null {
  for (const c of g.comps) {
    if (!c.host || c.status === "done" && c.end < date) continue;
    if (date < addDays(c.start, -15) || date > c.end) continue;
    if (g.fixtures.some((f) => f.compId === c.id && (f.home === teamId || f.away === teamId))) return c;
  }
  return null;
}

/** Upcoming hosted competitions the user team is in, with its trip plan. */
export function upcomingTrips(g: GameState) {
  const t = g.teams[g.userTeamId];
  return g.comps.filter((c) => c.host && c.status !== "done").map((c) => {
    const first = firstMatch(g, c, t.id);
    return { comp: c, first, gap: zoneGap(t, c), plan: tr(g).plans[c.id]?.kind ?? "standar" as TripKind, locked: !!first && g.date >= addDays(first, -TRIPS[tr(g).plans[c.id]?.kind ?? "standar"].days) };
  }).filter((x) => x.first && x.first >= g.date);
}

export function bookTrip(g: GameState, compId: string, kind: TripKind): string | null {
  const c = g.comps.find((x) => x.id === compId);
  const t = g.teams[g.userTeamId];
  if (!c) return "Kompetisi tidak ditemukan.";
  const first = firstMatch(g, c, t.id);
  if (!first) return "Jadwal laga belum keluar.";
  if (g.date > addDays(first, -TRIPS[kind].days)) return "Sudah terlambat untuk rencana ini.";
  const prev = tr(g).plans[compId];
  const refund = prev ? TRIPS[prev.kind].cost : 0;
  const cost = TRIPS[kind].cost - refund;
  if (cost > 0 && t.balance < cost) return "Saldo tidak cukup.";
  t.balance -= cost;
  if (cost !== 0) ledger(g, "Perjalanan", -cost, `${TRIPS[kind].label} · ${c.short}`);
  tr(g).plans[compId] = { kind, booked: g.date };
  memo.clear();
  return null;
}

export function canHomeCamp(g: GameState): string | null {
  const s = tr(g);
  if (s.camp && g.date <= s.camp.end) return "Bootcamp sedang berjalan.";
  if (s.lastCamp && daysBetween(s.lastCamp, g.date) < HOME_CAMP.cooldown) return `Bootcamp berikutnya bisa ${HOME_CAMP.cooldown - daysBetween(s.lastCamp, g.date)} hari lagi.`;
  if (g.teams[g.userTeamId].balance < HOME_CAMP.cost) return "Saldo tidak cukup.";
  return null;
}

export function startHomeCamp(g: GameState) {
  if (canHomeCamp(g)) return;
  const t = g.teams[g.userTeamId];
  t.balance -= HOME_CAMP.cost;
  ledger(g, "Perjalanan", -HOME_CAMP.cost, "Bootcamp tim");
  tr(g).camp = { start: g.date, end: addDays(g.date, HOME_CAMP.days - 1) };
  tr(g).lastCamp = g.date;
}

function campDay(g: GameState, t: Team, strength: number) {
  const ids = t.starters;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const k = pairKey(ids[i], ids[j]);
    g.chemistry[k] = clamp((g.chemistry[k] ?? 30) + 0.5 * strength, 0, 100);
  }
  for (const m of g.mapPool ?? Object.keys(t.tactics.familiarity)) t.tactics.familiarity[m] = clamp((t.tactics.familiarity[m] ?? 50) + 0.35 * strength, 0, 100);
  for (const id of ids) { const p = g.players[id]; if (p) p.fatigue = clamp(p.fatigue + 0.6 * strength, 0, 100); }
}

/** Daily: bootcamp effects and travel notes. */
export function travelDaily(g: GameState) {
  const s = tr(g), t = g.teams[g.userTeamId];
  if (s.camp && g.date >= s.camp.start && g.date <= s.camp.end) {
    campDay(g, t, 1);
    if (g.date === s.camp.end) {
      for (const id of t.playerIds) { const p = g.players[id]; if (p) p.morale = clamp(p.morale + 3, 0, 100); }
      addMsg(g, { from: "Staf pelatih", kind: "staff", subject: "Bootcamp selesai", body: "Seminggu latihan intensif selesai. Chemistry starter dan familiaritas playbook naik, pemain sedikit lelah.", link: "/dynamics" });
      s.camp = undefined;
    }
  }
  for (const x of upcomingTrips(g)) {
    const arr = arrival(g, x.comp, t.id)!;
    if (x.plan === "bootcamp" && g.date >= arr && g.date < x.first!) campDay(g, t, 1.2);
    const key = `${x.comp.id}`;
    if (g.date === arr && !(s.notified ??= []).includes(key)) {
      s.notified.push(key);
      if (s.notified.length > 30) s.notified.shift();
      const lag = x.gap >= 3 ? Math.max(0, Math.round(x.gap - daysBetween(arr, x.first!) * 1.5)) : 0;
      addMsg(g, { from: "Manajer tim", kind: "staff", subject: `Tim tiba di ${x.comp.host!.city}`,
        body: `Selisih waktu dengan markas ${x.gap} jam. ` + (lag > 0 ? `Pemain butuh waktu menyesuaikan diri: perkirakan sisa jet lag sekitar ${lag} jam di laga pertama.` : "Pemain akan sudah menyesuaikan diri saat laga pertama."),
        link: `/competitions/${x.comp.id}` });
    }
  }
}
