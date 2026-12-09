// Starting five for AI clubs: the best players, but a real five has someone calling the rounds and
// someone on smokes. A team without its IGL in the five is the exception in pro play, so the best
// shot-caller starts unless he is far behind on ability; the same goes for a controller.
import { computeCA } from "./player";
import type { GameState, Player, Team } from "./types";

const IGL_GAP = 14;         // CA an IGL may trail the fifth-best player and still start
const CONTROLLER_GAP = 10;

/** `order`: candidates best first (callers may put known starters first). Returns five ids. */
export function balancedFive(players: Player[], order?: string[]): string[] {
  const ca = new Map(players.map((p) => [p.id, computeCA(p)]));
  const byId = new Map(players.map((p) => [p.id, p]));
  const ranked = order ?? [...players].sort((a, b) => ca.get(b.id)! - ca.get(a.id)!).map((p) => p.id);
  const five = ranked.slice(0, 5);
  const bench = ranked.slice(5);
  const need = (has: (p: Player) => boolean, gap: number, keep: (p: Player) => boolean) => {
    if (five.length < 5 || five.some((id) => has(byId.get(id)!))) return;
    const cand = bench.filter((id) => has(byId.get(id)!)).sort((a, b) => ca.get(b)! - ca.get(a)!)[0];
    if (!cand) return;
    const out = [...five].filter((id) => !keep(byId.get(id)!)).sort((a, b) => ca.get(a)! - ca.get(b)!)[0];
    if (!out || ca.get(cand)! < ca.get(out)! - gap) return;
    five[five.indexOf(out)] = cand;
    bench.splice(bench.indexOf(cand), 1, out);
  };
  const isIgl = (p: Player) => p.primaryRole === "igl";
  const isCtrl = (p: Player) => p.cls === "controller";
  need(isIgl, IGL_GAP, isCtrl);
  need(isCtrl, CONTROLLER_GAP, isIgl);
  return five;
}

/** AI starters from the whole roster (injuries are handled per match by lineupFor). */
export function aiStarters(g: GameState, t: Team): string[] {
  return balancedFive(t.playerIds.map((id) => g.players[id]).filter(Boolean));
}
