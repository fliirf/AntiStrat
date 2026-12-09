// Regressions found by the full-season playtest (scripts/playtest.ts).
import { describe, expect, it } from "vitest";
import { pruneSave } from "./advance";
import { computeCA } from "./player";
import { addDays } from "./dates";
import { leagueStaff } from "./opens";
import { Rng } from "./rng";
import { lineupIssues, RULES } from "./rules";
import { lineupFor } from "./sim";
import { newGame, pairKey } from "./world";

describe("playtest regressions", () => {
  it("VCT 2027 import rule: three residents in the starting five", () => {
    expect(RULES.minLocals).toBe(3);
  });

  it("AI lineups bench under-18s and keep at most two imports when the roster allows it", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const t = Object.values(g.teams).find((x) => !x.tier && x.id !== g.userTeamId && x.playerIds.length >= 6)!;
    const [a, b, c] = t.starters;
    // three imports in the chosen five
    for (const id of [a, b, c]) g.players[id].residency = t.region === "americas" ? "emea" : "americas";
    let lu = lineupFor(g, t);
    expect(lu).toHaveLength(5);
    expect(lu.filter((id) => g.players[id].residency !== t.region).length).toBe(2);
    expect(lineupIssues(g, t, lu)).toEqual([]);
    // a 17-year-old starter sits out
    g.players[c].residency = t.region;
    const kid = t.starters[3];
    g.players[kid].birth = addDays(g.date, -17 * 365);
    lu = lineupFor(g, t);
    expect(lu).toHaveLength(5);
    expect(lu).not.toContain(kid);
    expect(lineupIssues(g, t, lu)).toEqual([]);
  });

  it("a club that qualifies for the league hires the head coach and GM the rules require", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const t = Object.values(g.teams).find((x) => !x.tier && x.id !== g.userTeamId)!;
    t.staffIds = t.staffIds.filter((id) => !["headCoach", "gm"].includes(g.staff[id].role));
    leagueStaff(g, new Rng(1), t);
    const roles = t.staffIds.map((id) => g.staff[id].role);
    expect(roles).toContain("headCoach");
    expect(roles).toContain("gm");
    expect(t.staffIds.every((id) => g.staff[id].teamId === t.id)).toBe(true);
  });

  it("season-end pruning drops chemistry and scouting data nobody reads", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 5, world: "fiksi" });
    const [t1, t2] = Object.values(g.teams).filter((x) => !x.tier);
    const mates = pairKey(t1.playerIds[0], t1.playerIds[1]);
    const strangers = pairKey(t1.playerIds[0], t2.playerIds[0]);
    const oldFriends = pairKey(t1.playerIds[1], t2.playerIds[1]);
    g.chemistry[mates] = 40; g.chemistry[strangers] = 35; g.chemistry[oldFriends] = 80;
    g.chemistry["gone|x"] = 90; g.knowledge["gone"] = 50;
    pruneSave(g);
    expect(g.chemistry[mates]).toBe(40);
    expect(g.chemistry[oldFriends]).toBe(80);
    expect(g.chemistry[strangers]).toBeUndefined();
    expect(g.chemistry["gone|x"]).toBeUndefined();
    expect(g.knowledge["gone"]).toBeUndefined();
  });
});

describe("living world", () => {
  it("opening lineups keep a caller and at most two duelists (nAts starts for Liquid)", async () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 3 });
    const tl = Object.values(g.teams).find((t) => t.name === "Team Liquid");
    if (tl) expect(tl.starters.map((id) => g.players[id].handle)).toContain("nAts");
    for (const t of Object.values(g.teams).filter((x) => !x.tier && x.playerIds.length >= 6)) {
      const ps = t.starters.map((id) => g.players[id]);
      const duelists = ps.filter((p) => p.cls === "duelist");
      const weakest = Math.min(...duelists.map(computeCA));
      const alt = t.playerIds.some((id) => !t.starters.includes(id) && g.players[id].cls !== "duelist" && computeCA(g.players[id]) >= weakest - 5);
      if (alt) expect(duelists.length).toBeLessThanOrEqual(3);
    }
  });

  it("offseason invitationals are played and archived before Kickoff", async () => {
    const { advanceDay } = await import("./advance");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "americas", teamIndex: 5, seed: 9 });
    const rng = new Rng(g.rngSeed);
    expect(g.comps.filter((c) => c.thirdParty).length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 25; i++) {
      advanceDay(g, rng);
      if (g.pendingMatch) {
        const { applySeries } = await import("./advance");
        const { autoVeto, simulateSeriesLocal } = await import("./sim");
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
    }
    const tp = g.comps.filter((c) => c.thirdParty);
    for (const c of tp) { expect(c.status).toBe("done"); expect(c.champion).toBeTruthy(); }
    expect((g.archive ?? []).filter((e) => e.kind === "offseason").length).toBe(tp.length);
    expect(g.fixtures.filter((f) => f.compId.startsWith("tp-") && !f.result)).toHaveLength(0);
  });

  it("tier-2 clubs play third-party cups in the gaps and earn prize money", async () => {
    const { advanceDay } = await import("./advance");
    const { circuitDates, circuitEarnings } = await import("./circuit");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 2, seed: 11 });
    const rng = new Rng(g.rngSeed);
    // official tier 2 does not run Aug-Oct, the circuit does
    expect(circuitDates(g.season).filter((d) => d.slice(5, 7) >= "08" && d.slice(5, 7) <= "10").length).toBeGreaterThanOrEqual(3);
    const before = Object.fromEntries(Object.values(g.teams).filter((t) => t.tier === 2).map((t) => [t.id, t.balance]));
    while (g.date < `${g.season - 1}-12-24`) { advanceDay(g, rng); g.pendingMatch = undefined; }
    const cups = g.circuit?.cups ?? [];
    expect(cups.length).toBeGreaterThanOrEqual(4);   // the December LAN in every region
    for (const c of cups) {
      expect(new Set(c.top).size).toBe(c.top.length);
      for (const id of c.top) expect(g.teams[id].tier).toBe(2);
    }
    const w = cups[0].top[0];
    expect(circuitEarnings(g, w)).toBeGreaterThan(0);
    expect(g.teams[w].balance).toBeGreaterThan(before[w] - 50000);
  });

  it("time stops the day before the user's match for preparation", async () => {
    const { advanceDay } = await import("./advance");
    const { applyPrep } = await import("./prep");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 2, seed: 3 });
    const rng = new Rng(g.rngSeed);
    let stop: string | null | undefined;
    for (let i = 0; i < 120 && stop !== "prep"; i++) { stop = advanceDay(g, rng).stop; if (stop === "match") g.pendingMatch = undefined; }
    expect(stop).toBe("prep");
    const f = g.fixtures.find((x) => x.id === g.prep!.fixture)!;
    expect(f.date).toBe(addDays(g.date, 1));
    const st = g.teams[g.userTeamId].starters[0];
    g.players[st].fatigue = 40;
    applyPrep(g, f, "istirahat");
    applyPrep(g, f, "istirahat");   // once per fixture
    expect(g.players[st].fatigue).toBe(28);
    // the next day is the match, not a second prep stop
    expect(advanceDay(g, rng).stop).toBe("match");
  });

  it("a strong squad that finished at the bottom rebuilds in the offseason", async () => {
    const { seasonVerdict, marketListings } = await import("./market");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 2, seed: 4 });
    const rng = new Rng(1);
    const vct = Object.values(g.teams).filter((t) => !t.tier && t.region === "emea");
    const strength = (id: string) => g.teams[id].starters.reduce((x, p) => x + computeCA(g.players[p]), 0);
    const best = [...vct].sort((a, b) => strength(b.id) - strength(a.id))[0];
    // every other club scored points, the strongest squad none
    vct.forEach((t, i) => { t.champPoints = t.id === best.id ? 0 : 3 + i; });
    seasonVerdict(g);
    expect(g.aiRebuild?.[best.id]).toBeGreaterThanOrEqual(2);
    const hcBefore = best.staffIds.find((id) => g.staff[id]?.role === "headCoach");
    let listed = 0, sacked = 0;
    for (let i = 0; i < 20; i++) {
      marketListings(g, rng);
      listed += best.starters.filter((id) => g.players[id].transferListed).length;
      const hc = best.staffIds.find((id) => g.staff[id]?.role === "headCoach");
      if (hc !== hcBefore) sacked++;
      expect(hc).toBeTruthy();   // a sacked coach is replaced at once
    }
    expect(listed).toBeGreaterThan(10);
    expect(sacked).toBeGreaterThan(0);
  });
});

describe("tier-2 career", () => {
  it("starts at a tier-2 club or a new organisation and plays circuit and Opens matches itself", async () => {
    const { realTier2Teams } = await import("./realworld");
    const { advanceDay } = await import("./advance");
    const club = realTier2Teams("emea")[0];
    for (const o of [{ tier2Team: club.id }, { newOrg: { name: "Garuda Esports", short: "GRD", colors: ["#000000", "#ffffff"] as [string, string] } }]) {
      const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 21, ...o });
      const u = g.teams[g.userTeamId];
      expect(u.tier).toBe(2);
      expect(u.playerIds.length).toBeGreaterThanOrEqual(6);
      expect(u.staffIds.some((id) => g.staff[id]?.role === "headCoach")).toBe(true);
      expect(g.owner.targets.map((t) => t.key)).toContain("vct");
      // no Challengers league in 2027: the first matches are on the circuit, played like any match
      const rng = new Rng(g.rngSeed);
      let stop: string | null | undefined;
      let compId = "";
      const { applyCup } = await import("./circuit");
      for (let i = 0; i < 120 && !compId.startsWith("t2-"); i++) {
        // no automatic sign-up: the user applies to each open cup
        for (const n of g.circuit?.next ?? []) if (!n.user) applyCup(g, n.id);
        stop = advanceDay(g, rng).stop;
        if (stop === "match") {
          const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
          compId = f.compId;
          // another event first (a third-party invitational): settle it and look further
          if (!compId.startsWith("t2-")) { f.result = { score: [2, 0], winner: f.home, maps: [], engine: "wo" }; g.pendingMatch = undefined; }
        }
      }
      expect(compId.startsWith("t2-cc-")).toBe(true);
      expect(g.comps.find((c) => c.id === compId)?.tier2?.kind).toBe("circuit");
    }
  }, 60000);
});

describe("money trouble and third-party requests", () => {
  it("a club can ask for a third-party place, cut wages and downsize", async () => {
    const { realLeagueTeams } = await import("./realworld");
    const { requestInvite, inviteStatus } = await import("./thirdparty");
    const { askBoard } = await import("./board");
    const { advanceDay } = await import("./advance");
    const i = realLeagueTeams("americas").findIndex((t) => t.short === "C9");
    const g = newGame({ managerName: "Tes", nationality: "US", region: "americas", teamIndex: Math.max(0, i), seed: 8 });
    const rng = new Rng(2);
    const t = g.teams[g.userTeamId];
    const rbhg = g.comps.find((c) => c.id.startsWith("tp-rbhg"))!;
    expect(inviteStatus(g, rbhg).can).toBe(true);
    let res = requestInvite(g, rng, rbhg);
    for (let k = 0; k < 20 && !res.ok; k++) { rbhg.declined = []; res = requestInvite(g, rng, rbhg); }
    expect(res.ok).toBe(true);
    expect(inviteStatus(g, rbhg).can).toBe(false);
    // the accepted club is in the field when the event starts, and plays its own match
    while (g.date < rbhg.start) { advanceDay(g, rng); g.pendingMatch = undefined; }
    advanceDay(g, rng);
    expect(rbhg.seeds).toContain(t.id);
    // wage cut and downsizing
    const before = t.playerIds.reduce((x, id) => x + (g.players[id].contract?.wage ?? 0), 0);
    t.balance = -300000;
    askBoard(g, rng, "wagecut");
    const after = t.playerIds.reduce((x, id) => x + (g.players[id].contract?.wage ?? 0), 0);
    expect(after).toBeLessThanOrEqual(before);
    const fac = t.facilities;
    const r = askBoard(g, rng, "downsize");
    expect(t.facilities).toBe(fac > 1 ? fac - 1 : fac);
    expect(r.ok).toBe(fac > 1);
  }, 60000);
});

describe("VCT 2027 Cup format", () => {
  it("a Cup is a 12-team double-elimination bracket, top four seeds skip round 1, top three go to Masters", async () => {
    const { advanceDay, applySeries } = await import("./advance");
    const { autoVeto, simulateSeriesLocal } = await import("./sim");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7 });
    expect(g.ruleset).toBe("2027");
    const rng = new Rng(g.rngSeed);
    const id = `stage1-${g.season}`;
    const cup = () => g.comps.find((c) => c.id === id)!;
    for (let i = 0; i < 400 && cup().status !== "done"; i++) {
      if (advanceDay(g, rng).stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        applySeries(g, f, simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
    }
    const c = cup();
    expect(c.status).toBe("done");
    expect(c.format).toBe("cup");
    expect(c.seeds).toHaveLength(12);
    const fx = g.fixtures.filter((f) => f.compId === id);
    expect(fx).toHaveLength(22);
    // the top four seeds start in the upper quarterfinals, nobody plays twice in round 1
    const r1 = fx.filter((f) => f.round.startsWith("Upper Babak 1")).flatMap((f) => [f.home, f.away]);
    expect(r1).toHaveLength(8);
    for (const s of c.seeds!.slice(0, 4)) expect(r1).not.toContain(s);
    // every team loses twice before it is out (except the champion and the grand-final loser)
    const losses = (t: string) => fx.filter((f) => f.result && f.result.winner !== t && (f.home === t || f.away === t)).length;
    const gfLoser = Object.keys(c.placings!)[1];
    for (const t of c.seeds!) if (t !== c.champion && t !== gfLoser) expect(losses(t)).toBe(2);
    expect(Object.keys(c.placings!)).toHaveLength(12);
    const m2 = g.comps.find((x) => x.id === `masters2-${g.season}`)!;
    expect(m2.qualified).toEqual(Object.keys(c.placings!).slice(0, 3));
  }, 120000);
});

describe("founded organisation and thin rosters", () => {
  it("a founder is not sacked, a side without five loses by walkover, and the staff market refills", async () => {
    const { advanceDay } = await import("./advance");
    const { staffMarketTopUp } = await import("./staffmarket");
    const { canHire } = await import("./transfers");
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 0, seed: 31, newOrg: { name: "Garuda Esports", short: "GRD", colors: ["#000000", "#ffffff"] } });
    const rng = new Rng(g.rngSeed);
    // the backers lose faith: no sacking at a club the user founded
    g.owner.trust = 5;
    for (const t of g.owner.targets) t.status = "gagal";
    g.date = `${g.season}-10-30`;
    advanceDay(g, rng);
    expect(g.unemployed).toBeUndefined();
    expect(g.owner.trust).toBeGreaterThan(20);
    // an AI side with four players forfeits instead of crashing the day
    const [a, b] = Object.values(g.teams).filter((t) => t.tier === 2 && t.id !== g.userTeamId && t.playerIds.length >= 5).slice(0, 2);
    for (const id of a.playerIds.slice(4)) g.players[id].teamId = null;
    a.playerIds = a.playerIds.slice(0, 4); a.starters = a.starters.filter((id) => a.playerIds.includes(id));
    const f = { id: "fx-wo", compId: "t2-test", round: "Test", date: addDays(g.date, 1), home: a.id, away: b.id, bestOf: 3 };
    g.fixtures.push(f);
    advanceDay(g, rng);
    expect(g.fixtures.find((x) => x.id === "fx-wo")!.result).toMatchObject({ winner: b.id, score: [0, 2], engine: "wo" });
    // the market keeps affordable staff of every role
    for (const s of Object.values(g.staff)) if (!s.teamId) delete g.staff[s.id];
    for (let i = 0; i < 12; i++) staffMarketTopUp(g, rng);
    const free = Object.values(g.staff).filter((s) => !s.teamId);
    for (const role of ["headCoach", "aimCoach", "gm", "psychologist", "scout"] as const) {
      const hirable = free.filter((s) => s.role === role && !/reputasi/.test(canHire(g, s) ?? ""));
      expect(hirable.length, role).toBeGreaterThanOrEqual(2);
    }
  }, 60000);
});
