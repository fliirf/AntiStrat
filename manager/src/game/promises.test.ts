import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { activePromises, credibility, makePromise, promiseOptions, promisesDaily } from "./promises";
import { newGame } from "./world";

describe("promises to players", () => {
  it("raises morale now, settles at the deadline, and moves credibility", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 5 });
    const t = g.teams[g.userTeamId];
    const p = g.players[t.playerIds.find((id) => !t.starters.includes(id))!];
    p.morale = 50;
    const opts = promiseOptions(g, p);
    expect(opts).toContain("signing");
    makePromise(g, p.id, "signing");
    expect(p.morale).toBeGreaterThan(50);
    expect(activePromises(g, p.id)).toHaveLength(1);
    expect(promiseOptions(g, p)).toHaveLength(0);   // one promise at a time
    // nobody is signed: at the deadline the promise is broken
    g.date = addDays(g.date, 80);
    const before = p.morale;
    promisesDaily(g);
    expect(g.promises![0].status).toBe("dilanggar");
    expect(p.morale).toBeLessThan(before);
    expect(credibility(g)).toBeLessThan(60);
    expect(g.inbox.some((m) => m.subject.includes("dibohongi"))).toBe(true);
  });

  it("a promise kept early when a strong player arrives", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 6 });
    const t = g.teams[g.userTeamId];
    const p = g.players[t.playerIds[0]];
    makePromise(g, p.id, "signing");
    const star = Object.values(g.players).filter((q) => q.teamId && q.teamId !== g.userTeamId).sort((a, b) => b.reputation - a.reputation)[0];
    g.promises![0].target = 0;
    t.playerIds.push(star.id); star.teamId = g.userTeamId;
    promisesDaily(g);
    expect(g.promises![0].status).toBe("ditepati");
    expect(credibility(g)).toBe(100);
  });
});
