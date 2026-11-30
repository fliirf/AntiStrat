// Team talks and the analyst's opposition report (GDD "Interaksi pemain", "Analis").
// A talk moves each player's morale according to personality and context (favourite or underdog,
// last result). The opposition report's accuracy depends on the analyst's attributes.
import { MAP_POOL } from "./data/agents";
import { computeCA } from "./player";
import { clamp } from "./rng";
import { lineupFor, mapStrength } from "./sim";
import { attackEdge, PLAN_GROUPS, ROUND_PLANS, withPlan } from "./style";
import type { GameState, Player, Team } from "./types";

export type Tone = "tenang" | "motivasi" | "tuntut" | "tanpaBeban" | "puji";
export const TONES: { key: Tone; label: string; help: string }[] = [
  { key: "tenang", label: "Tenang & fokus", help: "Menenangkan pemain yang gugup." },
  { key: "motivasi", label: "Bakar semangat", help: "Pemain ambisius menyukainya." },
  { key: "tuntut", label: "Tuntut standar tinggi", help: "Profesional terpacu, yang mudah goyah tertekan." },
  { key: "tanpaBeban", label: "Main tanpa beban", help: "Cocok saat underdog, berisiko saat favorit." },
  { key: "puji", label: "Puji performa terakhir", help: "Bagus setelah menang, terasa kosong setelah kalah." },
];

export interface TalkContext { favourite: boolean; underdog: boolean; wonLast: boolean | null; losing?: boolean }

const avgCA = (g: GameState, ids: string[]) => ids.reduce((s, id) => s + computeCA(g.players[id]), 0) / Math.max(1, ids.length);

export function talkContext(g: GameState, me: Team, opp: Team): TalkContext {
  const d = avgCA(g, lineupFor(g, me)) - avgCA(g, lineupFor(g, opp));
  const last = g.fixtures.filter((f) => f.result && (f.home === me.id || f.away === me.id)).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return { favourite: d >= 3, underdog: d <= -3, wonLast: last ? last.result!.winner === me.id : null };
}

/** Morale change for one player. */
export function reaction(p: Player, tone: Tone, ctx: TalkContext): number {
  const h = p.hidden;
  switch (tone) {
    case "tenang": return h.temperamen < 10 ? 4 : ctx.losing ? 2 : 1;
    case "motivasi": return (h.ambisi >= 14 ? 4 : 2) - (p.morale > 85 ? 2 : 0);
    case "tuntut": return h.profesionalisme >= 14 ? 4 : h.temperamen < 9 ? -6 : ctx.losing ? 1 : -1;
    case "tanpaBeban": return ctx.underdog ? 5 : ctx.favourite ? -3 : 1;
    case "puji": return ctx.wonLast ? 4 : ctx.wonLast === false ? -3 : 1;
  }
}

export const reactionLabel = (d: number) => (d >= 4 ? "Termotivasi" : d >= 1 ? "Fokus" : d === 0 ? "Biasa saja" : d >= -3 ? "Kesal" : "Gugup");

/** Apply a pre-match talk to the lineup; returns per-player changes. */
export function giveTalk(g: GameState, me: Team, opp: Team, tone: Tone): Record<string, number> {
  const ctx = talkContext(g, me, opp);
  const out: Record<string, number> = {};
  for (const id of lineupFor(g, me)) {
    const p = g.players[id];
    const d = reaction(p, tone, ctx);
    p.morale = clamp(p.morale + d, 0, 100);
    out[id] = d;
  }
  return out;
}

/** Half-time talk: average reaction turned into a duel logit for the rest of the map. */
export function halftimeEdge(g: GameState, lineup: string[], tone: Tone, ctx: TalkContext): { edge: number; per: Record<string, number> } {
  const per: Record<string, number> = {};
  for (const id of lineup) per[id] = reaction(g.players[id], tone, ctx);
  const avg = Object.values(per).reduce((s, x) => s + x, 0) / Math.max(1, lineup.length);
  return { edge: clamp(avg * 0.012, -0.06, 0.06), per };
}

// ---------- opposition report ----------

export interface OppReport {
  quality: number;                    // 0-1 analyst quality
  form: string;                       // e.g. "M M K M K"
  strongMaps: string[]; weakMaps: string[];
  threats: { id: string; why: string }[];
  attackPlan: string; defensePlan: string; // recommended round plans against them
  notes: string[];
}

export function oppReport(g: GameState, me: Team, opp: Team): OppReport | null {
  const an = me.staffIds.map((id) => g.staff[id]).filter((s) => s?.role === "analyst");
  if (!an.length) return null;
  const q = Math.max(...an.map((s) => ((s.attrs.analisis ?? 8) + (s.attrs.bacaLawan ?? 8)) / 40));
  const res = g.fixtures.filter((f) => f.result && (f.home === opp.id || f.away === opp.id)).sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
  const form = res.map((f) => (f.result!.winner === opp.id ? "M" : "K")).join(" ") || "Belum ada match";
  // weaker analysts mix up maps
  const noisy = (m: string) => mapStrength(g, opp, m) + (((m.charCodeAt(0) * 7 + opp.id.length) % 5) - 2) * (1 - q) * 1.5;
  const sorted = [...MAP_POOL].sort((a, b) => noisy(b) - noisy(a));
  const lu = lineupFor(g, opp);
  const threats = lu.map((id) => g.players[id]).sort((a, b) => computeCA(b) + b.stats.k / Math.max(1, b.stats.maps) - (computeCA(a) + a.stats.k / Math.max(1, a.stats.maps)))
    .slice(0, q >= 0.55 ? 2 : 1).map((p) => ({ id: p.id, why: p.stats.maps ? `${(p.stats.k / Math.max(1, p.stats.rounds)).toFixed(2)} kill/round, ${p.stats.fk} first kill musim ini` : `kemampuan tertinggi di tim (${p.primaryRole})` }));
  const map = me.tactics.mapPriority[0];
  const best = (keys: string[], score: (t: Team) => number) => keys.map((k) => ({ k, v: score(withPlan(me, [k])) })).sort((a, b) => b.v - a.v)[0].k;
  const attackPlan = best(PLAN_GROUPS[0].keys, (t) => attackEdge(g, t, opp, map).v);
  const defensePlan = best(PLAN_GROUPS[1].keys, (t) => -attackEdge(g, opp, t, map).v);
  const s = opp.tactics.sliders;
  const notes: string[] = [];
  if (q >= 0.4) notes.push(s.tempo >= 65 ? "Attack mereka cepat: siapkan utility untuk menahan rush." : s.tempo <= 35 ? "Attack mereka sabar dan banyak default." : "Tempo attack mereka seimbang.");
  if (q >= 0.5) notes.push(s.agresiDefense >= 65 ? "Defense mereka sering mengambil duel awal." : s.agresiDefense <= 35 ? "Defense mereka pasif, menunggu di site." : "Defense mereka cukup disiplin.");
  if (q >= 0.6) notes.push(s.ekonomi <= 35 ? "Mereka sering force buy setelah kalah." : s.ekonomi >= 65 ? "Mereka disiplin save untuk full buy." : "Ekonomi mereka standar.");
  return { quality: q, form, strongMaps: sorted.slice(0, 2), weakMaps: sorted.slice(-2), threats, attackPlan, defensePlan, notes };
}

export const planLabel = (k: string) => ROUND_PLANS.find((p) => p.key === k)?.label ?? k;
