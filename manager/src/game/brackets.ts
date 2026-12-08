// Elimination brackets as data: each match takes its teams from a seed, or from the winner or loser
// of an earlier match. Used for Kickoff (12-team triple elimination, three Masters spots) and the
// Masters playoffs (8-team double elimination). Fixture round labels are the node labels.
import { addDays } from "./dates";
import type { Competition, Fixture, GameState } from "./types";

type Src = { seed: number } | { w: string } | { l: string };
export interface BNode { id: string; label: string; day: number; bo: number; a: Src; b: Src; out?: number; group: string }

const s = (seed: number): Src => ({ seed });
const w = (id: string): Src => ({ w: id });
const l = (id: string): Src => ({ l: id });

/**
 * Kickoff, 12 teams, triple elimination. Seeds 1-4 skip the first upper round. Losing in the upper
 * bracket drops a team to the middle bracket, losing there to the lower bracket, losing there ends it.
 * The upper, middle and lower bracket winners go to Masters (in that seed order).
 * `out` is the placing index (0-based) a team gets when it is knocked out by losing that match.
 */
export const KICKOFF: BNode[] = [
  { id: "u1a", label: "Upper Babak 1 · 1", group: "Upper", day: 0, bo: 3, a: s(4), b: s(11) },
  { id: "u1b", label: "Upper Babak 1 · 2", group: "Upper", day: 0, bo: 3, a: s(5), b: s(10) },
  { id: "u1c", label: "Upper Babak 1 · 3", group: "Upper", day: 0, bo: 3, a: s(6), b: s(9) },
  { id: "u1d", label: "Upper Babak 1 · 4", group: "Upper", day: 0, bo: 3, a: s(7), b: s(8) },
  { id: "uqa", label: "Upper Perempat final · 1", group: "Upper", day: 1, bo: 3, a: s(0), b: w("u1d") },
  { id: "uqb", label: "Upper Perempat final · 2", group: "Upper", day: 1, bo: 3, a: s(3), b: w("u1a") },
  { id: "uqc", label: "Upper Perempat final · 3", group: "Upper", day: 2, bo: 3, a: s(1), b: w("u1c") },
  { id: "uqd", label: "Upper Perempat final · 4", group: "Upper", day: 2, bo: 3, a: s(2), b: w("u1b") },
  { id: "m1a", label: "Middle Babak 1 · 1", group: "Middle", day: 3, bo: 3, a: l("uqa"), b: l("u1b") },
  { id: "m1b", label: "Middle Babak 1 · 2", group: "Middle", day: 3, bo: 3, a: l("uqb"), b: l("u1c") },
  { id: "m1c", label: "Middle Babak 1 · 3", group: "Middle", day: 3, bo: 3, a: l("uqc"), b: l("u1d") },
  { id: "m1d", label: "Middle Babak 1 · 4", group: "Middle", day: 3, bo: 3, a: l("uqd"), b: l("u1a") },
  { id: "usa", label: "Upper Semifinal · 1", group: "Upper", day: 4, bo: 3, a: w("uqa"), b: w("uqb") },
  { id: "usb", label: "Upper Semifinal · 2", group: "Upper", day: 4, bo: 3, a: w("uqc"), b: w("uqd") },
  { id: "m2a", label: "Middle Babak 2 · 1", group: "Middle", day: 5, bo: 3, a: w("m1a"), b: w("m1b") },
  { id: "m2b", label: "Middle Babak 2 · 2", group: "Middle", day: 5, bo: 3, a: w("m1c"), b: w("m1d") },
  { id: "l1a", label: "Lower Babak 1 · 1", group: "Lower", day: 5, bo: 3, a: l("m1a"), b: l("m1b"), out: 10 },
  { id: "l1b", label: "Lower Babak 1 · 2", group: "Lower", day: 5, bo: 3, a: l("m1c"), b: l("m1d"), out: 10 },
  { id: "uf", label: "Upper Final", group: "Upper", day: 6, bo: 5, a: w("usa"), b: w("usb") },
  { id: "m3a", label: "Middle Babak 3 · 1", group: "Middle", day: 7, bo: 3, a: w("m2a"), b: l("usb") },
  { id: "m3b", label: "Middle Babak 3 · 2", group: "Middle", day: 7, bo: 3, a: w("m2b"), b: l("usa") },
  { id: "l2a", label: "Lower Babak 2 · 1", group: "Lower", day: 7, bo: 3, a: w("l1a"), b: l("m2b"), out: 8 },
  { id: "l2b", label: "Lower Babak 2 · 2", group: "Lower", day: 7, bo: 3, a: w("l1b"), b: l("m2a"), out: 8 },
  { id: "m4", label: "Middle Semifinal", group: "Middle", day: 9, bo: 3, a: w("m3a"), b: w("m3b") },
  { id: "l3a", label: "Lower Babak 3 · 1", group: "Lower", day: 9, bo: 3, a: w("l2a"), b: l("m3a"), out: 6 },
  { id: "l3b", label: "Lower Babak 3 · 2", group: "Lower", day: 9, bo: 3, a: w("l2b"), b: l("m3b"), out: 6 },
  { id: "mf", label: "Middle Final", group: "Middle", day: 11, bo: 5, a: w("m4"), b: l("uf") },
  { id: "l4", label: "Lower Babak 4", group: "Lower", day: 11, bo: 3, a: w("l3a"), b: w("l3b"), out: 5 },
  { id: "l5", label: "Lower Babak 5", group: "Lower", day: 13, bo: 3, a: w("l4"), b: l("m4"), out: 4 },
  { id: "lf", label: "Lower Final", group: "Lower", day: 15, bo: 5, a: w("l5"), b: l("mf"), out: 3 },
];
export const KICKOFF_WINNERS = ["uf", "mf", "lf"];
export const KICKOFF_DAYS = 15;

/**
 * VCT 2027 Cup, 12 teams, double elimination (Riot: "12 teams competing in a double-elimination
 * bracket, similar to the format used at Masters, with the top four seeded teams receiving
 * first-round byes"). Losers of upper round 1 and the upper quarterfinals meet in lower round 1.
 * Days fit the Cup window (start .. final, 24 days). Bo5 upper final, lower final and grand final.
 */
export const CUP12: BNode[] = [
  { id: "u1a", label: "Upper Babak 1 · 1", group: "Upper", day: 0, bo: 3, a: s(4), b: s(11) },
  { id: "u1b", label: "Upper Babak 1 · 2", group: "Upper", day: 0, bo: 3, a: s(5), b: s(10) },
  { id: "u1c", label: "Upper Babak 1 · 3", group: "Upper", day: 1, bo: 3, a: s(6), b: s(9) },
  { id: "u1d", label: "Upper Babak 1 · 4", group: "Upper", day: 1, bo: 3, a: s(7), b: s(8) },
  { id: "uqa", label: "Upper Perempat final · 1", group: "Upper", day: 4, bo: 3, a: s(0), b: w("u1d") },
  { id: "uqb", label: "Upper Perempat final · 2", group: "Upper", day: 4, bo: 3, a: s(3), b: w("u1a") },
  { id: "uqc", label: "Upper Perempat final · 3", group: "Upper", day: 5, bo: 3, a: s(1), b: w("u1c") },
  { id: "uqd", label: "Upper Perempat final · 4", group: "Upper", day: 5, bo: 3, a: s(2), b: w("u1b") },
  { id: "l1a", label: "Lower Babak 1 · 1", group: "Lower", day: 7, bo: 3, a: l("uqa"), b: l("u1b"), out: 8 },
  { id: "l1b", label: "Lower Babak 1 · 2", group: "Lower", day: 7, bo: 3, a: l("uqb"), b: l("u1c"), out: 8 },
  { id: "l1c", label: "Lower Babak 1 · 3", group: "Lower", day: 8, bo: 3, a: l("uqc"), b: l("u1d"), out: 8 },
  { id: "l1d", label: "Lower Babak 1 · 4", group: "Lower", day: 8, bo: 3, a: l("uqd"), b: l("u1a"), out: 8 },
  { id: "usa", label: "Upper Semifinal · 1", group: "Upper", day: 10, bo: 3, a: w("uqa"), b: w("uqb") },
  { id: "usb", label: "Upper Semifinal · 2", group: "Upper", day: 10, bo: 3, a: w("uqc"), b: w("uqd") },
  { id: "l2a", label: "Lower Babak 2 · 1", group: "Lower", day: 11, bo: 3, a: w("l1a"), b: w("l1b"), out: 6 },
  { id: "l2b", label: "Lower Babak 2 · 2", group: "Lower", day: 11, bo: 3, a: w("l1c"), b: w("l1d"), out: 6 },
  { id: "l3a", label: "Lower Babak 3 · 1", group: "Lower", day: 13, bo: 3, a: w("l2a"), b: l("usb"), out: 4 },
  { id: "l3b", label: "Lower Babak 3 · 2", group: "Lower", day: 13, bo: 3, a: w("l2b"), b: l("usa"), out: 4 },
  { id: "uf", label: "Upper Final", group: "Upper", day: 15, bo: 5, a: w("usa"), b: w("usb") },
  { id: "l4", label: "Lower Babak 4", group: "Lower", day: 16, bo: 3, a: w("l3a"), b: w("l3b"), out: 3 },
  { id: "lf", label: "Lower Final", group: "Lower", day: 20, bo: 5, a: w("l4"), b: l("uf"), out: 2 },
  { id: "gf", label: "Grand Final", group: "Grand Final", day: 24, bo: 5, a: w("uf"), b: w("lf"), out: 1 },
];
export const CUP12_LABELS = ["Juara", "Runner-up", "3", "4", "5-6", "5-6", "7-8", "7-8", "9-12", "9-12", "9-12", "9-12"];

/** Masters playoffs, 8 teams, double elimination, Bo5 grand final. Seeds: 4 league champions then 4 Swiss qualifiers. */
export const DOUBLE8: BNode[] = [
  { id: "qa", label: "Upper Perempat final · 1", group: "Upper", day: 0, bo: 3, a: s(0), b: s(7) },
  { id: "qb", label: "Upper Perempat final · 2", group: "Upper", day: 0, bo: 3, a: s(3), b: s(4) },
  { id: "qc", label: "Upper Perempat final · 3", group: "Upper", day: 1, bo: 3, a: s(1), b: s(6) },
  { id: "qd", label: "Upper Perempat final · 4", group: "Upper", day: 1, bo: 3, a: s(2), b: s(5) },
  { id: "sa", label: "Upper Semifinal · 1", group: "Upper", day: 2, bo: 3, a: w("qa"), b: w("qb") },
  { id: "sb", label: "Upper Semifinal · 2", group: "Upper", day: 2, bo: 3, a: w("qc"), b: w("qd") },
  { id: "la", label: "Lower Babak 1 · 1", group: "Lower", day: 2, bo: 3, a: l("qa"), b: l("qb"), out: 6 },
  { id: "lb", label: "Lower Babak 1 · 2", group: "Lower", day: 2, bo: 3, a: l("qc"), b: l("qd"), out: 6 },
  { id: "lc", label: "Lower Babak 2 · 1", group: "Lower", day: 3, bo: 3, a: w("la"), b: l("sb"), out: 4 },
  { id: "ld", label: "Lower Babak 2 · 2", group: "Lower", day: 3, bo: 3, a: w("lb"), b: l("sa"), out: 4 },
  { id: "uf", label: "Upper Final", group: "Upper", day: 4, bo: 3, a: w("sa"), b: w("sb") },
  { id: "le", label: "Lower Babak 3", group: "Lower", day: 4, bo: 3, a: w("lc"), b: w("ld"), out: 3 },
  { id: "lf", label: "Lower Final", group: "Lower", day: 5, bo: 3, a: w("le"), b: l("uf"), out: 2 },
  { id: "gf", label: "Grand Final", group: "Grand Final", day: 7, bo: 5, a: w("uf"), b: w("lf"), out: 1 },
];

/**
 * Champions group stage: four groups of four, GSL format (double elimination inside the group).
 * Openers 1v4 and 2v3, then winners' match (winner finishes 1st) and elimination match (loser 4th),
 * then the decider between the winners' match loser and the elimination match winner (winner 2nd).
 * Groups A and B start on day 0, C and D on day 1; the base date is the event start.
 */
export const GSL_GROUPS = ["A", "B", "C", "D"] as const;
export function gslNodes(grp: string): BNode[] {
  const o = GSL_GROUPS.indexOf(grp as "A") >= 2 ? 1 : 0, p = (x: string) => `g${grp}${x}`, gr = `Grup ${grp}`;
  return [
    { id: p("o1"), label: `Grup ${grp} Opening · 1`, group: gr, day: o, bo: 3, a: s(0), b: s(3) },
    { id: p("o2"), label: `Grup ${grp} Opening · 2`, group: gr, day: o, bo: 3, a: s(1), b: s(2) },
    { id: p("wm"), label: `Grup ${grp} Babak 2 · Winners`, group: gr, day: o + 2, bo: 3, a: w(p("o1")), b: w(p("o2")) },
    { id: p("em"), label: `Grup ${grp} Babak 2 · Elimination`, group: gr, day: o + 2, bo: 3, a: l(p("o1")), b: l(p("o2")), out: 3 },
    { id: p("dm"), label: `Grup ${grp} Decider`, group: gr, day: o + 4, bo: 3, a: l(p("wm")), b: w(p("em")), out: 2 },
  ];
}
export const GSL_DAYS = 5;

/** Group results once the group is finished: [1st, 2nd, 3rd, 4th]. */
export function gslPlacing(g: GameState, c: Competition, grp: string): string[] | null {
  const ns = gslNodes(grp), id = (x: string) => `g${grp}${x}`;
  const first = nodeWinner(g, c, ns, id("wm")), second = nodeWinner(g, c, ns, id("dm"));
  if (!first || !second) return null;
  return [first, second, nodeLoser(g, c, ns, id("dm"))!, nodeLoser(g, c, ns, id("em"))!];
}

/** Playoff seeds from the four groups: winners, then runners-up placed so no group meets again before the upper final. */
export const gslSeeds = (p: Record<string, string[]>) => [p.A[0], p.B[0], p.C[0], p.D[0], p.C[1], p.A[1], p.D[1], p.B[1]];

const fxFor = (g: GameState, c: Competition, n: BNode) => g.fixtures.find((f) => f.compId === c.id && f.round === n.label);
const loser = (f: Fixture) => (f.result!.winner === f.home ? f.away : f.home);

function resolve(g: GameState, c: Competition, nodes: BNode[], seeds: string[], src: Src): string | null {
  if ("seed" in src) return seeds[src.seed] ?? null;
  const n = nodes.find((x) => x.id === ("w" in src ? src.w : src.l))!;
  const f = fxFor(g, c, n);
  if (!f?.result) return null;
  return "w" in src ? f.result.winner : loser(f);
}

/**
 * Creates every match whose two teams are known. `push` makes the fixture. Returns true once every
 * match has been played. A bye (missing seed) sends the other team through.
 */
export function progressBracket(g: GameState, c: Competition, nodes: BNode[], seeds: string[], base: string,
  push: (round: string, date: string, home: string, away: string, bo: number) => void): boolean {
  let done = true;
  for (const n of nodes) {
    const f = fxFor(g, c, n);
    if (f) { if (!f.result) done = false; continue; }
    done = false;
    const a = resolve(g, c, nodes, seeds, n.a), b = resolve(g, c, nodes, seeds, n.b);
    if (!a || !b) continue;
    const date = addDays(base, n.day) <= g.date ? addDays(g.date, 1) : addDays(base, n.day);
    push(n.label, date, a, b, n.bo);
  }
  return done;
}

/** Final order: bracket winners first (given), then teams by the placing index of the match that knocked them out. */
export function bracketOrder(g: GameState, c: Competition, nodes: BNode[], first: string[]): string[] {
  const out: { id: string; at: number; day: number }[] = [];
  for (const n of nodes) {
    const f = fxFor(g, c, n);
    if (n.out === undefined || !f?.result) continue;
    out.push({ id: loser(f), at: n.out, day: n.day });
  }
  out.sort((a, b) => a.at - b.at || b.day - a.day);
  const order = [...first];
  for (const x of out) if (!order.includes(x.id)) order.push(x.id);
  return order;
}

export const nodeWinner = (g: GameState, c: Competition, nodes: BNode[], id: string) => {
  const f = fxFor(g, c, nodes.find((n) => n.id === id)!);
  return f?.result?.winner;
};
export const nodeLoser = (g: GameState, c: Competition, nodes: BNode[], id: string) => {
  const f = fxFor(g, c, nodes.find((n) => n.id === id)!);
  return f?.result ? loser(f) : undefined;
};

/**
 * The user's next bracket slot when the opponent is not known yet (the fixture is created once both
 * teams are): its round label, date and where the opponent comes from.
 */
export function pendingSlot(g: GameState, c: Competition, teamId: string): { label: string; date: string; from: string } | null {
  if (c.status === "done") return null;
  if (c.format === "double" && c.gsl && !c.seeds) {
    for (const grp of GSL_GROUPS) {
      const r = slotIn(g, c, gslNodes(grp), c.gsl[grp] ?? [], c.start, teamId);
      if (r) return r;
    }
    return null;
  }
  const nodes = c.format === "triple" ? KICKOFF : c.format === "cup" ? CUP12 : c.format === "double" ? DOUBLE8 : null;
  const base = c.format === "triple" || c.format === "cup" ? c.start : c.playoff?.qf;
  if (!nodes || !base || !c.seeds) return null;
  return slotIn(g, c, nodes, c.seeds, base, teamId);
}

function slotIn(g: GameState, c: Competition, nodes: BNode[], seeds: string[], base: string, teamId: string) {
  const name = (src: Src) => {
    if ("seed" in src) return "unggulan";
    const n = nodes.find((x) => x.id === ("w" in src ? src.w : src.l))!;
    return `${"w" in src ? "pemenang" : "yang kalah di"} ${n.label}`;
  };
  for (const n of nodes) {
    if (fxFor(g, c, n)) continue;
    const a = resolve(g, c, nodes, seeds, n.a), b = resolve(g, c, nodes, seeds, n.b);
    if (a === teamId && !b) return { label: n.label, date: addDays(base, n.day), from: name(n.b) };
    if (b === teamId && !a) return { label: n.label, date: addDays(base, n.day), from: name(n.a) };
  }
  return null;
}
