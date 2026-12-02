import { describe, expect, it } from "vitest";
import { clubLegends, considerHall, legacyScore } from "./legends";
import { newGame } from "./world";

describe("Hall of Fame", () => {
  it("a decorated retiree is inducted and becomes a club legend; a journeyman is not", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 71 });
    const t = g.teams[g.userTeamId];
    const [star, plain] = t.playerIds.map((id) => g.players[id]);
    star.honours = [`Juara VCT Champions Austin 2027 (${t.name})`, `Juara Masters Seoul 2027 (${t.name})`, `MVP Musim 2027 (${t.name})`, "Juara Kickoff 2027 (Klub Lama)"];
    star.reputation = 80;
    plain.honours = []; plain.reputation = 20;
    expect(legacyScore(star)).toBeGreaterThanOrEqual(60);
    expect(legacyScore(plain)).toBeLessThan(60);
    considerHall(g, star, t);
    considerHall(g, plain, t);
    expect(g.hallOfFame).toHaveLength(1);
    expect(g.hallOfFame![0].titles).toBe(3);
    expect(g.hallOfFame![0].teams).toEqual(expect.arrayContaining([t.name, "Klub Lama"]));
    expect(clubLegends(g, t).map((e) => e.id)).toEqual([star.id]);
    expect(g.inbox.some((m) => m.subject.includes("Hall of Fame"))).toBe(true);
  });
});
