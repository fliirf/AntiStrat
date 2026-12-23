import { describe, expect, it } from "vitest";
import type { MapPlan } from "./gameplan";
import { Rng } from "./rng";
import { MapSim, simulateMap, type EngineAttrs, type SimTeam } from "./sim";

/** A mixed deck, like the AI clubs use. */
const PLAN: MapPlan = { atk: { approach: "split", sites: { A: 60, B: 40, C: 40 }, call: "tengah", mix: { split: 2, default: 1, rush: 1, fake: 1 } },
  def: { setup: "standar", rotate: "sabar", adapt: true, mix: { standar: 2, stackA: 1, stackB: 1, stackC: 1, agresif: 1, retake: 1 } } };

function team(id: string, rng: Rng, shift = 0): SimTeam {
  const attrs: EngineAttrs[] = [];
  for (let i = 0; i < 5; i++) {
    const g = () => Math.min(20, Math.max(1, rng.gauss(13, 2) + shift));
    attrs.push({ aim: g(), reaksi: g(), headshot: g(), spray: g(), movement: g(), positioning: g(), trading: g(), teamwork: g(), clutch: g(), composure: g(), konsistensi: 12, agresi: g() });
  }
  return { id, name: id, ids: [0, 1, 2, 3, 4].map((i) => `${id}${i}`), names: [], attrs, plan: structuredClone(PLAN) };
}

export function calibrate(n = 1500, shift = 0) {
  const rng = new Rng(11);
  const c = { rounds: 0, atk: 0, planted: 0, ppN: 0, ppAtk: 0, r2n: 0, r2: 0, ecoN: 0, eco: 0, bWin: 0, clN: 0, cl: 0, ot: 0, fbN: 0, fb: 0 };
  for (let i = 0; i < n; i++) {
    const m = simulateMap(rng, team("a", rng), team("b", rng, shift), "bind");
    if (m.score[1] > m.score[0]) c.bWin++;
    if (m.overtime) c.ot++;
    m.rounds.forEach((r, idx) => {
      c.rounds++;
      if (r.winner === r.attacker) c.atk++;
      if (r.planted) { c.planted++; c.ppN++; if (r.winner === r.attacker) c.ppAtk++; }
      if (r.no === 2 || r.no === 14) { const prev = m.rounds[idx - 1]; c.r2n++; if (prev && prev.winner === r.winner) c.r2++; }
      for (const t of [0, 1] as const) if (r.buys[t] === "eco" && r.buys[1 - t] === "full") { c.ecoN++; if (r.winner === t) c.eco++; }
      for (const cl of r.clutches) { c.clN++; if (cl.won) c.cl++; }
      if (r.firstBlood !== null) { c.fbN++; if (r.firstBlood === r.winner) c.fb++; }
    });
  }
  return {
    attack: c.atk / c.rounds, plant: c.planted / c.rounds, postplantAtk: c.ppAtk / c.ppN, round2: c.r2 / c.r2n,
    ecoVsFull: c.eco / c.ecoN, bMapWin: c.bWin / n, clutch: c.cl / c.clN, overtime: c.ot / n, fbConv: c.fb / c.fbN,
  };
}

describe("TS quick engine calibration", () => {
  it("lands near the GDD targets for evenly matched teams", () => {
    const s = calibrate();
    console.log("even", s);
    expect(s.attack).toBeGreaterThan(0.45);
    expect(s.attack).toBeLessThan(0.54);
    expect(s.round2).toBeGreaterThan(0.8);
    expect(s.ecoVsFull).toBeLessThan(0.25);
    expect(s.clutch).toBeLessThan(0.3);
  });
  it("a +1 attribute team wins clearly more maps but not all", () => {
    const s = calibrate(1000, 1);
    console.log("shift+1", s.bMapWin);
    expect(s.bMapWin).toBeGreaterThan(0.56);
    expect(s.bMapWin).toBeLessThan(0.75);
  });
  it("manager mode: timeouts are limited, clear tilt and the map still completes", () => {
    const rng = new Rng(9);
    let tilted = 0;
    for (let i = 0; i < 40; i++) {
      const sim = new MapSim(rng, team("a", rng), team("b", rng), "haven", 0, [0, 0], [false, true]);
      while (sim.step(rng)) {
        if (sim.lossRun[0] >= 3) { tilted++; expect(sim.tilt(0)).toBeLessThan(0); if (sim.timeout(0)) expect(sim.tilt(0)).toBe(0); }
      }
      expect(sim.timeouts[0]).toBeGreaterThanOrEqual(0);
      expect(sim.timeout(0)).toBe(false);
      expect(Math.max(...sim.score)).toBeGreaterThanOrEqual(13);
    }
    expect(tilted).toBeGreaterThan(10);
  });
});
