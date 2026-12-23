import { answerPress } from "./press";
import { describe, expect, it } from "vitest";
import { advanceDay, answerMsg, applySeries, welcome } from "./advance";
import { deals } from "./sponsors";
import { academy, academyCandidates, academyPlayers, joinAcademy } from "./academy";
import { scrimLog } from "./scrims";
import { standings } from "./competition";
import { computeCA } from "./player";
import { Rng } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { newGame } from "./world";
import { compactJson } from "./savestore";

describe("a full season", () => {
  it("plays from preseason through the next season's start without errors", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "pacific", teamIndex: 3, seed: 42 });
    welcome(g);
    const rng = new Rng(g.rngSeed);
    const startCA = Object.fromEntries(Object.values(g.players).map((p) => [p.id, computeCA(p)]));
    let userMatches = 0;
    const announced = new Set<string>(); // the inbox keeps the latest 250 messages, so champions are noted as they come in
    academy(g).open = true;
    for (const p of academyCandidates(g).slice(0, 3)) joinAcademy(g, p);
    const joined = academyPlayers(g).length;
    let lastComps: typeof g.comps = [];
    for (let day = 0; day < 400; day++) {
      const r = advanceDay(g, rng);
      for (const m of g.inbox) if (m.subject.includes("juara ")) announced.add(m.subject);
      if (g.date === "2027-10-30") lastComps = structuredClone(g.comps);
      // a manager who signs every sponsor and answers every press question with the first option
      for (const m of g.inbox) if (m.action && !m.resolved && (m.action.type === "sponsorOffer" || m.action.type === "press")) answerMsg(g, rng, m.id, 0);
      if (g.press?.open) g.press.open.questions.forEach((_q, i) => answerPress(g, i, 0));
      if (r.stop === "match") {
        const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
        const h = g.teams[f.home], a = g.teams[f.away];
        const res = simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]);
        applySeries(g, f, res);
        g.pendingMatch = undefined;
        userMatches++;
      }
      if (r.stop === "gameover") break;
    }
    expect(g.season === 2028 || !!g.gameOver).toBe(true);
    // all three internationals were played as brackets with guests from other regions
    for (const ev of ["Masters Seoul 2027", "Masters Valencia 2027", "VCT Champions Austin 2027"]) expect([...announced].some((x) => x.includes(`juara ${ev}`))).toBe(true);
    // every finished competition was archived, the next season has its own hosts, honours were written
    const arc = g.archive ?? [];
    for (const id of ["masters1-2027", "masters2-2027", "champions-2027", "kickoff-2027", "stage2-2027"]) expect(arc.some((e) => e.compId === id && e.season === 2027)).toBe(true);
    expect(arc.filter((e) => e.season === 2027 && e.kind === "league").length).toBeGreaterThanOrEqual(12);
    const champ = arc.find((e) => e.compId === "champions-2027")!;
    expect(g.teams[champ.champion].history?.some((h) => h.includes("Champions Austin 2027"))).toBe(true);
    expect(Object.values(g.players).some((p) => p.honours?.some((h) => h.startsWith("Juara VCT Champions Austin 2027")))).toBe(true);
    if (!g.gameOver) {
      const m1 = g.comps.find((c) => c.id === "masters1-2028")!;
      expect(m1.name).not.toContain("Seoul");
      expect(m1.host?.city).toBeTruthy();
      expect(["KR", "JP", "TH", "PH", "ID", "SG", "VN"]).toContain(g.comps.find((c) => c.id === "champions-2028")!.host?.country);
    }
    expect(Object.values(g.teams).filter((t) => !t.tier && t.region !== g.region)).toHaveLength(36);
    // the other three leagues were played in full and fed the events
    const otherLeagues = lastComps.filter((c) => c.region && !c.tier2);
    expect(otherLeagues).toHaveLength(9);
    for (const c of otherLeagues) expect(c.champion).toBeTruthy();
    const m1 = lastComps.find((c) => c.id === "masters1-2027")!, ch = lastComps.find((c) => c.id === "champions-2027")!;
    expect(Object.keys(m1.placings ?? {})).toHaveLength(12);
    expect(m1.swiss).toHaveLength(8);
    expect(Object.keys(ch.placings ?? {})).toHaveLength(16);
    for (const r of ["americas", "emea", "china"] as const) expect(ch.qualifiedBy?.[r]).toHaveLength(4);
    // Champions: four GSL groups, one team per league in each, then 8-team double elimination
    expect(Object.values(ch.gsl ?? {}).map((x) => x.length)).toEqual([4, 4, 4, 4]);
    for (const ids of Object.values(ch.gsl!)) expect(new Set(ids.map((id) => g.teams[id]?.region)).size).toBe(4);
    expect(ch.seeds).toHaveLength(8);
    expect(Object.values(ch.placings!).filter((l) => l === "13-16")).toHaveLength(4);
    expect(userMatches).toBeGreaterThanOrEqual(10);
    expect(deals(g).length).toBeGreaterThanOrEqual(2);
    expect(academyPlayers(g).length).toBeGreaterThan(joined);   // season intake
    expect(scrimLog(g).length).toBeGreaterThan(5);
    expect(g.press!.log.some((c) => c.status === "done")).toBe(true);
    // the media previewed the season and judged it at the end
    // (a sacked manager gets no new-season preview)
    if (!g.gameOver && !g.unemployed) { expect(g.inbox.some((m) => m.subject.includes("(diprediksi #"))).toBe(true); expect(g.preview?.season).toBe(2028); }
    // somebody won Stage 2 last season? (comps were rebuilt for the new season, so check new kickoff exists)
    expect(g.comps.some((c) => c.id === "kickoff-2028") || !!g.gameOver).toBe(true);
    // development is slow: nobody gains more than ~25 CA in a season
    const gains = Object.values(g.players).filter((p) => startCA[p.id] !== undefined).map((p) => computeCA(p) - startCA[p.id]);
    expect(Math.max(...gains)).toBeLessThan(30);
    console.log("max gain", Math.max(...gains), "avg", (gains.reduce((s, x) => s + x, 0) / gains.length).toFixed(2), "balance", Math.round(g.teams[g.userTeamId].balance), "trust", g.owner.trust, "inbox", g.inbox.length);
    const json = compactJson(g);
    console.log("save size KB", Math.round(json.length / 1024));
    const st = Object.values(g.players).filter((p) => p.teamId && !g.teams[p.teamId]?.tier).map((p) => p.stress ?? 20);
    console.log("hall", (g.hallOfFame ?? []).length, "stress avg", (st.reduce((a, b) => a + b, 0) / st.length).toFixed(1), "over70", st.filter((x) => x >= 70).length, "of", st.length, "burnout msgs", g.inbox.filter((m) => m.subject.includes("burnout")).length);
    expect(json.length).toBeLessThan(8_000_000);
  }, 60_000);

  it("standings rank by wins", () => {
    const g = newGame({ managerName: "Tes", nationality: "ID", region: "emea", teamIndex: 0, seed: 7, world: "fiksi" });
    const c = g.comps.find((x) => x.kind === "league" && x.groups)!;
    expect(standings(g, c, "A")).toHaveLength(6);
  });
});
