import { describe, expect, it } from "vitest";
import { ECO, newKits, packKit, payRound, teamBuy, unpackKit, type BuyContext } from "./roundeco";

const ctx = (o: Partial<BuyContext> = {}): BuyContext => ({ pistol: false, ot: false, must: false, bonus: false, streak: 0, forceAfter: 2, forceNow: false, ...o });
const bank = (ks: { credits: number }[]) => ks.reduce((s, k) => s + k.credits, 0);

describe("round economy", () => {
  it("pays the real costs and lets the rich drop for the poor", () => {
    const ks = newKits(); ks.forEach((k, i) => { k.credits = i === 0 ? 9000 : 3000; });
    expect(teamBuy(ks, ctx())).toBe("full");
    expect(ks.every((k) => k.tier === 3 && k.armor === 2 && k.credits >= 0)).toBe(true);
    expect(bank(ks)).toBe(21000 - 5 * 3900);
  });

  it("survivors keep their guns, the dead lose them, and saving after a lost attack pays little", () => {
    const ks = newKits(5000);
    teamBuy(ks, ctx());
    const left = ks[0].credits;
    payRound(ks, false, 1, [0], true, false);
    expect(ks[0]).toEqual({ credits: left + ECO.SURVIVE_LOSS, tier: 3, armor: 2 });
    expect(ks[1]).toEqual({ credits: left + ECO.LOSS[0], tier: 1, armor: 0 });
  });

  it("saves after a lost pistol unless told to force, and spends everything when money has no future", () => {
    const lost = () => { const ks = newKits(400); payRound(ks, false, 1, [], true, false); return ks; };
    expect(teamBuy(lost(), ctx({ streak: 1 }))).toBe("eco");
    expect(teamBuy(lost(), ctx({ streak: 1, forceNow: true }))).toBe("force");
    expect(teamBuy(lost(), ctx({ streak: 1, must: true }))).toBe("force");
  });

  it("packs a kit into one number and back", () => {
    for (const k of [{ credits: 0, tier: 1, armor: 0 }, { credits: 4700, tier: 3, armor: 2 }, { credits: 9000, tier: 2, armor: 1 }]) expect(unpackKit(packKit(k))).toEqual(k);
  });
});
