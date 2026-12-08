// Match preparation, the way a football manager game paces it: time stops the day before every
// match so the manager can read the analyst's report, set the five and the plan, and choose what the
// last session is spent on. Three days out the analyst files the opposition report to the inbox.
import { addDays } from "./dates";
import { addMsg } from "./inbox";
import { clamp } from "./rng";
import type { Fixture, GameState } from "./types";

export type PrepFocus = "lawan" | "map" | "istirahat";

export const PREP_FOCUS: { key: PrepFocus; label: string; help: string }[] = [
  { key: "lawan", label: "Bedah lawan", help: "Sesi VOD lawan: pemain kenal kebiasaan lawan (scouting +25) dan lebih percaya diri (morale +3)." },
  { key: "map", label: "Latihan map pick", help: "Latihan khusus dua map prioritas: familiarity playbook +6 di kedua map itu." },
  { key: "istirahat", label: "Istirahat", help: "Sesi ringan: fatigue starter turun 12." },
];

const userFixtureOn = (g: GameState, date: string) =>
  g.unemployed ? undefined : g.fixtures.find((f) => f.date === date && !f.result && (f.home === g.userTeamId || f.away === g.userTeamId));

/** End of a day: the analyst's report three days out. */
export function analystReport(g: GameState) {
  const in3 = userFixtureOn(g, addDays(g.date, 3));
  if (in3) {
    const opp = g.teams[in3.home === g.userTeamId ? in3.away : in3.home];
    if (g.teams[g.userTeamId].staffIds.some((id) => g.staff[id]?.role === "analyst"))
      addMsg(g, { from: "Analis tim", kind: "match", subject: `Laporan lawan: ${opp.name} (${in3.date})`,
        body: `Laporan ${opp.name} sudah siap: form, map kuat dan lemah, pemain yang perlu diwaspadai, dan saran rencana. Buka pratinjau match untuk persiapan.`, link: `/match/${in3.id}` });
  }
}

/** The preparation stop the day before a match (once per fixture). */
export function prepDaily(g: GameState): "prep" | null {
  const tomorrow = userFixtureOn(g, addDays(g.date, 1));
  if (tomorrow && g.prep?.fixture !== tomorrow.id) {
    g.prep = { fixture: tomorrow.id };
    return "prep";
  }
  return null;
}

/** The last session before the match (once per fixture). */
export function applyPrep(g: GameState, f: Fixture, focus: PrepFocus) {
  if (g.prep?.fixture === f.id && g.prep.focus) return;
  g.prep = { fixture: f.id, focus };
  const me = g.teams[g.userTeamId];
  const opp = g.teams[f.home === me.id ? f.away : f.home];
  if (focus === "lawan") {
    for (const id of opp.playerIds) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + 25, 0, 95);
    for (const id of me.starters) g.players[id].morale = clamp(g.players[id].morale + 3, 0, 100);
  } else if (focus === "map") {
    for (const m of me.tactics.mapPriority.slice(0, 2)) me.tactics.familiarity[m] = clamp((me.tactics.familiarity[m] ?? 50) + 6, 0, 100);
  } else {
    for (const id of me.starters) g.players[id].fatigue = clamp(g.players[id].fatigue - 12, 0, 100);
  }
}
