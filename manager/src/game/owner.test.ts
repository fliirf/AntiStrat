import { describe, expect, it } from "vitest";
import { skip } from "./press";
import { expectedWin, ownerAfterMatch, ownerMigrate, ownerMonthly, setTarget, trustBaseline } from "./owner";
import { realLeagueTeams } from "./realworld";
import { newGame } from "./world";

// a club with a full real five: one with open seats starts so weak that every loss is expected
const full = realLeagueTeams("pacific").find((t) => t.name === "T1")!;
const game = () => newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: full.index, seed: 7, world: "asli" });

describe("owner trust", () => {
  it("results count against expectation: a loss to a far stronger side costs little, an upset win a lot", () => {
    const g = game();
    const me = g.teams[g.userTeamId];
    const others = Object.values(g.teams).filter((t) => !t.tier && t.region === "pacific" && t.id !== me.id)
      .sort((a, b) => expectedWin(g, me, a) - expectedWin(g, me, b));
    const strong = others[0], weak = others[others.length - 1];
    expect(expectedWin(g, me, strong)).toBeLessThan(expectedWin(g, me, weak));
    g.owner.trust = 50; ownerAfterMatch(g, strong, false, false); const lossStrong = 50 - g.owner.trust;
    g.owner.trust = 50; ownerAfterMatch(g, weak, false, false); const lossWeak = 50 - g.owner.trust;
    g.owner.trust = 50; ownerAfterMatch(g, strong, true, false); const winStrong = g.owner.trust - 50;
    expect(lossStrong).toBeLessThan(lossWeak);
    expect(winStrong).toBeGreaterThan(lossStrong);
  });

  it("skipping a press conference no longer costs trust", () => {
    const g = game();
    g.owner.trust = 50;
    g.press = { log: [], tones: {}, open: { id: "c1", date: g.date, kind: "post", status: "open", questions: [{ outlet: "x", text: "?", topic: "form", answers: [] }] } } as never;
    skip(g);
    expect(g.owner.trust).toBe(50);
  });

  it("met targets lift trust at once and the monthly review pulls a stuck manager back up", () => {
    const g = game();
    g.owner.trust = 2;
    for (const t of g.owner.targets) if (t.key !== "profit") setTarget(g, t, "tercapai");
    expect(g.owner.trust).toBeGreaterThan(2);
    const base = trustBaseline(g);
    expect(base).toBeGreaterThan(60);
    const before = g.owner.trust;
    for (let m = 0; m < 6; m++) ownerMonthly(g);
    expect(g.owner.trust).toBeGreaterThan(before + 20);
    expect(g.owner.trust).toBeLessThanOrEqual(base);
  });

  it("an old save stuck near zero is re-judged once", () => {
    const g = game();
    for (const t of g.owner.targets) if (t.key !== "profit") t.status = "tercapai";
    g.owner.trust = 1;
    expect(ownerMigrate(g)).toBe(true);
    expect(g.owner.trust).toBeGreaterThan(25);
    const t = g.owner.trust;
    expect(ownerMigrate(g)).toBe(false);
    expect(g.owner.trust).toBe(t);
  });
});
