// Per-player economy of the TS match engine, with VALORANT's own numbers (same rules as the Python
// engine's economy.py). Everyone carries credits, a weapon tier and shields. Survivors keep their kit
// into the next round, the dead lose it, and richer players drop guns for poorer ones (the team pays
// together). That is what makes a close round win different from a clean one, an eco upset hurt, and
// saving a rifle in a lost round worth something.
export const ECO = {
  START: 800, MAX: 9000, OT: 5000, WIN: 3000, LOSS: [1900, 2400, 2900], KILL: 200, PLANT: 300,
  SURVIVE_LOSS: 1000,     // attackers who live through a lost round without a plant, defenders who live through a detonation
  GUN: [0, 0, 1600, 2900], SHIELD: [0, 400, 1000],
} as const;

/** tier: 1 pistol, 2 SMG/shotgun/marshal, 3 rifle or Operator. armor: 0 none, 1 light, 2 heavy. */
export interface Kit { credits: number; tier: number; armor: number }
export type Buy = "pistol" | "eco" | "bonus" | "force" | "full";

export const newKits = (credits: number = ECO.START): Kit[] => Array.from({ length: 5 }, () => ({ credits, tier: 1, armor: 0 }));

const cost = (k: Kit, tier: number, armor: number) => (k.tier < tier ? ECO.GUN[tier] : 0) + (k.armor < armor ? ECO.SHIELD[armor] : 0);
const teamCost = (ks: Kit[], tier: number, armor: number) => ks.reduce((s, k) => s + cost(k, tier, armor), 0);

function equip(ks: Kit[], tier: number, armor: number) {
  let due = 0;
  for (const k of ks) {
    const c = cost(k, tier, armor), own = Math.min(k.credits, c);
    k.credits -= own; due += c - own;
    k.tier = Math.max(k.tier, tier); k.armor = Math.max(k.armor, armor);
  }
  // drops: the richest pay for what the others could not cover
  for (const k of [...ks].sort((a, b) => b.credits - a.credits)) { const x = Math.min(k.credits, due); k.credits -= x; due -= x; }
}

export interface BuyContext {
  pistol: boolean; ot: boolean;
  /** Last round of a half or facing map point: money has no use later. */
  must: boolean;
  /** The round after a won pistol. */
  bonus: boolean;
  /** Losses in a row, and after how many this team forces. */
  streak: number; forceAfter: number;
  /** Buy rule "force after a lost pistol" applies to this round. */
  forceNow: boolean;
  /** The manager's buy card for this round. "force" still buys rifles when they are affordable. */
  order?: "force" | "save";
}

/** Decide the team's buy, pay for it and return its name. */
export function teamBuy(ks: Kit[], c: BuyContext): Buy {
  if (c.pistol) { for (const k of ks) { k.tier = 1; k.armor = 1; k.credits -= ECO.SHIELD[1]; } return "pistol"; }
  if (c.order === "save" && !c.ot) return "eco";
  if (c.bonus) { equip(ks, 2, 2); return "bonus"; }
  const bank = ks.reduce((s, k) => s + k.credits, 0);
  if (bank >= teamCost(ks, 3, 2)) { equip(ks, 3, 2); return "full"; }
  if (bank >= teamCost(ks, 3, 1)) { equip(ks, 3, 1); return "full"; }
  const canForce = bank >= teamCost(ks, 2, 1);
  if (canForce && (c.must || c.ot || c.order === "force" || c.forceNow || (c.streak > 0 && c.streak >= c.forceAfter))) {
    equip(ks, 2, 2 * +(bank >= teamCost(ks, 2, 2)) || 1);
    return "force";
  }
  // save: light shields only when a full buy next round stays affordable even after another loss
  const nextLoss = ECO.LOSS[Math.min(c.streak, 2)];
  if (bank - teamCost(ks, 1, 1) + 5 * nextLoss >= 5 * (ECO.GUN[3] + ECO.SHIELD[2])) equip(ks, 1, 1);
  // a side that just won but cannot afford rifles buys up instead of throwing the round
  if (c.streak === 0 && canForce) { equip(ks, 2, 1); return "force"; }
  return "eco";
}

/** Round-end income; the dead lose their kit. `flat`: losing survivors get the small flat amount. */
export function payRound(ks: Kit[], won: boolean, streakAfter: number, survived: number[], flat: boolean, planted: boolean) {
  ks.forEach((k, i) => {
    const alive = survived.includes(i);
    k.credits += won ? ECO.WIN : alive && flat ? ECO.SURVIVE_LOSS : ECO.LOSS[Math.min(Math.max(streakAfter, 1), 3) - 1];
    if (planted) k.credits += ECO.PLANT;
    k.credits = Math.min(ECO.MAX, k.credits);
    if (!alive) { k.tier = 1; k.armor = 0; }
  });
}

/** One number per player for the round log (credits in hundreds, gun tier, shields). */
export const packKit = (k: Kit) => Math.round(k.credits / 100) * 9 + (k.tier - 1) * 3 + k.armor;
export const unpackKit = (n: number): Kit => ({ credits: Math.floor(n / 9) * 100, tier: Math.floor((n % 9) / 3) + 1, armor: n % 3 });
