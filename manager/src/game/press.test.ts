import { describe, expect, it } from "vitest";
import { advanceDay, applySeries } from "./advance";
import { answerPress, mediaStyle, ps } from "./press";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";

describe("press conferences", () => {
  it("holds pre- and post-match conferences with context questions and remembers the answers", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 2, seed: 41 });
    const rng = new Rng(g.rngSeed);
    let answered = 0, skipped = 0;
    const topics = new Set<string>();
    for (let d = 0; d < 200; d++) {
      const s = ps(g);
      if (s.open) {
        for (const q of s.open.questions) topics.add(q.topic);
        // answer most, skip some
        if (d % 7 === 0) skipped++;
        else { const c = s.open; c.questions.forEach((q, i) => { answerPress(g, i, (d + i) % q.answers.length); answered++; }); expect(c.status).toBe("done"); }
      }
      const r = advanceDay(g, rng);
      if (r.stop === "match") {
        const fx = g.fixtures.find((x) => x.id === g.pendingMatch)!; const h = g.teams[fx.home], a = g.teams[fx.away];
        applySeries(g, fx, simulateSeriesLocal(g, rng, h, a, fx.bestOf, autoVeto(g, h, a, fx.bestOf), [lineupFor(g, h), lineupFor(g, a)]));
        g.pendingMatch = undefined;
      }
    }
    const s = ps(g);
    expect(answered).toBeGreaterThan(10);
    expect(s.log.some((c) => c.kind === "pre")).toBe(true);
    expect(s.log.some((c) => c.kind === "post")).toBe(true);
    expect(topics.size).toBeGreaterThanOrEqual(5);
    expect(mediaStyle(g).total).toBe(answered);
    expect(mediaStyle(g).label).not.toBe("Belum terbentuk");
    expect(s.log.every((c) => c.status !== "open")).toBe(true);
    expect(s.log.some((c) => c.questions.some((q) => q.reaction))).toBe(true);
    console.log("topics", [...topics].join(","), "answered", answered, "skipped", skipped, "style", mediaStyle(g).label, s.log.map((c) => c.headline).filter(Boolean).slice(0, 4));
  }, 60_000);
});
