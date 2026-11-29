import { describe, expect, it } from "vitest";
import { persuade, retireBase, retireChance, seasonRegens, seasonRetirements } from "./lifecycle";
import { Rng } from "./rng";
import { newGame } from "./world";

describe("retirement and regens", () => {
  it("retirement chance follows the real-data age table and the player's situation", () => {
    expect(retireBase(21)).toBe(0);
    expect(retireBase(24)).toBeCloseTo(0.02);
    expect(retireBase(26)).toBeCloseTo(0.1);
    expect(retireBase(28)).toBeCloseTo(0.25);
    expect(retireBase(33)).toBeCloseTo(0.5);
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 31 });
    const p = Object.values(g.players).find((x) => x.teamId === g.userTeamId)!;
    p.birth = "1998-01-01"; // 28
    const base = retireChance(g, p).p;
    p.retireThinking = true;
    persuade(g, new Rng(1), p);
    if (p.retireTalk === "bujuk") expect(retireChance(g, p).p).toBeLessThan(base);
    p.retireTalk = "kontrak";
    expect(retireChance(g, p).p).toBeLessThan(base);
  });

  it("regens top up every region so the world keeps its size", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 32 });
    const rng = new Rng(5);
    const before = Object.keys(g.players).length;
    for (let y = 0; y < 3; y++) {
      for (const p of Object.values(g.players)) p.birth = `${Number(p.birth.slice(0, 4)) - 1}${p.birth.slice(4)}`; // everyone a year older
      const out = seasonRetirements(g, rng);
      seasonRegens(g, rng, out);
    }
    const after = Object.keys(g.players).length;
    expect(Math.abs(after - before) / before).toBeLessThan(0.3);
    for (const r of ["americas", "emea", "china"]) expect(Object.values(g.players).some((p) => p.residency === r && p.story?.length && p.tier === "challengers")).toBe(true);
    expect(Object.values(g.staff).some((s) => s.name.includes('"'))).toBe(true); // a retired player became staff
  });
});
