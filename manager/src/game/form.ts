// Team form: the part of a team's level that comes and goes over a season (a roster clicking or not,
// reading the patch early or late, a slump after a bad event). Real VCT teams rarely stay on top all
// year: Kickoff, Masters and Champions are usually won by different teams. Form is a slow random walk
// per team (attribute points added to every player in the duel model), redrawn a little every week and
// pulled toward the squad's morale. Stationary spread ~0.8 points, about a third of the talent gap
// between a top and a mid-table team.
import { clamp, type Rng } from "./rng";
import type { GameState, Team } from "./types";

export const FORM = { RHO: 0.85, SD: 0.42, MORALE: 0.25, MAX: 2.2 };

export const teamForm = (g: GameState, t: Team) => g.teamForm?.[t.id] ?? 0;

/** Monday update for every club. */
export function formWeekly(g: GameState, rng: Rng) {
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
