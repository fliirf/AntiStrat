// Tier-2 brackets played as real fixtures (VCT 2027 Opens: Open Qualifier, Qualifier Playoffs and
// Last Chance Qualifier; third-party circuit cups). They are Competitions with `tier2` set and a
// bracket format (brackets.ts: se, qp8, de8, de16). Matches between two AI clubs use the light
// tier-2 model (advance.ts); the user's matches are played like any other match. When a bracket is
// finished, the module that created it (opens.ts, circuit.ts) gets the final order.
import { bracketOrder, nodeWinner, progressBracket, seSurvivors, tier2Nodes } from "./brackets";
import { newId } from "./inbox";
import type { Rng } from "./rng";
import type { Competition, GameState } from "./types";

type Done = (g: GameState, rng: Rng, c: Competition, order: string[]) => void;
const hooks: Partial<Record<NonNullable<Competition["tier2"]>["kind"], Done>> = {};
export function onTier2Done(kind: NonNullable<Competition["tier2"]>["kind"], fn: Done) { hooks[kind] = fn; }

const DE_LABELS = ["Juara", "Runner-up", "3", "4", "5-6", "5-6", "7-8", "7-8", ...Array(8).fill("9-16")];

/** Final order of a finished tier-2 bracket (null while it is running). */
export function tier2Order(g: GameState, c: Competition): string[] | null {
  const nodes = tier2Nodes(c);
  if (c.format === "se") {
    const surv = seSurvivors(g, c, c.advance ?? 8);
    return surv ? bracketOrder(g, c, nodes, surv) : null;
  }
  const w = nodeWinner(g, c, nodes, "gf");
  return w ? bracketOrder(g, c, nodes, [w]) : null;
}

/** After the user's match: put the next round on the calendar now, so the bracket keeps one round a
 * day (progressComps already ran today, before the user played). */
export function scheduleTier2(g: GameState, c: Competition) {
  if (c.status !== "running") return;
  progressBracket(g, c, tier2Nodes(c), c.seeds ?? [], c.start, (round, date, home, away, bestOf) =>
    g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round, date, home, away, bestOf }));
}

export function progressTier2(g: GameState, rng: Rng, c: Competition) {
  if (c.status === "done") return;
  if (c.status === "upcoming") { if (g.date < c.start) return; c.status = "running"; }
  const done = progressBracket(g, c, tier2Nodes(c), c.seeds ?? [], c.start, (round, date, home, away, bestOf) =>
    g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round, date, home, away, bestOf }));
  if (!done) return;
  const order = tier2Order(g, c);
  if (!order) return;
  const keep = c.advance ?? 8;
  c.placings = Object.fromEntries(order.map((id, i) => [id, c.format === "se" ? (i < keep ? "Lolos" : "Gugur") : DE_LABELS[i] ?? "-"]));
  if (c.format !== "se") c.champion = order[0];
  c.status = "done";
  hooks[c.tier2!.kind]?.(g, rng, c, order);
}
