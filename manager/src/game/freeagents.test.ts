import { describe, expect, it } from "vitest";
import DB from "./data/realdb.json";
import { joinAcademy } from "./academy";
import { advanceDay } from "./advance";
import { ageOn } from "./dates";
import { academyMarket, freeAgents, levelOf, seedFreeAgents } from "./freeagents";
import { computeCA, knowledgeOf } from "./player";
import { realLeagueTeams } from "./realworld";
import { Rng } from "./rng";
import { isHomeResident } from "./subregions";
import { minWage, playerDecision } from "./transfers";
import type { RegionId } from "./types";
import { newGame, type NewGameOpts } from "./world";

const real = new Set((DB as unknown as { players: { id: string }[] }).players.map((p) => p.id));
const start = (o: Partial<NewGameOpts>) => newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 11, ...o });
const org = (homePool: string) => ({ name: "Garuda Test", short: "GRD", colors: ["#111111", "#ffffff"] as [string, string], homePool });
const HOMES: [RegionId, string, string][] = [["pacific", "ID", "Indonesia"], ["pacific", "KR", "Korea"], ["pacific", "AU", "Oceania"],
  ["americas", "US", "North America"], ["americas", "MX", "LATAM North"], ["emea", "MA", "MENA"], ["china", "CN", "China"]];

describe("starting squad and free agents", () => {
  it("a new organisation starts with generated tier-3 players from its home sub-region", () => {
    for (const [region, nationality, home] of HOMES) {
      const g = start({ region, nationality, newOrg: org(home) });
      const t = g.teams[g.userTeamId], squad = t.playerIds.map((id) => g.players[id]);
      expect(squad).toHaveLength(6);
      expect(new Set(t.starters).size).toBe(5);
      expect(squad.some((p) => real.has(p.id))).toBe(false);
      expect(squad.every((p) => levelOf(p) === "t3" && isHomeResident(p, t) && ageOn(p.birth, g.date) >= 18)).toBe(true);
      expect(new Set(squad.map((p) => p.cls)).size).toBe(4);
      expect(squad.some((p) => p.primaryRole === "igl")).toBe(true);
    }
  });

  it("an existing club keeps its real players and gets tier-3 players only in the open seats", () => {
    const teams = realLeagueTeams("pacific");
    const pick = teams.find((t) => t.players > 0 && t.players < 6)!;
    const g = start({ teamIndex: pick.index });
    const squad = g.teams[g.userTeamId].playerIds.map((id) => g.players[id]);
    expect(g.userTeamId).toBe(pick.id);
    expect(squad.filter((p) => real.has(p.id))).toHaveLength(pick.players);
    expect(squad.filter((p) => !real.has(p.id)).every((p) => levelOf(p) === "t3")).toBe(true);
    expect(squad).toHaveLength(6);
  });

  it("generated players and academy leavers are visible free agents, and some will join a new club", () => {
    const g = start({ newOrg: org("Indonesia") });
    const t = g.teams[g.userTeamId];
    const seen = freeAgents(g).filter((p) => !real.has(p.id) && isHomeResident(p, t) && knowledgeOf(g, p) >= 15);
    expect(seen.length).toBeGreaterThanOrEqual(24);
    expect(seen.some((p) => /akademi/.test(p.club ?? ""))).toBe(true);
    const willing = seen.filter((p) => playerDecision(g, p, t, { wage: Math.max(minWage(t), 25000), years: 1, signingBonus: 0, buyout: 100000, starter: true, streaming: false }).ok);
    expect(willing.length).toBeGreaterThan(5);
    const n = Object.keys(g.players).length;
    seedFreeAgents(g, new Rng(1));
    expect(Object.keys(g.players)).toHaveLength(n);
  });

  it("a youth-side player can join the academy and his side finds a new teenager, not a pro", () => {
    const g = start({ newOrg: org("Indonesia") });   // no match in the first week to stop at
    g.academy = { level: 1, season: { w: 0, l: 0 }, open: true };
    const side = Object.values(g.teams).find((t) => t.youth === "youth")!;
    const picks = side.playerIds.map((id) => g.players[id]).filter((p) => academyMarket(g).includes(p) && isHomeResident(p, g.teams[g.userTeamId]));
    for (const p of picks.slice(0, 2)) { joinAcademy(g, p); expect(p.academyOf).toBe(g.userTeamId); expect(side.playerIds).not.toContain(p.id); }
    expect(picks.length).toBeGreaterThan(0);
    side.playerIds.slice(4).forEach((id) => { g.players[id].teamId = null; });
    side.playerIds = side.playerIds.slice(0, 4);
    const rng = new Rng(3);
    for (let i = 0; i < 8; i++) advanceDay(g, rng);   // clubs restock weekly
    expect(side.playerIds).toHaveLength(6);
    expect(side.playerIds.every((id) => computeCA(g.players[id]) < 135 && ageOn(g.players[id].birth, g.date) <= 18)).toBe(true);
  });
});
