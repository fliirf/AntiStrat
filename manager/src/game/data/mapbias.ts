// Attack bias per map (duel logits) for the TS engine, fitted so evenly matched teams win the share of
// attack rounds pros win there. Targets are those of the Python engine (engine/antistrat/quick/data/
// maps.json, with sources). Refit with: npx vite-node scripts/calibrate/rounds.ts --fit
export const ATTACK_TARGET: Record<string, number> = {
  abyss: 0.54, haven: 0.54, breeze: 0.53, lotus: 0.51, corrode: 0.5, ascent: 0.48, bind: 0.48, split: 0.47, pearl: 0.46, sunset: 0.45,
};
export const MAP_BIAS: Record<string, number> = { abyss: 0.14, haven: -0.022, breeze: 0.123, lotus: -0.092, corrode: 0.055, ascent: 0.012, bind: 0.021, split: -0.008, pearl: -0.045, sunset: -0.041 };
