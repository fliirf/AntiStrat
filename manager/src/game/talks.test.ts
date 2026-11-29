import { describe, expect, it } from "vitest";
import { giveTalk, oppReport, reaction } from "./talks";
import { newGame } from "./world";

describe("team talks and analyst report", () => {
  it("reactions depend on personality and context", () => {
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 2, seed: 8 });
    const p = Object.values(g.players)[0];
    p.hidden.temperamen = 6; p.hidden.profesionalisme = 8;
    expect(reaction(p, "tuntut", { favourite: false, underdog: false, wonLast: null })).toBeLessThan(0);
    expect(reaction(p, "tenang", { favourite: false, underdog: false, wonLast: null })).toBeGreaterThan(0);
    expect(reaction(p, "tanpaBeban", { favourite: false, underdog: true, wonLast: null })).toBeGreaterThan(reaction(p, "tanpaBeban", { favourite: true, underdog: false, wonLast: null }));
    const [me, opp] = Object.values(g.teams);
    const before = me.starters.map((id) => g.players[id].morale);
    const out = giveTalk(g, me, opp, "motivasi");
    expect(Object.keys(out)).toHaveLength(5);
    expect(me.starters.some((id, i) => g.players[id].morale !== before[i])).toBe(true);
    const r = oppReport(g, me, opp);
    expect(r?.strongMaps).toHaveLength(2);
    expect(r?.threats.length).toBeGreaterThanOrEqual(1);
  });
});
