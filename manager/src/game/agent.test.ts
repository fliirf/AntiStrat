import { describe, expect, it } from "vitest";
import { marketValue, wageDemand } from "./player";
import { agentOf, agentRespond, MIN_WAGE } from "./transfers";
import { newGame } from "./world";

describe("agent negotiation", () => {
  it("lowballs cost more patience, a fair offer is accepted, agents walk out", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 0, seed: 4 });
    const us = g.teams[g.userTeamId];
    const p = Object.values(g.players).find((x) => x.tier === "free" && x.residency === "emea" && !x.career)!;
    const demand = Math.max(MIN_WAGE, wageDemand(p, g.date, us.reputation));   // a partner team pays at least the league minimum
    const base = { years: 2, signingBonus: 0, buyout: marketValue(p, g.date) * 2, starter: true, streaming: false };
    const low = agentRespond(g, p, us, { ...base, wage: Math.round(demand * 0.5) }, 5);
    expect(low.accept).toBe(false);
    expect(low.patienceCost).toBe(2);
    expect(low.counter?.wage).toBeGreaterThan(demand * 0.9);
    const walked = agentRespond(g, p, us, { ...base, wage: Math.round(demand * 0.5) }, 2);
    expect(walked.walked).toBe(true);
    const fair = agentRespond(g, p, us, { ...base, wage: Math.round(demand * 1.3), signingBonus: demand * 0.2, winBonus: 3000 }, 3);
    expect(fair.accept).toBe(true);
    expect(["keras", "wajar", "lunak"]).toContain(agentOf(p).style);
  });
});
