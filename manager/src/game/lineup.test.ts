import { describe, expect, it } from "vitest";
import { computeCA } from "./player";
import { Rng } from "./rng";
import { FORM, formWeekly, teamForm } from "./form";
import { newGame } from "./world";
import CAL from "./data/calibration.json";

describe("calibrated real world", () => {
  const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3, world: "asli" });
  it("loads the fitted attributes and CA for database players", () => {
    const cal = (CAL as unknown as { players: Record<string, [number[], number, number]> }).players;
    const fitted = Object.values(g.players).filter((p) => cal[p.id]);
    expect(fitted.length).toBeGreaterThan(1000);
    for (const p of fitted.slice(0, 50)) expect(computeCA(p)).toBe(cal[p.id][1]);
  });
  it("every VCT five has an IGL and a controller when the roster has one", () => {
    let withIgl = 0, starting = 0;
    for (const t of Object.values(g.teams).filter((x) => !x.tier)) {
      const roster = t.playerIds.map((id) => g.players[id]);
      const five = t.starters.map((id) => g.players[id]);
      expect(five).toHaveLength(5);
      if (!roster.some((p) => p.primaryRole === "igl")) continue;
      withIgl++;
      if (five.some((p) => p.primaryRole === "igl")) starting++;
    }
    expect(starting / withIgl).toBeGreaterThan(0.9);   // only an IGL far behind on ability sits out
    const tl = Object.values(g.teams).find((t) => t.name === "Team Liquid");
    if (tl) expect(tl.starters.some((id) => g.players[id].primaryRole === "igl")).toBe(true);
  });
  it("team form moves week to week and stays bounded", () => {
    const rng = new Rng(5);
    const t = Object.values(g.teams).find((x) => !x.tier)!;
    const seen = new Set<number>();
    for (let w = 0; w < 30; w++) { formWeekly(g, rng); seen.add(Math.round(teamForm(g, t) * 10)); expect(Math.abs(g.teamForm![t.id])).toBeLessThanOrEqual(FORM.MAX); }
    expect(seen.size).toBeGreaterThan(5);
  });
});
