// Scout missions: the manager sends a scout somewhere with a brief and gets a short list back days
// later. What the scout sees depends on his attributes: a weak judge ranks the wrong players high.
// Without a scout the GM can ask around in his network, slower and less precisely.
import { delegated, dutyStaff } from "./delegate";
import { addDays, ageOn, daysBetween } from "./dates";
import { ledger, newId } from "./inbox";
import { CLASS_LABEL, computeCA, marketValue } from "./player";
import { clamp, type Rng } from "./rng";
import { isImport } from "./subregions";
import { daily, me, opsScale } from "./daily";
import type { AgentClass, GameState, Player, RegionId, Staff } from "./types";

export type Brief = "kebutuhan" | "bakat" | "murah" | "shortlist";
export const BRIEFS: Record<Brief, { label: string; help: string }> = {
  kebutuhan: { label: "Siap jadi starter", help: "Pemain yang langsung memperkuat posisi terlemah." },
  bakat: { label: "Bakat muda", help: "Umur 20 ke bawah dengan potensi tinggi." },
  murah: { label: "Gratis atau murah", help: "Tanpa klub atau kontraknya habis musim ini." },
  shortlist: { label: "Dalami shortlist", help: "Pantau semua pemain di shortlist sampai atributnya jelas." },
};
export type Area = RegionId | "tier2";
export interface Mission { id: string; scout: string; brief: Brief; area: Area; cls?: AgentClass; start: string; end: string; deep: boolean }

/** Who can be sent: free scouts first, the GM only when the club has no scout. */
export function missionStaff(g: GameState): { free: Staff[]; busy: { s: Staff; m: Mission }[] } {
  const d = daily(g);
  const own = me(g).staffIds.map((id) => g.staff[id]).filter(Boolean);
  let list = own.filter((s) => s.role === "scout");
  if (!list.length) list = own.filter((s) => s.role === "gm");
  const m = (s: Staff) => d.missions.find((x) => x.scout === s.id);
  return { free: list.filter((s) => !m(s)), busy: list.filter((s) => m(s)).map((s) => ({ s, m: m(s)! })) };
}

/** The position the squad most needs: the class of the weakest starter against the rest. */
export function squadNeed(g: GameState): { cls: AgentClass; player: Player } | null {
  const ps = me(g).starters.map((id) => g.players[id]).filter(Boolean).sort((a, b) => computeCA(a) - computeCA(b));
  return ps[0] ? { cls: ps[0].cls, player: ps[0] } : null;
}

export const missionDays = (g: GameState, deep: boolean, s?: Staff) => Math.max(4, Math.round((deep ? 21 : 10) * [1.3, 1, 0.7][g.daily?.budget.scouting ?? 1] * (s?.role === "gm" ? 1.4 : 1)));
export const missionCost = (g: GameState, area: Area, deep: boolean) => Math.round(((area === g.region || area === "tier2" ? 2000 : 6000) * (deep ? 2 : 1) * opsScale(me(g))) / 100) * 100;

export function sendScout(g: GameState, scoutId: string, o: { brief: Brief; area: Area; cls?: AgentClass; deep: boolean }): string | null {
  const s = g.staff[scoutId], t = me(g), d = daily(g);
  if (!s || d.missions.some((m) => m.scout === scoutId)) return "Scout ini sedang bertugas.";
  if (o.brief === "shortlist" && !g.shortlist.length) return "Shortlist masih kosong.";
  const cost = missionCost(g, o.area, o.deep);
  if (t.balance < cost) return "Saldo tidak cukup.";
  t.balance -= cost;
  ledger(g, "Scouting", -cost, `Misi ${s.name}: ${BRIEFS[o.brief].label}`);
  d.missions.push({ id: newId(g, "sc"), scout: scoutId, ...o, start: g.date, end: addDays(g.date, missionDays(g, o.deep, s)) });
  return null;
}

export function recallScout(g: GameState, id: string) { const d = daily(g); d.missions = d.missions.filter((m) => m.id !== id); }

export interface Lead { id: string; note: string }

/** What the scout brings home: a ranked list, coloured by his own judgement. */
export function missionReport(g: GameState, rng: Rng, m: Mission): Lead[] {
  const s = g.staff[m.scout], t = me(g);
  const gm = s?.role === "gm";
  const ability = gm ? (s?.attrs.jaringan ?? 8) * 0.6 : s?.attrs.nilaiKemampuan ?? 8;
  const potential = gm ? (s?.attrs.jaringan ?? 8) * 0.5 : s?.attrs.nilaiPotensi ?? 8;
  const learn = (m.deep ? 45 : 28) + ability * 1.6;
  if (m.brief === "shortlist") {
    const out = g.shortlist.filter((id) => g.players[id] && g.players[id].teamId !== t.id);
    for (const id of out) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + learn, 0, 95);
    return out.slice(0, 6).map((id) => ({ id, note: leadNote(g, g.players[id]) }));
  }
  const weakest = squadNeed(g)?.player;
  const floor = weakest ? computeCA(weakest) : 0;
  const budget = Math.max(t.balance * 0.7, t.tier ? 20000 : 80000);
  const pool = Object.values(g.players).filter((p) => {
    if (p.teamId === t.id || p.academyOf || p.inactiveUntil || p.loan || p.contract && !p.teamId) return false;
    const a = ageOn(p.birth, g.date), club = p.teamId ? g.teams[p.teamId] : null;
    if (club?.youth || a < 16) return false;
    if (m.area === "tier2" ? p.residency !== g.region || (club && !club.tier) : p.residency !== m.area) return false;
    if (m.cls && p.cls !== m.cls) return false;
    if (m.brief === "bakat") return a <= 20;
    if (a < 18) return false;
    if (m.brief === "murah") return !club || (!!p.contract && p.contract.end <= `${g.season}-11-30`);
    return computeCA(p) >= floor - 4 && (!club || marketValue(p, g.date) <= budget);
  });
  const nA = (20 - ability) * 1.1, nP = (20 - potential) * 1.2;
  const score = (p: Player) => {
    const ca = computeCA(p) + rng.gauss(0, nA), pa = p.pa + rng.gauss(0, nP);
    return (m.brief === "bakat" ? pa * 0.8 + ca * 0.2 : ca * 0.8 + pa * 0.2) - (isImport(g, p, t) ? 5 : 0) - (g.shortlist.includes(p.id) ? 12 : 0);
  };
  const n = (m.deep ? 5 : 3) + ((g.daily?.budget.scouting ?? 1) === 2 ? 1 : 0);
  const top = pool.map((p) => [p, score(p)] as const).sort((a, b) => b[1] - a[1]).slice(0, n).map(([p]) => p);
  for (const p of top) g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + learn, 0, 95);
  // the scout also sees the rest of the scene in passing
  for (const p of rng.shuffle(pool).slice(0, m.deep ? 25 : 12)) g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 10, 0, 95);
  return top.map((p) => ({ id: p.id, note: leadNote(g, p) }));
}

function leadNote(g: GameState, p: Player): string {
  const club = p.teamId ? g.teams[p.teamId] : null;
  const bits = [`${CLASS_LABEL[p.cls]}, ${ageOn(p.birth, g.date)} th`, club ? club.name : "tanpa klub"];
  if (isImport(g, p, me(g))) bits.push("kena slot impor");
  if (club && p.contract && daysBetween(g.date, p.contract.end) < 240) bits.push("kontrak hampir habis");
  if (club && !club.starters.includes(p.id)) bits.push("jarang main");
  return bits.join(" · ");
}

/** A scouting desk run by staff keeps every scout busy with what the squad needs. */
export function autoScout(g: GameState, rng: Rng) {
  if (!delegated(g, "scouting") || me(g).balance < missionCost(g, "tier2", false) * 4) return null;
  const s = missionStaff(g).free[0];
  if (!s) return null;
  const need = squadNeed(g);
  const brief: Brief = rng.chance(0.4) ? "bakat" : rng.chance(0.5) ? "murah" : "kebutuhan";
  sendScout(g, s.id, { brief, area: rng.chance(0.5) ? "tier2" : g.region, cls: brief === "kebutuhan" ? need?.cls : undefined, deep: false });
  return { s, brief, by: dutyStaff(g, "scouting") };
}
