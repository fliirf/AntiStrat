import { describe, expect, it } from "vitest";
import { loanBlock, loansDaily, loanIn, loanOut, loanTargets, preContractOpen, staffRespond } from "./loans";
import { clubResponse, signPlayer, staffDemand } from "./transfers";
import { Rng } from "./rng";
import { computeCA } from "./player";
import { newGame } from "./world";

const fresh = () => {
  const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 2, seed: 11 });
  g.date = "2027-03-01"; // window open, mid-season
  return g;
};

describe("loans, pre-contracts, sell-on and staff talks", () => {
  it("loans a player out and brings him back at the end of the season", () => {
    const g = fresh();
    const user = g.teams[g.userTeamId];
    const sub = g.players[user.playerIds.find((id) => !user.starters.includes(id))!];
    const target = loanTargets(g, sub)[0]?.t ?? Object.values(g.teams).find((t) => t.region === g.region && t.id !== user.id)!;
    loanOut(g, sub, target);
    expect(sub.teamId).toBe(target.id);
    expect(sub.contract?.teamId).toBe(user.id);
    g.date = "2027-10-30";
    loansDaily(g, new Rng(1));
    expect(sub.teamId).toBe(user.id);
    expect(user.playerIds).toContain(sub.id);
    expect(sub.loan).toBeUndefined();
  });

  it("borrows a young bench player for a fee, but a club keeps its first sub and won't arm a rival", () => {
    const g = fresh();
    const user = g.teams[g.userTeamId];
    const other = Object.values(g.teams).find((t) => t.region === g.region && t.id !== g.userTeamId && !t.tier)!;
    const bench = () => other.playerIds.filter((id) => !other.starters.includes(id)).map((id) => g.players[id]);
    // a roster of six: the club needs every player
    expect(loanBlock(g, bench()[0], "in")).toContain("enam pemain");
    // give the club a seventh player (a 20-year-old who is not the first sub)
    const free = Object.values(g.players).find((p) => !p.teamId && !p.academyOf)!;
    signPlayer(g, new Rng(4), free, other, 0, { wage: 60000, years: 2, signingBonus: 0, buyout: 1e6, starter: false, streaming: false });
    const [first, second] = bench().sort((a, b) => computeCA(b) - computeCA(a));
    first.birth = "2000-01-01"; second.birth = "2006-05-01"; second.transferListed = false;
    expect(loanBlock(g, first, "in")).toBeTruthy();
    expect(loanBlock(g, second, "in")).toBeNull();
    const before = user.balance;
    loanIn(g, second);
    expect(second.teamId).toBe(g.userTeamId);
    expect(second.loan?.from).toBe(other.id);
    expect(user.balance).toBeLessThan(before);
    // only one loanee at a time
    const third = Object.values(g.teams).find((t) => t.id !== other.id && t.id !== user.id && t.playerIds.length > 6);
    if (third) expect(loanBlock(g, g.players[third.playerIds.find((id) => !third.starters.includes(id))!], "in")).toContain("satu pemain pinjaman");
  });

  it("a pre-contract moves the player for free when his contract ends", () => {
    const g = fresh();
    const other = Object.values(g.teams).find((t) => t.region === g.region && t.id !== g.userTeamId)!;
    const p = g.players[other.starters[0]];
    p.contract!.end = "2027-11-30";
    g.date = "2027-06-10";
    expect(preContractOpen(g, p)).toBe(true);
    p.preContract = { teamId: g.userTeamId, wage: 80000, years: 2, buyout: 500000, starter: true };
    g.date = "2027-11-30";
    loansDaily(g, new Rng(2));
    expect(p.teamId).toBe(g.userTeamId);
    expect(p.contract?.wage).toBe(80000);
  });

  it("a sell-on clause pays the old club on the next sale and lowers the price now", () => {
    const g = fresh();
    const rng = new Rng(3);
    const user = g.teams[g.userTeamId];
    const [a, b] = Object.values(g.teams).filter((t) => t.region === g.region && t.id !== user.id);
    // the club's best player: a cheap sub's price rounds to the same 5k step with or without the clause
    const p = a.playerIds.map((id) => g.players[id]).sort((x, y) => computeCA(y) - computeCA(x))[0];
    const r0 = clubResponse(g, p, 0, 0), r1 = clubResponse(g, p, 0, 25);
    if (!r0.ok && !r1.ok) expect(r1.counter ?? 0).toBeLessThan(r0.counter ?? 0);
    const offer = { wage: 60000, years: 2, signingBonus: 0, buyout: 1e6, starter: false, streaming: false };
    signPlayer(g, rng, p, user, 100000, offer, 20);
    expect(p.sellOn).toEqual({ teamId: a.id, pct: 20 });
    const aBefore = a.balance;
    signPlayer(g, rng, p, b, 300000, offer);
    expect(a.balance - aBefore).toBe(60000);
    expect(p.sellOn).toBeUndefined();
  });

  it("staff accept a fair offer, counter a low one and walk from an insult", () => {
    const g = fresh();
    const s = Object.values(g.staff).filter((x) => !x.teamId).sort((a, b) => a.reputation - b.reputation)[0];
    const d = staffDemand(s);
    expect(staffRespond(g, s, d, 2, 3).accept).toBe(true);
    const low = staffRespond(g, s, Math.round(d * 0.85), 2, 3);
    expect(low.accept || !!low.counter).toBe(true);
    expect(staffRespond(g, s, Math.round(d * 0.5), 2, 3).walked).toBe(true);
    void computeCA;
  });
});
