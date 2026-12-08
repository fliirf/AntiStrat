// Team form: the part of a team's level that comes and goes over a season (a roster clicking or not,
// reading the patch early or late, a slump after a bad event). Real VCT teams rarely stay on top all
// year: Kickoff, Masters and Champions are usually won by different teams. Form is a slow random walk
// per team (attribute points added to every player in the duel model), redrawn a little every week and
// pulled toward the squad's morale. Stationary spread ~0.8 points, about a third of the talent gap
// between a top and a mid-table team.
import { clamp, type Rng } from "./rng";
import type { GameState, Team } from "./types";

export const FORM = { RHO: 0.85, SD: 0.5, MORALE: 0.25, MAX: 2.5, DAY: 1.4, SEASON: 1.0, SCOUTED: 0.4, SCOUTED_MAX: 1.2 };

/** Form on the day: one draw per team per match day (a Bo3 shares it), from a hash so every engine
 * and the live match screen see the same value without storing it. A team can just have an off day. */
export function dayForm(g: GameState, t: Team): number {
  let h = 2166136261;
  for (const c of `${t.id}|${g.date}|${g.formSalt ?? 0}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const u1 = ((h >>> 0) % 1000003 + 0.5) / 1000003;
  h = Math.imul(h ^ (h >>> 13), 2246822507);
  const u2 = ((h >>> 0) % 999983 + 0.5) / 999983;
  return FORM.DAY * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Weekly form, form on the day and how well the team fits this season's meta, in attribute points. */
export const teamForm = (g: GameState, t: Team) => (g.teamForm?.[t.id] ?? 0) + (g.teamSeason?.[t.id] ?? 0) + (g.teamScouted?.[t.id] ?? 0) + dayForm(g, t);

/** New season: every team's fit with the new patch cycle and its own preseason is redrawn. Last
 * season's fit does not carry over, which breaks up dynasties: in 2024-2026 no team won two of the
 * nine Masters/Champions events. */
export function formSeason(g: GameState, rng: Rng) {
  const s: Record<string, number> = {};
  for (const t of Object.values(g.teams)) s[t.id] = clamp(rng.gauss(0, FORM.SEASON), -1.5, 1.5);
  g.teamSeason = s;
}

/** Target on their back: every opponent studies the team that keeps winning, and its tricks stop
 * working. Each recent VCT title (international 1.0, regional 0.6, fading over about a season of
 * events) costs SCOUTED attribute points, at most SCOUTED_MAX. */
export function scoutedPenalty(g: GameState): Record<string, number> {
  const w: Record<string, number> = {};
  let pos = 0;
  for (const a of g.archive ?? []) {
    if (a.kind !== "league" && a.kind !== "event") continue;
    w[a.champion] = (w[a.champion] ?? 0) + (a.kind === "event" ? 1 : 0.6) * Math.exp(-pos / 18);
    if (++pos > 60) break;
  }
  return Object.fromEntries(Object.entries(w).map(([id, v]) => [id, -Math.min(FORM.SCOUTED_MAX, FORM.SCOUTED * v)]));
}

/** Monday update for every club. */
export function formWeekly(g: GameState, rng: Rng) {
  g.formSalt ??= rng.int(1, 1e9);
  g.teamScouted = scoutedPenalty(g);
  const f = (g.teamForm ??= {});
  for (const t of Object.values(g.teams)) {
    const ps = t.starters.map((id) => g.players[id]).filter(Boolean);
    const morale = ps.length ? ps.reduce((s, p) => s + p.morale, 0) / ps.length : 60;
    const pull = FORM.MORALE * ((morale - 60) / 40);
    f[t.id] = clamp(FORM.RHO * (f[t.id] ?? 0) + (1 - FORM.RHO) * pull + rng.gauss(0, FORM.SD), -FORM.MAX, FORM.MAX);
  }
}

/** Words for the UI. */
export function formLabel(v: number): string {
  return v >= 1 ? "Sangat on fire" : v >= 0.4 ? "Sedang bagus" : v > -0.4 ? "Normal" : v > -1 ? "Kurang klik" : "Sedang slump";
}
