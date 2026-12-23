// What the round cards are worth. Prints the attack round win rate of every approach against every
// setup, and how many maps a manager who reads the opponent wins against one who leaves it to the IGL
// or keeps calling the same thing, for equal rosters and across CA gaps.
//   npx vite-node scripts/calibrate/cards.ts [maps per cell]     --maps policies only, --even equal rosters only,
//   K_LOCAL=0.3 in front tries other constants
import { APPROACHES, readSites, SETUPS, sitesOf, type Approach, type AtkCall, type DefCall, type Setup } from "../../src/game/gameplan";
import { computeCA } from "../../src/game/player";
import { Rng } from "../../src/game/rng";
import { K, lineupFor, MapSim, simTeam } from "../../src/game/sim";
import { newGame } from "../../src/game/world";

const ONLY = process.argv.includes("--maps");
const N = Number(process.argv.find((x) => /^\d+$/.test(x)) ?? 300);
for (const k of Object.keys(K) as (keyof typeof K)[]) if (process.env[`K_${k}`]) K[k] = Number(process.env[`K_${k}`]);
const g = newGame({ managerName: "K", nationality: "ID", region: "pacific", teamIndex: 0, seed: 77, world: "asli" });
const vct = Object.values(g.teams).filter((t) => !t.tier && t.playerIds.length >= 5);
const ca = new Map(vct.map((t) => [t.id, lineupFor(g, t).reduce((s, id) => s + computeCA(g.players[id]), 0) / 5]));
const mk = (t: (typeof vct)[number], map: string) => simTeam(g, t, lineupFor(g, t), map);
const pct = (x: number) => (100 * x).toFixed(1).padStart(6);

for (const map of ONLY ? [] : ["ascent", "lotus"]) {
  console.log(`\n${map}: attack win %, site A called every round`);
  const setups: [string, DefCall][] = (Object.keys(SETUPS) as Setup[]).filter((s) => s !== "stack").map((s) => [s, { setup: s }]);
  setups.push(["stack kena", { setup: "stack", stackSite: "A" }], ["stack salah", { setup: "stack", stackSite: "B" }]);
  console.log("".padEnd(9), setups.map(([s]) => s.padStart(11)).join(""));
  for (const a of Object.keys(APPROACHES) as Approach[]) {
    const row = setups.map(([, d]) => {
      const rng = new Rng(4); let w = 0, n = 0;
      for (let i = 0; i < N; i++) {
        const s = new MapSim(rng, mk(rng.pick(vct), map), mk(rng.pick(vct), map), map);
        for (const c of s.calls) { c.atk = { approach: a, site: "A" }; c.def = d; }
        while (s.step(rng)) { /* play */ }
        for (const r of s.rounds) { n++; w += +(r.winner === r.attacker); }
      }
      return pct(w / n).padStart(11);
    });
    console.log(a.padEnd(9), row.join(""));
  }
}

// rough attack win % per card pair, as a player learns them from the counter lines on the cards
const T: Record<Approach, Record<Setup | "kena" | "salah", number>> = {
  rush: { standar: 55, agresif: 40, retake: 50, stack: 0, kena: 41, salah: 69 }, default: { standar: 47, agresif: 57, retake: 41, stack: 0, kena: 44, salah: 64 },
  split: { standar: 53, agresif: 46, retake: 46, stack: 0, kena: 38, salah: 62 }, fake: { standar: 50, agresif: 50, retake: 39, stack: 0, kena: 45, salah: 70 },
  lurk: { standar: 51, agresif: 45, retake: 41, stack: 0, kena: 42, salah: 68 },
};
const softmax = <X,>(rng: Rng, xs: [X, number][]) => { const m = Math.max(...xs.map((x) => x[1])); return rng.weighted(xs.map(([x, v]) => [x, Math.exp((v - m) / 1.2)] as [X, number])); };
/** What this side does next, from its last rounds: a repeat after a success counts double. */
function habits<X extends string>(seen: X[], all: X[], again: X | null) {
  const w = new Map(all.map((x) => [x, 0.5]));
  seen.slice(-6).forEach((x) => w.set(x, w.get(x)! + 1));
  if (again) w.set(again, w.get(again)! + 2);
  const t = [...w.values()].reduce((a, b) => a + b, 0);
  return new Map([...w].map(([k, v]) => [k, v / t]));
}
function bestDefense(rng: Rng, s: MapSim): DefCall {
  const ss = sitesOf(s.mapId), q = readSites(s.teams[1].plan!.atk.sites, s.seen[1], s.mapId, 0.6), last = s.seen[1].at(-1);
  const h = habits(s.seen[1].map((r) => r.approach), Object.keys(APPROACHES) as Approach[], last?.won ? last.approach : null);
  const ev = (f: (a: Approach) => number) => -[...h].reduce((x, [a, p]) => x + p * f(a), 0);
  return softmax(rng, [...(["standar", "agresif", "retake"] as Setup[]).map((d) => [{ setup: d }, ev((a) => T[a][d])] as [DefCall, number]),
    ...ss.map((x) => [{ setup: "stack", stackSite: x }, ev((a) => q[x] * T[a].kena + (1 - q[x]) * T[a].salah)] as [DefCall, number])]);
}
function bestAttack(rng: Rng, s: MapSim): AtkCall {
  const ss = sitesOf(s.mapId), last = s.seen[0].at(-1);
  const h = habits(s.seen[0].map((r) => r.setup), Object.keys(SETUPS) as Setup[], last && !last.won ? last.setup : null);
  const q = readSites({}, s.seen[0], s.mapId, 0);          // they stack where we have been going
  return softmax(rng, ss.flatMap((x) => (Object.keys(APPROACHES) as Approach[]).map((a) => [{ approach: a, site: x },
    [...h].reduce((v, [d, p]) => v + p * (d === "stack" ? q[x] * T[a].kena + (1 - q[x]) * T[a].salah : T[a][d]), 0)] as [AtkCall, number])));
}

type Policy = "igl" | "baca" | "monoton" | "acak";
/** Side 0 follows a policy a human could follow from the screen; side 1 is the IGL. */
function play(rng: Rng, s: MapSim, p: Policy) {
  while (!s.done) {
    const ss = sitesOf(s.mapId);
    if (p === "monoton") s.calls[0] = { atk: { approach: "split", site: "A" }, def: { setup: "standar" } };
    if (p === "acak") { const d = rng.pick(["standar", "stack", "agresif", "retake"] as Setup[]);
      s.calls[0] = { atk: { approach: rng.pick(Object.keys(APPROACHES) as Approach[]), site: rng.pick(ss) }, def: { setup: d, stackSite: rng.pick(ss) } }; }
    if (p === "baca") s.calls[0] = { atk: bestAttack(rng, s), def: bestDefense(rng, s) };
    s.step(rng);
  }
  return s.score[0] > s.score[1];
}
console.log("\nmap win % for the managed team, by its average CA minus the opponent's");
const gaps: [number, number][] = process.argv.includes("--even") ? [[-3, 3]] : [[-30, -15], [-15, -6], [-3, 3], [6, 15], [15, 30]];
console.log("".padEnd(9), gaps.map((x) => x.join("..").padStart(10)).join(""));
const maps = ["ascent", "lotus", "haven", "split"];
for (const p of (ONLY ? ["igl", "baca"] : ["igl", "baca", "acak", "monoton"]) as Policy[]) {
  const row = gaps.map(([lo, hi]) => {
    const rng = new Rng(8); let w = 0, n = 0;
    while (n < N * 4) {
      const a = rng.pick(vct), b = rng.pick(vct), d = ca.get(a.id)! - ca.get(b.id)!;
      if (a === b || d < lo || d > hi) continue;
      const map = maps[n % maps.length]; n++;
      w += +play(rng, new MapSim(rng, mk(a, map), mk(b, map), map), p);
    }
    return pct(w / n).padStart(10);
  });
  console.log(p.padEnd(9), row.join(""));
}
