// Stage 3: check the fit. npx vite-node scripts/calibrate/verify.ts [maps per player]
// Every database player with stats plays the neutral lobby with the attributes a new save gives them
// (calibration.json applied). Prints, per stat, the real and simulated mean and spread and their
// correlation, plus the noise ceiling: the best correlation possible with this many maps.
import { corr, mean, sd } from "./fit";
import { playLobby, rates } from "./lobby";
import { probeOf, setup } from "./world";

const MAPS = Number(process.argv[2] ?? 150);
const S = setup();
const t0 = Date.now();
const rows = S.fitted.map((t, i) => {
  const r = rates(playLobby(probeOf(S.g.players[t.id]), S.refs, MAPS, 90000 + i));
  if (i % 300 === 299) console.log(`${i + 1}/${S.fitted.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  return { t, r };
});
const stats = ["kd", "kpr", "dpr", "open", "fkw", "apr", "kast", "acs", "adr", "cl"] as const;
const out: Record<string, Record<string, number>> = {};
for (const tier of [0, 1, 2]) {
  const g = rows.filter((x) => !tier || x.t.tier === tier);
  for (const k of stats) {
    const a = g.map((x) => x.t[k]), b = g.map((x) => x.r[k]);
    out[`${tier || "all"}:${k}`] = { real: +mean(a).toFixed(3), real_sd: +sd(a).toFixed(3), sim: +mean(b).toFixed(3), sim_sd: +sd(b).toFixed(3), corr: +corr(a, b).toFixed(3) };
  }
}
// noise ceiling for K/D: sampling sd of log K/D over ~MAPS*22 rounds vs the real spread
const lnNoise = mean(rows.map((x) => Math.sqrt(1 / Math.max(1, x.r.kpr * x.r.rounds) + 1 / Math.max(1, x.r.dpr * x.r.rounds))));
const lnReal = sd(rows.map((x) => Math.log(x.t.kd)));
console.table(Object.fromEntries(stats.map((k) => [k, out[`all:${k}`]])));
console.log("tier 1"); console.table(Object.fromEntries(stats.map((k) => [k, out[`1:${k}`]])));
console.log("tier 2"); console.table(Object.fromEntries(stats.map((k) => [k, out[`2:${k}`]])));
console.log(`K/D noise ceiling for corr: ${(lnReal / Math.sqrt(lnReal ** 2 + lnNoise ** 2)).toFixed(3)} (sampling sd of log K/D ${lnNoise.toFixed(3)})`);
// top 15 by simulated K/D next to their real K/D
const top = [...rows].filter((x) => x.t.tier === 1).sort((a, b) => b.r.kd - a.r.kd).slice(0, 15);
console.log("tier-1 top 15 by simulated K/D:", top.map((x) => `${x.t.handle} ${x.r.kd.toFixed(2)}/${x.t.kd.toFixed(2)}`).join(", "));
