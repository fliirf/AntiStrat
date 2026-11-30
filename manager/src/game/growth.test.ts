import { describe, expect, it } from "vitest";
import { devFactors, expectedRating, LEVEL, mapRating, paDrift, recordMap } from "./growth";
import { computeCA } from "./player";
import { newGame } from "./world";

const box = (k: number, d: number, kast: number, fk = 2, fd = 2, clutchWon = 0) => ({ k, d, fk, fd, kast, clutchWon });

describe("match-driven development", () => {
  it("rates maps around 1.0 for an average line and rewards big games", () => {
    expect(mapRating(box(16, 16, 16), 22)).toBeCloseTo(1, 1);
    expect(mapRating(box(26, 12, 19, 6, 1, 1), 22)).toBeGreaterThan(1.2);
    expect(mapRating(box(8, 19, 11, 0, 5), 22)).toBeLessThan(0.8);
  });

  it("weights experience by level and performance against what CA predicts", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 21 });
    const [a, b] = g.teams[g.userTeamId].starters.map((id) => g.players[id]);
    const exp = expectedRating(computeCA(a));
    recordMap(a, box(16, 16, 16), 22, LEVEL.champions);
    recordMap(b, box(16, 16, 16), 22, LEVEL.scrim);
    expect(devFactors(a, true).xpF).toBeGreaterThan(devFactors(b, true).xpF);
    // a strong line beats the expectation, a weak one does not
    const c = g.players[g.teams[g.userTeamId].starters[2]], d = g.players[g.teams[g.userTeamId].starters[3]];
    recordMap(c, box(28, 10, 19, 6, 1), 22, LEVEL.league);
    recordMap(d, box(7, 19, 10, 0, 5), 22, LEVEL.league);
    expect(devFactors(c, true).perfF).toBeGreaterThan(1);
    expect(devFactors(d, true).perfF).toBeLessThan(1);
    expect(exp).toBeGreaterThan(0.6);
    // no matches: training only, starters keep a bit more than the bench
    const e = g.players[g.teams[g.userTeamId].starters[4]];
    expect(devFactors(e, true).xpF).toBeGreaterThan(devFactors(e, false).xpF);
  });

  it("PA drifts only after many maps and never more than 5", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 22 });
    const p = g.players[g.teams[g.userTeamId].starters[0]];
    const base = p.pa;
    for (let i = 0; i < 3; i++) recordMap(p, box(30, 8, 20, 7, 0, 1), 22, LEVEL.masters);
    expect(paDrift(p)).toBe(0); // one hot event is noise
    for (let i = 0; i < 300; i++) { recordMap(p, box(30, 8, 20, 7, 0, 1), 22, LEVEL.league); paDrift(p); }
    expect(p.pa).toBeGreaterThan(base);
    expect(p.pa).toBeLessThanOrEqual(base + 5);
  });
});
