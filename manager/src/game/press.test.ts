import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { answerPress, delegatePress, finishPress, mediaStyle, pressAfterMatch, pressDaily, ps, skip } from "./press";
import { relOf } from "./journalists";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import type { GameState } from "./types";
import { newGame } from "./world";

/** The save id salts daily events and comes from the clock, so it is pinned to make every run the same. */
const game = (seed = 41, saveId = "press-test") => Object.assign(newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 2, seed }), { saveId });

function day(g: GameState, rng: Rng) {
  const r = advanceDay(g, rng);
  if (r.stop !== "match") return;
  const fx = g.fixtures.find((x) => x.id === g.pendingMatch)!, h = g.teams[fx.home], a = g.teams[fx.away];
  applySeries(g, fx, simulateSeriesLocal(g, rng, h, a, fx.bestOf, autoVeto(g, h, a, fx.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
  g.pendingMatch = undefined;
}

/** A save with an open pre-match conference. */
function withPre() {
  const g = game(), rng = new Rng(5);
  for (let i = 0; i < 80 && ps(g).open?.kind !== "pre"; i++) { if (ps(g).open) delegatePress(g); day(g, rng); }
  expect(ps(g).open?.kind).toBe("pre");
  return g;
}

describe("press conferences", () => {
  it("asks many different things over half a season, from a fixed cast, and never the same wording back to back", () => {
    const g = game(), rng = new Rng(g.rngSeed);
    const topics = new Set<string>(), texts: string[] = [], kinds = new Set<string>(), who = new Set<string>();
    let answered = 0, n = 0;
    for (let d = 0; d < 250; d++) {
      const c = ps(g).open;
      if (c) {
        n++; kinds.add(c.kind);
        expect(c.questions.length).toBeGreaterThanOrEqual(4);
        expect(new Set(c.questions.map((q) => q.topic)).size).toBe(c.questions.length);
        for (const q of c.questions) {
          topics.add(q.topic); who.add(q.jid!); texts.push(q.text);
          expect(q.answers.length).toBeGreaterThanOrEqual(3);
          expect(`${q.text} ${q.answers.map((a) => a.text).join(" ")}`).not.toMatch(/undefined|NaN|\?\?|null|\[object/);
        }
        if (n % 6 === 0) delegatePress(g);
        else { finishPress(g, (q, i) => { answered++; return (d + i) % q.answers.length; }); expect(ps(g).log[0].status).toBe("done"); }
      }
      day(g, rng);
    }
    const s = ps(g);
    for (const k of ["pre", "post", "season"]) expect(kinds.has(k)).toBe(true);
    expect(topics.size).toBeGreaterThanOrEqual(25);
    expect(new Set(texts).size / texts.length).toBeGreaterThan(0.75);
    expect(who.size).toBeLessThanOrEqual(9);
    expect(mediaStyle(g).total).toBe(answered);
    expect(s.log.every((c) => c.status !== "open")).toBe(true);
    expect(s.log.some((c) => c.articles?.length)).toBe(true);
    expect(JSON.stringify(s).length).toBeLessThan(150_000);
  }, 60_000);

  it("limits what one conference can do and wears out a repeated tone", () => {
    const g = withPre();
    const c = ps(g).open!;
    c.questions = Array.from({ length: 6 }, () => ({ ...c.questions[0], picked: undefined, answers: [{ tone: "tegas" as const, text: "x", fx: { team: 4, trust: 2 } }] }));
    const before = g.owner.trust;
    finishPress(g, () => 0);
    expect(ps(g).log[0].sum!.team).toBe(7);
    expect(g.owner.trust - before).toBeLessThanOrEqual(4.01);
    expect(ps(g).log[0].questions[2].reaction).toContain("hafalan");
  }, 30_000);

  it("journalists remember: refusing to answer costs goodwill, the assistant is the softer way out", () => {
    const g = withPre();
    const c = ps(g).open!, q = c.questions.findIndex((x) => x.answers.some((a) => a.tone === "tertutup"));
    const jid = c.questions[q].jid!;
    answerPress(g, q, c.questions[q].answers.findIndex((a) => a.tone === "tertutup"));
    expect(relOf(g, jid)).toBeLessThan(50);
    expect(ps(g).dodged![c.questions[q].topic].jid).toBe(jid);
    const h = withPre(), deputy = withPre();
    skip(h, "user"); delegatePress(deputy);
    const sum = (x: GameState) => Object.values(ps(x).rel!).reduce((a, b) => a + b, 0) / Object.keys(ps(x).rel!).length;
    expect(sum(h)).toBeLessThan(sum(deputy));
    expect(ps(deputy).log[0].status).toBe("skipped");
    expect(ps(deputy).stances ?? []).toHaveLength(0);
  }, 60_000);

  it("holds the manager to a statement: selling a player who was not for sale comes back as a question", () => {
    const g = withPre();
    const c = ps(g).open!, id = g.teams[g.userTeamId].starters[0];
    c.questions = [{ ...c.questions[0], playerId: id, answers: [{ tone: "tegas", text: "Dia tidak dijual.", fx: { stance: "keep" } }] }];
    answerPress(g, 0, 0);
    expect(ps(g).stances).toHaveLength(1);
    const me = g.teams[g.userTeamId];
    me.playerIds = me.playerIds.filter((x) => x !== id); me.starters = me.starters.filter((x) => x !== id); g.players[id].teamId = null;
    pressDaily(g, new Rng(1));
    expect(ps(g).stances).toHaveLength(0);
    const asked = [...(ps(g).open?.questions ?? []).map((q) => q.topic), ...(ps(g).facts ?? []).map((f) => `fakta:${f.kind}`)];
    expect(asked).toContain("fakta:keep");
  }, 30_000);

  it("opens the post-match conference right after the match and asks about a failed claim", () => {
    const g = withPre(), rng = new Rng(3);
    const f = g.fixtures.find((x) => x.id === ps(g).open!.fixtureId)!;
    const c = ps(g).open!, i = c.questions[0].answers.findIndex((a) => a.fx.claim);
    answerPress(g, 0, i);
    delegatePress(g);
    const h = g.teams[f.home], a = g.teams[f.away];
    const res = simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]);
    const user = f.home === g.userTeamId ? 0 : 1;
    g.reports[f.id] = res;
    f.result = { score: user === 0 ? [0, 2] : [2, 0], winner: user === 0 ? f.away : f.home, maps: [], engine: "t" };
    f.group ??= "A"; g.pendingMatch = f.id;
    pressAfterMatch(g, f, false);
    expect(ps(g).open?.kind).toBe("post");
    expect(ps(g).open!.questions.some((q) => q.topic === "fakta:match")).toBe(true);
  }, 30_000);

  it("continues a save from before the press room, with an old conference still open", () => {
    const g = withPre(), c = ps(g).open!;
    const old = { ...c, msg: undefined, jid: undefined, questions: c.questions.map((q) => ({ journalist: q.journalist, outlet: q.outlet, topic: q.topic, text: q.text, answers: q.answers })) };
    g.press = JSON.parse(JSON.stringify({ open: old, log: [{ ...old, id: "old", status: "done", headline: "Lama" }], tones: { tegas: 2 } })) as GameState["press"];
    finishPress(g, () => 0);
    expect(ps(g).open).toBeUndefined();
    const rng = new Rng(8);
    for (let i = 0; i < 30; i++) { if (ps(g).open) finishPress(g, () => 1); day(g, rng); }
    expect(ps(g).log.length).toBeGreaterThan(2);
  });
});
