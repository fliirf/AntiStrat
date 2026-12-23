import { describe, expect, it } from "vitest";
import { feel, moodOf, pressureAt, startVital, timeoutEffect } from "./mood";
import { Rng } from "./rng";

describe("nerves", () => {
  it("losing runs and match point raise the heart rate, most of all for shaky players; a calming timeout helps", () => {
    const rng = new Rng(2);
    const run = (composure: number) => {
      let v = startVital(rng, composure);
      for (let i = 1; i <= 6; i++) v = feel(rng, v, { kills: 0, died: true, firstDeath: false, won: false, lossRun: i, pressure: pressureAt([5 + i, 12]), composure });
      return v;
    };
    const shaky = run(6), cold = run(19);
    expect(shaky.hr).toBeGreaterThan(cold.hr + 10);
    expect(["goyah", "frustrasi"]).toContain(moodOf(shaky));
    const calm = timeoutEffect(shaky, "tenang");
    expect(calm.hr).toBeLessThan(shaky.hr - 10);
    expect(calm.conf).toBeGreaterThan(shaky.conf);
  });
});
