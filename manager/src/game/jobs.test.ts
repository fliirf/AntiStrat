import { describe, expect, it } from "vitest";
import { acceptJob } from "./career";
import { advanceDay, applySeries } from "./advance";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { addDays, weekday } from "./dates";
import { applications, apply, interview, jobsDaily, jobsWeekly, takePendingMove, vacancies } from "./jobs";
import { Rng } from "./rng";
import { newGame, vctTeams } from "./world";
import type { GameState } from "./types";

function monday(g: GameState) { while (weekday(g.date) !== 1) g.date = addDays(g.date, 1); }

describe("manager job market", () => {
  it("an AI club on a losing run sacks its coach; the user applies, interviews and moves region", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 31 });
    g.manager.reputation = 90;
    const target = vctTeams(g).filter((t) => t.region === "emea").sort((a, b) => a.reputation - b.reputation)[0];
    const opp = vctTeams(g).find((t) => t.region === "emea" && t.id !== target.id)!;
    for (let i = 0; i < 6; i++) g.fixtures.push({ id: `fx-j${i}`, compId: g.comps[0].id, round: "T", date: addDays(g.date, -i - 1), home: target.id, away: opp.id, bestOf: 3,
      result: { score: [0, 2], winner: opp.id, maps: [], engine: "test" } });
    monday(g);
    const rng = new Rng(1);
    for (let i = 0; i < 30 && !vacancies(g).some((v) => v.teamId === target.id); i++) jobsWeekly(g, rng);
    expect(vacancies(g).some((v) => v.teamId === target.id)).toBe(true);
    expect(target.staffIds.some((id) => g.staff[id]?.role === "headCoach")).toBe(false);

    apply(g, target.id);
    expect(applications(g)).toHaveLength(1);
    g.date = addDays(g.date, 3);
    for (let i = 0; i < 20 && applications(g)[0].status === "menunggu"; i++) jobsDaily(g, new Rng(i));
    // a rejected application can be sent again for the test's sake
    if (applications(g)[0].status === "ditolak") { applications(g)[0].status = "wawancara"; }
    expect(applications(g)[0].status).toBe("wawancara");
    for (let k = 0; k < 10 && applications(g)[0].status !== "ditawari"; k++) { applications(g)[0].status = "wawancara"; g.idCounter++; interview(g, target.id, [2, 1, 2]); }
    expect(applications(g)[0].status).toBe("ditawari");
    const offer = g.inbox.find((m) => m.action?.type === "jobOffer" && m.action.fromTeamId === target.id && !m.resolved)!;
    const prev = g.userTeamId;
    acceptJob(g, offer.id, true);
    expect(g.userTeamId).toBe(prev);                 // another region: starts next season
    expect(g.jobs!.pendingMove).toBe(target.id);
    expect(takePendingMove(g)).toBe(target.id);
    expect(g.region).toBe("emea");
  });

  it("a region move takes effect at the new season and the next season plays on", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 8 });
    const target = vctTeams(g).find((t) => t.region === "americas")!;
    (g.jobs ??= { vacancies: [], apps: [], log: [] }).pendingMove = target.id;
    const rng = new Rng(g.rngSeed);
    const start = g.season;
    let after = 0;
    for (let day = 0; day < 500 && after < 60; day++) {
      const r = advanceDay(g, rng);
      if (r.stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
      if (r.stop === "gameover") break;
      if (g.season > start) after++;
    }
    expect(g.season).toBe(start + 1);
    expect(g.userTeamId).toBe(target.id);
    expect(g.region).toBe("americas");
    expect(g.comps.some((c) => c.kind === "league" && !c.region)).toBe(true);
    expect(g.comps.some((c) => c.region === "pacific")).toBe(true);
    expect(g.comps.find((c) => c.id.startsWith("kickoff") && !c.region)?.seeds).toContain(target.id);
  }, 60_000);
});
