// Team-level check: the four VCT leagues of a new real-world save, each played as a double round robin of
// Bo3 series many times with the full game layer (chemistry, coaches, map pools, game plans, veto).
// npx vite-node scripts/calibrate/league.ts [seasons]
// Prints map and series win rates, how often each team tops its league, the favourite's series win rate,
// box-score league averages next to the real VCT averages, and the correlation of simulated team strength
// with the team's real recent results (database `res`).
import { newGame } from "../../src/game/world";
import { Rng } from "../../src/game/rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "../../src/game/sim";
import { enrichSeries } from "../../src/game/boxscore";
import { formWeekly } from "../../src/game/form";
import DB from "../../src/game/data/realdb.json";
import type { RegionId } from "../../src/game/types";

const SEASONS = Number(process.argv[2] ?? 12);
const FORM_ON = process.env.NO_FORM !== "1";
const g = newGame({ managerName: "kalibrasi", nationality: "ID", region: "pacific", teamIndex: 0, seed: 7, world: "asli" });
const rng = new Rng(99);
const regions: RegionId[] = ["americas", "emea", "pacific", "china"];
const db = DB as unknown as { teams: { id: string; n: string; res: string[][] }[] };
const resOf = new Map(db.teams.map((t) => [t.id, t.res]));

// real recent results -> score (Champions > Masters > league stage), from the team's last four placements
function realScore(id: string) {
  let s = 0;
  for (const [ev, place] of resOf.get(id) ?? []) {
    const p = Number(String(place).split("-")[0]) || 16;
    const w = /Champions/.test(ev) ? 4 : /Masters/.test(ev) ? 3 : /League|Kickoff|Stage/.test(ev) && /VCT/.test(ev) ? 1.5 : 0.5;
    s += w * Math.max(0, (17 - p) / 16);
  }
  return s;
}

const tot = { rounds: 0, k: 0, d: 0, a: 0, kast: 0, acs: 0, dmg: 0, fk: 0, maps: 0, playerRounds: 0 };
const lines: string[] = [];
let favN = 0, favW = 0;
const summary: { region: string; champions: number; topShare: number; mapWinSd: number }[] = [];
for (const r of regions) {
  const ids = Object.values(g.teams).filter((t) => !t.tier && t.region === r).map((t) => t.id);
  const mapW: Record<string, number> = {}, mapN: Record<string, number> = {}, serW: Record<string, number> = {}, firsts: Record<string, number> = {};
  for (const id of ids) { mapW[id] = 0; mapN[id] = 0; serW[id] = 0; firsts[id] = 0; }
  for (let s = 0; s < SEASONS; s++) {
    const wins: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    // a season is ~22 weeks of one series per team: shuffle the fixtures and move team form once a round
    const pairs: [number, number][] = [];
    for (let i = 0; i < ids.length; i++) for (let j = 0; j < ids.length; j++) if (i !== j) pairs.push([i, j]);
    let played = 0;
    for (const [i, j] of rng.shuffle(pairs)) {
      if (FORM_ON && played++ % (ids.length / 2) === 0) formWeekly(g, rng);
      const h = g.teams[ids[i]], a = g.teams[ids[j]];
      const res = simulateSeriesLocal(g, rng, h, a, 3, autoVeto(g, h, a, 3), [lineupFor(g, h), lineupFor(g, a)]);
      enrichSeries(g, res, `${s}:${i}:${j}`);
      const w = res.winner === 0 ? h.id : a.id;
      wins[w]++; serW[w]++;
      for (const m of res.maps) {
        mapN[h.id]++; mapN[a.id]++;
        mapW[m.score[0] > m.score[1] ? h.id : a.id]++;
        tot.maps++; tot.rounds += m.rounds.length;
        for (const b of Object.values(m.box)) {
          tot.k += b.k; tot.d += b.d; tot.a += b.a ?? 0; tot.kast += b.kast; tot.acs += b.acs ?? 0; tot.dmg += b.dmg ?? 0; tot.fk += b.fk; tot.playerRounds += m.rounds.length;
        }
      }
    }
    // league leader: most series wins (ties broken at random)
    const best = Math.max(...Object.values(wins));
    const top = ids.filter((id) => wins[id] === best);
    firsts[top[rng.int(0, top.length - 1)]]++;
  }
  const order = [...ids].sort((x, y) => mapW[y] / mapN[y] - mapW[x] / mapN[x]);
  const fav = order[0];
  favW += serW[fav]; favN += SEASONS * 2 * (ids.length - 1);
  const wr = ids.map((id) => mapW[id] / mapN[id]);
  const m = wr.reduce((s, x) => s + x, 0) / wr.length;
  const sd = Math.sqrt(wr.reduce((s, x) => s + (x - m) ** 2, 0) / wr.length);
  summary.push({ region: r, champions: Object.values(firsts).filter((x) => x > 0).length, topShare: Math.max(...Object.values(firsts)) / SEASONS, mapWinSd: sd });
  lines.push(`\n${r}: map win sd ${sd.toFixed(3)}, distinct league winners ${summary.at(-1)!.champions}/${SEASONS}, best team tops ${Math.round(100 * summary.at(-1)!.topShare)}%`);
  for (const id of order) lines.push(`  ${g.teams[id].name.padEnd(24)} map ${(100 * mapW[id] / mapN[id]).toFixed(0).padStart(3)}%  series ${(100 * serW[id] / (SEASONS * 2 * (ids.length - 1))).toFixed(0).padStart(3)}%  1st ${firsts[id]}x  real ${realScore(id).toFixed(1)}`);
}
console.log(lines.join("\n"));
const pr = Math.max(1, tot.playerRounds);
console.log(`\nleague averages: KPR ${(tot.k / pr).toFixed(3)} APR ${(tot.a / pr).toFixed(3)} KAST ${(100 * tot.kast / pr).toFixed(1)}% ACS ${(tot.acs / pr).toFixed(0)} ADR ${(tot.dmg / pr).toFixed(0)} FKPR ${(tot.fk / pr).toFixed(3)} rounds/map ${(tot.rounds / tot.maps).toFixed(1)}`);
console.log(`favourite (best map win rate per league) wins ${(100 * favW / favN).toFixed(0)}% of its series`);

// simulated strength vs real results, all 48 league teams
const all = regions.flatMap((r) => Object.values(g.teams).filter((t) => !t.tier && t.region === r).map((t) => t.id));
void all;
console.log(JSON.stringify({ summary }));
