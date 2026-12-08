// Shared setup: the real 2027 world as a new save builds it, the reference lobby and the targets.
import { newGame } from "../../src/game/world";
import { ATTR_KEYS, type AttrKey, type GameState, type Player } from "../../src/game/types";
import { buildTargets, type Target } from "./targets";
import { refProbes, type Probe } from "./lobby";
import { mean } from "./fit";
import CAL from "../../src/game/data/calibration.json";

export interface Setup { g: GameState; targets: Map<string, Target>; avg: Record<AttrKey, number>; kons: number; refs: Probe[]; fitted: Target[] }

/** `raw`: build the world from the database attributes, ignoring an earlier calibration (the fit must always
 * start from the same place, or every run would drift from the last one). */
export function setup(raw = false): Setup {
  if (raw) {
    const players = (CAL as unknown as { players: Record<string, unknown> }).players;
    for (const k of Object.keys(players)) delete players[k];
  }
  const g = newGame({ managerName: "kalibrasi", nationality: "ID", region: "pacific", teamIndex: 0, seed: 1, world: "asli" });
  const targets = buildTargets();
  // reference player = the average VCT league starter as the save builds them
  const league = Object.values(g.teams).filter((t) => !t.tier).flatMap((t) => t.playerIds.map((id) => g.players[id]));
  const avg = {} as Record<AttrKey, number>;
  for (const k of ATTR_KEYS) avg[k] = mean(league.map((p) => p.attrs[k]));
  const kons = mean(league.map((p) => p.hidden.konsistensi));
  const fitted = [...targets.values()].filter((t) => g.players[t.id]);
  return { g, targets, avg, kons, refs: refProbes(avg, kons), fitted };
}

export const probeOf = (p: Player): Probe => ({ id: p.id, cls: p.cls, attrs: { ...p.attrs }, konsistensi: p.hidden.konsistensi });
