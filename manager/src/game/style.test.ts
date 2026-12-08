import { describe, expect, it } from "vitest";
import { attackEdge } from "./style";
import { newGame } from "./world";

describe("team identity", () => {
  it("styles counter each other and stay within the clamp", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
    const [a, b] = Object.values(g.teams).filter((t) => t.region === "emea");
    for (const t of [a, b]) for (const k of Object.keys(t.tactics.sliders) as (keyof typeof t.tactics.sliders)[]) t.tactics.sliders[k] = 50;
    for (const t of [a, b]) for (const m of Object.keys(t.tactics.familiarity)) t.tactics.familiarity[m] = 80;
    expect(attackEdge(g, a, b, "haven").v).toBeCloseTo(0, 5);
    a.tactics.sliders.tempo = 95;
    b.tactics.sliders.agresiDefense = 10;          // passive defense: fast tempo pays
    const vsPassive = attackEdge(g, a, b, "haven").v;
    b.tactics.sliders.agresiDefense = 90;          // aggressive defense: fast tempo gets punished
    const vsAggro = attackEdge(g, a, b, "haven").v;
    expect(vsPassive).toBeGreaterThan(0.03);
    expect(vsAggro).toBeLessThan(0);
    for (const t of [a, b]) for (const k of Object.keys(t.tactics.sliders) as (keyof typeof t.tactics.sliders)[]) t.tactics.sliders[k] = 100;
    expect(Math.abs(attackEdge(g, a, b, "haven").v)).toBeLessThanOrEqual(0.25);
  });
});

describe("playbook and instructions", () => {
  it("a playbook plan changes the side bias, and a live plan overrides it", async () => {
    const { styleBias, withPlan } = await import("./style");
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
    const [a, b] = Object.values(g.teams).filter((t) => t.region === "emea");
    for (const t of [a, b]) for (const k of Object.keys(t.tactics.sliders) as (keyof typeof t.tactics.sliders)[]) t.tactics.sliders[k] = 50;
    for (const t of [a, b]) for (const m of Object.keys(t.tactics.familiarity)) t.tactics.familiarity[m] = 80;
    b.tactics.sliders.agresiDefense = 15; // passive defense
    const base = styleBias(g, a, b, "haven")[0];
    a.tactics.playbook = { haven: { atk: "rush" } };
    const rush = styleBias(g, a, b, "haven")[0];
    expect(rush).toBeGreaterThan(base);
    expect(styleBias(g, withPlan(a, ["default"]), b, "haven")[0]).toBeLessThan(rush);
  });

  it("instructions shift effective attributes", async () => {
    const { simTeam } = await import("./sim");
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
    const t = g.teams[g.userTeamId];
    for (const id of t.starters) g.players[id].attrs.trading = Math.min(g.players[id].attrs.trading, 15);   // room below the cap
    const before = simTeam(g, t, t.starters, "haven").attrs[0];
    t.tactics.instructions = { [t.starters[0]]: "aman" };
    const after = simTeam(g, t, t.starters, "haven").attrs[0];
    expect(after.trading).toBeGreaterThan(before.trading);
    expect(after.agresi).toBeLessThan(before.agresi);
  });
});
