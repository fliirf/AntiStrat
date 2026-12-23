// Round-level check of the TS engine on real VCT line-ups, and the per-map attack bias.
//   npx vite-node scripts/calibrate/rounds.ts [maps]        prints the numbers next to their targets
//   npx vite-node scripts/calibrate/rounds.ts [maps] --fit  also refits MAP_BIAS (copy into data/mapbias.ts)
// Every sample is one map between two random VCT clubs of the same region with their own plans, buy
// rules and agents, so tactics and talent gaps count like they do in a season.
import { ATTACK_TARGET, MAP_BIAS } from "../../src/game/data/mapbias";
import { Rng } from "../../src/game/rng";
import { K, lineupFor, simTeam, simulateMap } from "../../src/game/sim";
import { styleBias } from "../../src/game/style";
import { newGame } from "../../src/game/world";

const N = Number(process.argv.find((x) => /^\d+$/.test(x)) ?? 3000);
// try other constants without editing sim.ts: K_ARMOR=0.2 K_CLUTCH_BASE=0.5 npx vite-node ...
for (const k of Object.keys(K) as (keyof typeof K)[]) if (process.env[`K_${k}`]) K[k] = Number(process.env[`K_${k}`]);
const g = newGame({ managerName: "K", nationality: "ID", region: "pacific", teamIndex: 0, seed: 77, world: "asli" });
const vct = Object.values(g.teams).filter((t) => !t.tier && t.playerIds.length >= 5);

/** Goals: GDD calibration table (engine/antistrat/quick/harness.py uses the same). */
const GOAL: Record<string, string> = { attack: "49% ±2", round2: "90% ±3", ecoVsFull: "13% ±3", clutch: "15.5% ±1.5", postplant: "68% ±3", fbConv: "72% ±3" };

function measure(maps: string[], n: number, seed: number) {
  const rng = new Rng(seed);
  const c: Record<string, [number, number]> = {};
  const add = (k: string, hit: boolean | number, w = 1) => { const x = (c[k] ??= [0, 0]); x[0] += Number(hit); x[1] += w; };
  for (let i = 0; i < n; i++) {
    const a = rng.pick(vct), pool = vct.filter((t) => t.region === a.region && t.id !== a.id), b = rng.pick(pool), map = maps[i % maps.length];
    const m = simulateMap(rng, simTeam(g, a, lineupFor(g, a), map), simTeam(g, b, lineupFor(g, b), map), map, 0, styleBias(g, a, b, map));
    add("overtime", m.overtime); add("rounds/map", m.rounds.length); add("13-0..13-3", Math.min(...m.score) <= 3);
    add("kills/player/round", m.rounds.reduce((s, r) => s + (r.feed?.length ?? 0), 0) / 10, m.rounds.length);
    add("saves/map", m.rounds.filter((r) => r.saved !== undefined).length);
    add("ults/map", m.rounds.reduce((s, r) => s + (r.ults?.length ?? 0), 0));
    m.rounds.forEach((r, j) => {
      const w = r.winner;
      add("attack", w === r.attacker); add("plant", r.planted);
      if (r.planted) add("postplant", w === r.attacker);
      if (r.no === 2 || r.no === 14) add("round2", m.rounds[j - 1].winner === w);
      if (r.no === 3 || r.no === 15) add("round3 (same side as pistol)", m.rounds[j - 2].winner === w);
      if (r.firstBlood !== null) add("fbConv", r.firstBlood === w);
      for (const t of [0, 1] as const) {
        const me = r.buys[t], op = r.buys[1 - t];
        if (r.no <= 24) add(`share ${me}`, true); for (const k of ["eco", "force", "bonus", "full", "pistol"]) if (k !== me && r.no <= 24) add(`share ${k}`, false);
        if (me === "eco" && op === "full") add("ecoVsFull", w === t);
        if (me === "force" && op === "full") add("forceVsFull", w === t);
        if (me === "bonus" && op === "full") add("bonusVsFull", w === t);
      }
      for (const x of r.clutches) add("clutch", x.won);
    });
  }
  return Object.fromEntries(Object.entries(c).map(([k, [x, y]]) => [k, x / y]));
}

if (process.argv.includes("--fit")) {
  for (const [map, target] of Object.entries(ATTACK_TARGET)) {
    MAP_BIAS[map] = 0;
    const lg = (p: number) => Math.log(p / (1 - p));
    // one secant step from a measured slope
    let x0 = 0, y0 = lg(measure([map], N, 5).attack);
    let x1 = 0.1; MAP_BIAS[map] = x1; let y1 = lg(measure([map], N, 5).attack);
    {
      const x2 = x1 + (lg(target) - y1) * (x1 - x0) / (y1 - y0);
      x0 = x1; y0 = y1; x1 = x2; MAP_BIAS[map] = x1; y1 = lg(measure([map], N, 5).attack);
    }
    MAP_BIAS[map] = Math.round(x1 * 1000) / 1000;
    console.log(`${map.padEnd(8)} target ${target} got ${(1 / (1 + Math.exp(-y1))).toFixed(3)} bias ${MAP_BIAS[map]}`);
  }
  console.log(JSON.stringify(MAP_BIAS));
}
const s = measure(Object.keys(ATTACK_TARGET), N, 9);
for (const [k, v] of Object.entries(s).sort()) console.log(k.padEnd(30), /\/(map|round)/.test(k) ? v.toFixed(2) : (100 * v).toFixed(1) + "%", GOAL[k] ? `  target ${GOAL[k]}` : "");
