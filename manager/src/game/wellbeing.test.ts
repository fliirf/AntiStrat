import { describe, expect, it } from "vitest";
import { addDays, weekday } from "./dates";
import { Rng } from "./rng";
import { giveBreak, psychSession, stressMod, stressOf, wellbeingWeekly } from "./wellbeing";
import { newGame } from "./world";

describe("mental load and burnout", () => {
  it("a calm week keeps stress moderate; overload leads to burnout; a break helps", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 51 });
    const t = g.teams[g.userTeamId];
    const rng = new Rng(9);
    const week = () => { while (weekday(g.date) !== 1) g.date = addDays(g.date, 1); wellbeingWeekly(g, rng); g.date = addDays(g.date, 1); };
    for (let i = 0; i < 8; i++) week();
    const calm = t.playerIds.map((id) => stressOf(g.players[id]));
    expect(Math.max(...calm)).toBeLessThan(60);
    // overload: exhausted, unhappy, losing
    const p = g.players[t.starters[0]];
    const opp = Object.values(g.teams).find((x) => !x.tier && x.id !== t.id)!;
    for (let i = 0; i < 5; i++) g.fixtures.push({ id: `fx-w${i}`, compId: g.comps[0].id, round: "T", date: addDays(g.date, -i - 1), home: t.id, away: opp.id, bestOf: 3, result: { score: [0, 2], winner: opp.id, maps: [], engine: "t" } });
    let burnt = false;
    for (let i = 0; i < 20 && !burnt; i++) {
      p.fatigue = 95; p.morale = 20;
      week();
      burnt = !!p.injuryNote?.startsWith("Burnout") && !!p.injuryUntil && p.injuryUntil > g.date;
    }
    expect(burnt).toBe(true);
    expect(g.inbox.some((m) => m.subject.includes("burnout"))).toBe(true);
    const q = g.players[t.starters[1]];
    q.stress = 80;
    expect(stressMod(q)).toBeLessThan(-0.2);
    giveBreak(g, q.id);
    psychSession(g, q.id);
    expect(stressOf(q)).toBeLessThan(50);
  });
});
