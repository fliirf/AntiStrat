// Pieces shared by the live and report match screens: the round timeline and lookups for the replay.
import { pickAgents } from "../game/sim";
import type { GameState, MapPlay, Team } from "../game/types";

export const BUY: Record<string, string> = { pistol: "P", eco: "E", force: "F", bonus: "B", full: "" };
export const HOW: Record<string, string> = { elim: "eliminasi", detonate: "spike meledak", defuse: "defuse", time: "waktu habis" };

export function Timeline({ m, teams, onPick, picked }: { m: MapPlay; teams: Team[]; onPick?: (no: number) => void; picked?: number }) {
  return (
    <div className="col" style={{ gap: 6 }}>
      {[0, 1].map((t) => (
        <div key={t} className="timeline-row">
          <span style={{ width: 44, fontWeight: 700 }}>{teams[t].short}</span>
          <div className="rounds">
            {m.rounds.map((r) => {
              const won = r.winner === t;
              return (
                <div key={r.no} className={`rd ${r.no === 12 ? "half" : ""} ${onPick ? "click" : ""} ${picked === r.no ? "picked" : ""}`} title={`R${r.no}: ${HOW[r.how] ?? r.how}, ${r.buys[t]}`} onClick={() => onPick?.(r.no)}
                  style={{ background: won ? (r.attacker === t ? "rgba(240,97,109,0.75)" : "rgba(90,167,255,0.75)") : "var(--panel-2)", color: won ? "#fff" : "var(--faint)" }}>
                  {won ? (r.how === "defuse" ? "D" : r.how === "detonate" ? "✸" : "✕") : BUY[r.buys[t]] ?? ""}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="faint" style={{ fontSize: 13 }}>Merah = menang di attack, biru = menang di defense. ✕ eliminasi, ✸ spike meledak, D defuse. Huruf di kotak kalah: P pistol, E eco, F force, B bonus.</div>
    </div>
  );
}

/** Agents per player for the 2D replay: the map's own record, else each team's comp for that map. */
export const agentMap = (teams: Team[], lineups: [string[], string[]], mapId: string, given?: Record<string, string>) => {
  const out: Record<string, string> = { ...pickAgents(teams[0], mapId, lineups[0]), ...pickAgents(teams[1], mapId, lineups[1]) };
  for (const [id, a] of Object.entries(given ?? {})) if (a && a !== "?") out[id] = a;
  return out;
};
export const photoMap = (g: GameState, lineups: [string[], string[]]) => Object.fromEntries([...lineups[0], ...lineups[1]].flatMap((id) => { const u = g.players[id]?.photo?.[0]; return u ? [[id, u]] : []; }));
export const nameMap = (g: GameState, lineups: [string[], string[]]) => Object.fromEntries([...lineups[0], ...lineups[1]].map((id) => [id, g.players[id]?.handle ?? "?"]));
