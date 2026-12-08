import { describe, expect, it } from "vitest";
import { advanceDay, answerMsg, welcome } from "./advance";
import { Rng } from "./rng";
import { newGame } from "./world";

describe("manager career", () => {
  it("a sacked manager keeps playing and can take a new job", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "emea", teamIndex: 5, seed: 12 });
    welcome(g);
    const rng = new Rng(1);
    const old = g.userTeamId;
    g.owner.trust = 5;
    g.manager.reputation = 50; // enough for some club to want him whatever the draw
    for (const t of g.owner.targets) t.status = "gagal";
    g.date = `${g.season}-10-30`;
    advanceDay(g, rng);
    expect(g.unemployed?.from).toBe(old);
    expect(g.gameOver).toBeUndefined();
    const offer = g.inbox.find((m) => m.action?.type === "jobOffer" && !m.resolved)!;
    expect(offer).toBeTruthy();
    answerMsg(g, rng, offer.id, 0);
    expect(g.unemployed).toBeUndefined();
    expect(g.userTeamId).not.toBe(old);
    expect(g.owner.trust).toBe(55);
  });
});
