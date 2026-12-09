import { isLaneResident, laneOf, MIN_LANE_RESIDENTS, opensCycleOfFixture, teamHome } from "./subregions";
// Ruleset checks used by the roster screen and match day (GDD "Aturan roster yang dipakai engine").
import { ageOn } from "./dates";
import type { GameState, Team } from "./types";

// VCT 2027 Global Competition Policy: at least three residents in the starting five (so at most two
// imports), 18+ for the active roster (17-year-olds may sit on the reserve roster).
export const RULES = { minLocals: 3, minAge: 18, rosterMin: 6, rosterMax: 10 };

export function lineupIssues(g: GameState, team: Team, ids: string[], compId?: string): string[] {
  const out: string[] = [];
  if (ids.length !== 5) out.push(`Starting lineup harus 5 pemain (sekarang ${ids.length}).`);
  const ps = ids.map((id) => g.players[id]).filter(Boolean);
  const locals = ps.filter((p) => p.residency === team.region).length;
  if (ps.length === 5 && locals < RULES.minLocals) out.push(`Minimal ${RULES.minLocals} pemain lokal di starter (sekarang ${locals}).`);
  // VCT 2027 Opens: residents of the club's home sub-region, not just the region
  const cycle = compId ? opensCycleOfFixture(compId) : null;
  if (cycle && team.region !== "china" && !team.partner && ps.length === 5) {
    const home = laneOf(teamHome(team), team.region, cycle);
    const res = ps.filter((p) => isLaneResident(p, team, cycle)).length;
    if (res < MIN_LANE_RESIDENTS) out.push(`Aturan Opens: minimal ${MIN_LANE_RESIDENTS} starter residen ${home === "LCQ" ? "South Asia/Oceania" : home} (sekarang ${res}); maksimal 2 import.`);
  }
  for (const p of ps) {
    if (ageOn(p.birth, g.date) < RULES.minAge) out.push(`${p.handle} belum ${RULES.minAge} tahun; tidak boleh main di liga internasional.`);
    if (p.injuryUntil && p.injuryUntil > g.date) out.push(`${p.handle} cedera.`);
    if (p.visaUntil && p.visaUntil > g.date) out.push(`${p.handle} masih menunggu visa.`);
  }
  return out;
}

export function rosterIssues(g: GameState, team: Team): string[] {
  const out: string[] = [];
  if (team.playerIds.length < RULES.rosterMin) out.push(`Roster minimal ${RULES.rosterMin} pemain termasuk cadangan (sekarang ${team.playerIds.length}).`);
  if (team.playerIds.length > RULES.rosterMax) out.push(`Roster maksimal ${RULES.rosterMax} pemain.`);
  const staff = team.staffIds.map((id) => g.staff[id]);
  if (!staff.some((s) => s.role === "headCoach")) out.push("Aturan liga: wajib punya head coach.");
  if (!staff.some((s) => s.role === "gm")) out.push("Aturan liga: wajib punya general manager.");
  return out;
}
