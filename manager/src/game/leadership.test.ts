import { describe, expect, it } from "vitest";
import { addDays, ageOn, weekday } from "./dates";
import { addMentor, canMentor, iglMod, iglOf, leadershipWeekly, mentorships } from "./leadership";
import { Rng } from "./rng";
import { newGame } from "./world";

describe("leadership", () => {
  it("a reluctant caller plays worse; a strong IGL lifts the team", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 41 });
    const t = g.teams[g.userTeamId];
    const ps = t.starters.map((id) => g.players[id]);
    const caller = ps.find((p) => p.primaryRole !== "igl")!;
    caller.attrs.leadership = 8;
    t.igl = caller.id;
    expect(iglOf(g, t)?.id).toBe(caller.id);
    const other = ps.find((p) => p.id !== caller.id)!;
    expect(iglMod(g, t, caller)).toBeLessThan(iglMod(g, t, other));
    const weak = iglMod(g, t, other);
    caller.attrs.leadership = 20; caller.attrs.gameSense = 20; caller.attrs.komunikasi = 20;
    expect(iglMod(g, t, other)).toBeGreaterThan(weak + 0.2);
  });

  it("mentoring pairs a senior with a youngster and passes on habits", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 42 });
    const t = g.teams[g.userTeamId];
    const ps = t.playerIds.map((id) => g.players[id]).sort((a, b) => (a.birth < b.birth ? -1 : 1));
    const old = ps[0], kid = ps[ps.length - 1];
    kid.birth = addDays(g.date, -19 * 366);
    old.reputation = Math.max(old.reputation, kid.reputation + 1);
    expect(ageOn(kid.birth, g.date)).toBeLessThanOrEqual(23);
    expect(canMentor(g, kid.id, old.id)).not.toBeNull();
    expect(canMentor(g, old.id, kid.id)).toBeNull();
    addMentor(g, old.id, kid.id);
    expect(mentorships(g)).toHaveLength(1);
    old.hidden.profesionalisme = 20; kid.hidden.profesionalisme = 5;
    old.attrs.gameSense = 19; kid.attrs.gameSense = 8;
    const rng = new Rng(5);
    for (let w = 0; w < 52; w++) {
      while (weekday(g.date) !== 1) g.date = addDays(g.date, 1);
      leadershipWeekly(g, rng);
      g.date = addDays(g.date, 1);
    }
    expect(kid.hidden.profesionalisme).toBeGreaterThan(5);
    expect(kid.attrs.gameSense).toBeGreaterThan(9.5);
  });
});
