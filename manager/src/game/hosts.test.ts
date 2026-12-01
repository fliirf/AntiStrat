import { describe, expect, it } from "vitest";
import { championsRegion, CITY_POOL, generateHosts } from "./hosts";
import { migrate, SAVE_VERSION } from "./migrate";
import type { GameState, RegionId } from "./types";

describe("host cities", () => {
  it("uses the announced 2027 hosts", () => {
    const h = generateHosts(null, 2027);
    expect([h.masters1.city, h.masters2.city, h.champions.city]).toEqual(["Seoul", "Valencia", "Austin"]);
    expect(h.kickoff.pacific.city).toBe("Bangkok");
  });

  it("rotates Champions by region and never sends both Masters to one region", () => {
    expect(championsRegion(2026)).toBe("china");
    expect(championsRegion(2028)).toBe("pacific");
    const g = { hosts: {} } as unknown as GameState;
    const regionOf = (city: string) => (Object.keys(CITY_POOL) as RegionId[]).find((r) => CITY_POOL[r].some((c) => c.city === city));
    for (let y = 2028; y < 2040; y++) {
      const h = generateHosts(g, y, 7);
      g.hosts![y] = h;
      expect(regionOf(h.champions.city)).toBe(championsRegion(y));
      const rs = [regionOf(h.masters1.city), regionOf(h.masters2.city), regionOf(h.champions.city)];
      expect(new Set(rs).size).toBe(3);
      // no city hosts the same event two years running
      expect(h.champions.city).not.toBe(g.hosts![y - 1]?.champions.city);
    }
  });

  it("migrates an old save: renames fixed Masters names and archives finished competitions", () => {
    const g = {
      version: 1, season: 2029, date: "2029-02-25", region: "pacific", saveId: "save-x", userTeamId: "t1",
      teams: { t1: { id: "t1", name: "A", region: "pacific", starters: [], playerIds: [] }, t2: { id: "t2", name: "B", region: "pacific", starters: [], playerIds: [] }, t3: { id: "t3", name: "A Academy", region: "pacific", starters: [], playerIds: [], tier: 2 } },
      players: {}, fixtures: [], inbox: [],
      comps: [
        { id: "kickoff-2029", name: "VCT 2029 Kickoff", short: "Kickoff", kind: "league", start: "2029-01-14", end: "2029-02-05", status: "done", champion: "t1", placings: { t1: "Juara", t2: "Runner-up" } },
        { id: "masters1-2029", name: "Masters Santiago 2029", short: "Masters 1", kind: "event", start: "2029-02-20", end: "2029-03-08", status: "running" },
        { id: "champions-2029", name: "VCT Champions 2029", short: "Champions", kind: "event", start: "2029-09-18", end: "2029-10-12", status: "upcoming" },
      ],
    } as unknown as GameState;
    migrate(g);
    expect(g.version).toBe(SAVE_VERSION);
    expect(g.comps[1].name).toBe(`Masters ${g.comps[1].host!.city} 2029`);
    expect(g.comps[2].name).toMatch(/^VCT Champions \S/);
    expect(g.comps[2].host).toBeTruthy();
    expect(g.archive?.[0]).toMatchObject({ compId: "kickoff-2029", champion: "t1", runnerUp: "t2" });
    expect(g.teams.t3.academyOf).toBe("t1");
    migrate(g); // idempotent
    expect(g.archive).toHaveLength(1);
  });
});
