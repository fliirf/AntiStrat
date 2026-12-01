import { describe, expect, it } from "vitest";
import { contentMonthly, contentWeekly, followers, setHouse, setHours, streamIncome } from "./content";
import { newGame } from "./world";

describe("streaming and content", () => {
  it("the club earns its share only from players with a streaming clause; streaming tires players", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 0, seed: 61 });
    const t = g.teams[g.userTeamId];
    const [a, b] = t.playerIds.map((id) => g.players[id]).sort((x, y) => followers(y) - followers(x));
    a.contract!.streaming = true; b.contract!.streaming = false;
    setHours(g, a.id, 20); setHours(g, b.id, 20);
    expect(streamIncome(g, a)).toBeGreaterThan(0);
    const fat = a.fatigue;
    contentWeekly(g);
    expect(a.fatigue).toBeGreaterThan(fat);
    const bal = t.balance;
    const f0 = followers(a);
    contentMonthly(g);
    expect(t.balance).toBeGreaterThan(bal);
    expect(g.ledger.some((l) => l.cat === "Streaming & konten")).toBe(true);
    expect(followers(a)).toBeGreaterThanOrEqual(f0);
    // a creator house grows the fan base
    setHouse(g, "besar");
    const fans = t.fans;
    contentMonthly(g);
    expect(t.fans).toBeGreaterThan(fans);
  });
});
