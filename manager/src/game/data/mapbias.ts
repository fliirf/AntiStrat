// Attack bias per map (duel logits) for the TS engine, fitted so evenly matched teams win the share of
// attack rounds pros win there. Targets are those of the Python engine (engine/antistrat/quick/data/
// maps.json, with sources). Refit with: npx vite-node scripts/calibrate/rounds.ts --fit
export const ATTACK_TARGET: Record<string, number> = {
  abyss: 0.54, haven: 0.54, breeze: 0.53, lotus: 0.51, corrode: 0.5, ascent: 0.48, bind: 0.48, split: 0.47, pearl: 0.46, sunset: 0.45,
};
export const MAP_BIAS: Record<string, number> = { abyss: 0.123, haven: 0.071, breeze: 0.096, lotus: 0.01, corrode: 0.037, ascent: -0.001, bind: -0.002, split: -0.026, pearl: -0.048, sunset: -0.064 };
