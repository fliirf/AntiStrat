// Stage 1: engine-wide constants. npx vite-node scripts/calibrate/engine.ts
//
// SKILL: how many logits one point of duel skill is worth. The attribute scale (tier-1 players spread
//   over ~10-19) is kept, so SKILL is set so that this spread produces the real K/D spread of VCT players
//   (attribute sd of tier-1 duel skill <-> sd of their log K/D on the VCT-league scale).
// CLUTCH_BASE: logit penalty of a lone player, so an average player wins as many 1vX as real pros.
// ASSIST_P: chance a kill carries an assist, so an average player matches the real assists per round.
import { K } from "../../src/game/sim";
import { BOX } from "../../src/game/boxscore";
import { DUEL_KEYS, duelOf, playLobby, rates } from "./lobby";
import { mean, sd } from "./fit";
import { setup } from "./world";

const S = setup(true);
const t1 = S.fitted.filter((t) => t.tier === 1);
const wantSlope = sd(t1.map((t) => Math.log(t.kd))) / sd(t1.map((t) => duelOf(S.g.players[t.id].attrs)));
const tgt = { cl: mean(t1.map((t) => t.cl)), apr: mean(t1.map((t) => t.apr)), kast: mean(t1.map((t) => t.kast)), acs: mean(t1.map((t) => t.acs)), open: mean(t1.map((t) => t.open)) };
console.log("tier-1 targets", tgt, "wanted slope (ln K/D per duel point)", wantSlope.toFixed(4));

const MAPS = 3000;
function slope(): number {
  const at = (dD: number) => {
    const a = { ...S.avg }; for (const k of DUEL_KEYS) a[k] += dD;
    return Math.log(rates(playLobby({ id: "x", cls: "initiator", attrs: a, konsistensi: S.kons }, S.refs, MAPS, 17)).kd);
  };
  return (at(3) - at(-3)) / 6;
}
const base = K.SKILL;
for (let i = 0; i < 3; i++) {
  const b = slope();
  console.log(`SKILL ${K.SKILL.toFixed(4)} -> slope ${b.toFixed(4)}`);
  K.SKILL = K.SKILL * wantSlope / b;
}
console.log(`SKILL fitted ${K.SKILL.toFixed(4)} (x${(K.SKILL / base).toFixed(3)})`);
// clutch base and assist chance at the reference lobby
for (let i = 0; i < 3; i++) {
  const r = rates(playLobby({ id: "x", cls: "initiator", attrs: { ...S.avg }, konsistensi: S.kons }, S.refs, MAPS, 23));
  console.log(`CLUTCH_BASE ${K.CLUTCH_BASE.toFixed(3)} cl ${r.cl.toFixed(3)} | ASSIST_P ${BOX.ASSIST_P.toFixed(3)} apr ${r.apr.toFixed(3)} | kast ${r.kast.toFixed(1)} acs ${r.acs.toFixed(0)} open ${r.open.toFixed(3)} kd ${r.kd.toFixed(3)}`);
  const lg = (p: number) => Math.log(p / (1 - p));
  K.CLUTCH_BASE += lg(r.cl) - lg(tgt.cl);
  BOX.ASSIST_P *= tgt.apr / r.apr;
}
console.log(JSON.stringify({ SKILL: +K.SKILL.toFixed(4), CLUTCH_BASE: +K.CLUTCH_BASE.toFixed(3), ASSIST_P: +BOX.ASSIST_P.toFixed(3) }));
