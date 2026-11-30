import { describe, expect, it } from "vitest";
import { Rng } from "./rng";
import { focusBlock, setFocus, skillWeekly, skillsMonthly, traitFx } from "./skills";
import { addTrait, hasTrait, traitDef, trainOptions } from "./traits";
import { newGame } from "./world";

describe("agent, map and trait training", () => {
  const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7 });
  const players = Object.values(g.players);

  it("loads real traits and resolves the agent and map templates", () => {
    const f = players.find((p) => p.handle === "f0rsakeN")!;
    expect(f.traits?.map((t) => t.id)).toContain("main_omen");
    expect(traitDef("main_kayo")?.name).toBe("KAY/O main");
    expect(traitDef("spesialis_lotus")?.name).toBe("Spesialis Lotus");
    expect(f.maps.fracture).toBeGreaterThan(0);
    // generated prospects get a few traits from their attributes too
    const gen = players.filter((p) => !p.career);
    expect(gen.filter((p) => p.traits?.length).length / gen.length).toBeGreaterThan(0.15);
  });

  it("an agent focus lifts proficiency over a few months and unused agents fade", () => {
    const p = players.find((x) => x.teamId === g.userTeamId)!;
    const target = "Clove";
    p.agents[target] = 8;
    setFocus(g, p, "agent", target);
    const rng = new Rng(1);
    for (let w = 0; w < 16; w++) skillWeekly(g, rng, p, 1, false);
    expect(p.agents[target]).toBeGreaterThan(11.5);
    expect(p.agents[target]).toBeLessThan(17);
    p.skillFocus = undefined;
    p.agents.Harbor = 12;
    for (const a of Object.keys(p.agents)) if (a !== "Harbor") p.agents[a] = Math.max(p.agents[a], 13);
    g.date = `${g.season}-06-01`;
    for (let m = 0; m < 6; m++) skillsMonthly(g);
    expect(p.agents.Harbor).toBeLessThan(12);
    expect(p.agents.Harbor).toBeGreaterThanOrEqual(6);
  });

  it("a trait takes weeks, respects conflicts and the five-trait cap, and negative ones can be unlearned", () => {
    const p = players.find((x) => x.teamId === g.userTeamId && !x.traits?.some((t) => t.id === "lurker"))!;
    p.traits = undefined;
    p.hidden.profesionalisme = 18; p.attrs.agresi = 16;
    setFocus(g, p, "trait", "pembuka_agresif");
    const rng = new Rng(3);
    let weeks = 0;
    while (p.skillFocus && weeks < 60) { skillWeekly(g, rng, p, 1.1, false); weeks++; }
    expect(hasTrait(p, "pembuka_agresif")).toBe(true);
    expect(weeks).toBeGreaterThan(5);
    expect(focusBlock(p, "trait", "lurker")).toMatch(/Bentrok/);
    expect(trainOptions(p).some((o) => o.def.id === "lurker")).toBe(false);
    expect(focusBlock(p, "trait", "raja_duel")).toMatch(/statistik/);
    addTrait(p, "mudah_tilt");
    setFocus(g, p, "trait", "mudah_tilt");
    expect(p.skillFocus?.unlearn).toBe(true);
    weeks = 0;
    while (p.skillFocus && weeks < 80) { skillWeekly(g, rng, p, 1.1, false); weeks++; }
    expect(hasTrait(p, "mudah_tilt")).toBe(false);
    for (const id of ["flick", "operator", "sheriff", "konsisten"]) addTrait(p, id);
    expect(p.traits).toHaveLength(5);
    expect(focusBlock(p, "trait", "lineup")).toMatch(/Maksimal/);
  });

  it("traits change the engine inputs", () => {
    const p = structuredClone(players[0]);
    p.traits = [{ id: "main_jett", name: "Jett main" }, { id: "flex_agent", name: "" }, { id: "sheriff", name: "" }, { id: "spesialis_lotus", name: "" }];
    expect(traitFx(p, "lotus", "Jett").total).toBeCloseTo(0.7);
    expect(traitFx(p, "bind", "Sova").total).toBe(0);
    expect(traitFx(p, "bind", "Sova").agentMul).toBe(0.5);
    expect(traitFx(p, "bind", "Sova").low).toBeGreaterThan(0);
  });
});

describe("map pool rotation", () => {
  it("swaps one map, builds comps for the new one and keeps the pool at seven", async () => {
    const { rotateMapPool } = await import("./maps");
    const { MAP_POOL } = await import("./data/agents");
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 9 });
    const before = [...MAP_POOL];
    const r = rotateMapPool(g, new Rng(2))!;
    expect(MAP_POOL).toHaveLength(7);
    expect(before).toContain(r.out);
    expect(MAP_POOL).toContain(r.in);
    const t = g.teams[g.userTeamId];
    expect(Object.keys(t.tactics.comps[r.in])).toHaveLength(5);
    expect(t.tactics.comps[r.out]).toBeUndefined();
    expect(t.tactics.mapPriority).toContain(r.in);
    expect(t.tactics.familiarity[r.in]).toBeLessThan(40);
    // a new game starts from the default pool again
    newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 10 });
    expect(MAP_POOL).toEqual(before);
  });
});
