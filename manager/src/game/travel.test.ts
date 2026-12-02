import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { modifiers, teamChemistry } from "./sim";
import { bookTrip, canHomeCamp, jetlagHours, startHomeCamp, travelDaily, zoneGap } from "./travel";
import { newGame } from "./world";

function setup() {
  const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 11 });
  const t = g.teams[g.userTeamId];
  const c = g.comps.find((x) => x.host && x.host.country === "US") ?? g.comps.find((x) => x.kind === "event")!;
  c.host = { city: "Austin", country: "US" };
  const opp = Object.values(g.teams).find((x) => !x.tier && x.region === "americas")!;
  const first = addDays(c.start, 3);
  g.fixtures.push({ id: "fx-test", compId: c.id, round: "Test", date: first, home: t.id, away: opp.id, bestOf: 3 });
  return { g, t, c, opp, first };
}

describe("travel and jet lag", () => {
  it("a Pacific team flying to Austin plays jet-lagged unless it arrives early", () => {
    const { g, t, c, opp, first } = setup();
    expect(zoneGap(t, c)).toBeGreaterThanOrEqual(10);
    g.date = first;
    expect(jetlagHours(g, t)).toBeGreaterThan(5);
    expect(jetlagHours(g, opp)).toBe(0);           // short hop for an Americas team
    const p = g.players[t.starters[0]];
    expect(modifiers(g, t, p, "ascent", "", teamChemistry(g, t.starters)).jetlag).toBeLessThan(-0.2);
    g.date = addDays(first, -20);
    expect(bookTrip(g, c.id, "bootcamp")).toBeNull();
    g.date = first;
    expect(jetlagHours(g, t)).toBe(0);
  });

  it("a bootcamp builds chemistry and familiarity, costs money and has a cooldown", () => {
    const { g, t } = setup();
    const bal = t.balance;
    const chem = teamChemistry(g, t.starters);
    expect(canHomeCamp(g)).toBeNull();
    startHomeCamp(g);
    expect(t.balance).toBeLessThan(bal);
    for (let i = 0; i < 7; i++) { travelDaily(g); g.date = addDays(g.date, 1); }
    expect(teamChemistry(g, t.starters)).toBeGreaterThan(chem + 3);
    expect(g.travel!.camp).toBeUndefined();
    expect(canHomeCamp(g)).toContain("hari lagi");
  });
});
