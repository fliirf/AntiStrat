import { describe, expect, it } from "vitest";
import { askBoard, boardCooldown, fanMood, fansAfterMatch, fansMonthly } from "./board";
import { monthlyFlows } from "./finance";
import { ownerMonthly } from "./owner";
import { Rng } from "./rng";
import { newGame } from "./world";

describe("board requests and fan mood", () => {
  it("a trusted manager usually gets the money; asking again waits for the cooldown", () => {
    let yes = 0;
    for (let i = 0; i < 40; i++) {
      const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 100 + i, world: "fiksi" });
      g.owner.trust = 85;
      const before = g.teams[g.userTeamId].balance;
      if (askBoard(g, new Rng(i), "budget").ok) { yes++; expect(g.teams[g.userTeamId].balance).toBeGreaterThan(before); }
      expect(boardCooldown(g, "budget")).toBeTruthy();
      expect(askBoard(g, new Rng(i), "budget").ok).toBe(false);
    }
    expect(yes).toBeGreaterThan(20);
  }, 30000);

  it("fan mood follows results and moves merch income", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 5 });
    const t = g.teams[g.userTeamId];
    const base = monthlyFlows(t, g).merch;
    for (let i = 0; i < 10; i++) fansAfterMatch(g, false, true);
    expect(fanMood(g)).toBeLessThan(30);
    expect(monthlyFlows(t, g).merch).toBeLessThan(base);
    const trust = g.owner.trust;
    fansMonthly(g);
    ownerMonthly(g);
    expect(g.owner.trust).toBeLessThan(trust);
  });
});
