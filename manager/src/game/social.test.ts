import { describe, expect, it } from "vitest";
import { applySeries } from "./advance";
import { canClubPost, clubPost, mgrTag, posts, sentiment } from "./social";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("social feed", () => {
  it("fans, pundits and rivals react to results; a losing run brings the hashtag", () => {
    const g = newGame({ managerName: "Budi Santoso", nationality: "ID", region: "pacific", teamIndex: 3, seed: 21 });
    const u = g.userTeamId;
    const rng = new Rng(3);
    const opps = Object.values(g.teams).filter((t) => !t.tier && t.region === "pacific" && t.id !== u).slice(0, 4);
    const mine = opps.map((o, i) => ({ id: `fx-s${i}`, compId: g.comps[0].id, round: "Test", group: "A" as const, date: g.date, home: u, away: o.id, bestOf: 3 }));
    g.fixtures.push(...mine);
    for (const f of mine) {
      g.date = f.date;
      const h = g.teams[f.home], a = g.teams[f.away];
      let res = simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]);
      for (let i = 0; i < 40 && res.teams[res.winner] === u; i++) res = simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]);
      if (res.teams[res.winner] === u) res = { ...res, winner: (1 - res.winner) as 0 | 1, score: [res.score[1], res.score[0]] };
      applySeries(g, f, res);
    }
    const ps = posts(g);
    expect(ps.some((p) => p.kind === "fan")).toBe(true);
    expect(ps.some((p) => p.kind === "pundit")).toBe(true);
    expect(ps.some((p) => p.tags?.includes(mgrTag(g)))).toBe(true);
    expect(mgrTag(g)).toBe("#BudiOut");
    expect(sentiment(g)).toBeLessThan(50);
    expect(canClubPost(g)).toBe(true);
    const before = g.board!.fanMood;
    clubPost(g, "terimakasih");
    expect(g.board!.fanMood).toBeGreaterThan(before);
    expect(canClubPost(g)).toBe(false);
  });
});
