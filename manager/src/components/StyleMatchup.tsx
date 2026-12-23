import { MAP_NAMES } from "../game/data/agents";
import { attackEdge } from "../game/style";
import { SLIDERS } from "../game/tactics";
import type { GameState, Team } from "../game/types";

// Round win rate moves about 0.75 per logit of duel edge (engine harness), shown as percent points.
const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 75).toFixed(1)}%`;

function tendency(t: Team) {
  return SLIDERS.filter((s) => Math.abs(t.tactics.sliders[s.key] - 50) >= 20)
    .map((s) => `${s.label}: ${t.tactics.sliders[s.key] > 50 ? s.hi : s.lo}`.toLowerCase());
}

/** How the two teams' identity sliders play into each other on one map. */
export function StyleMatchup({ g, me, opp, mapId }: { g: GameState; me: Team; opp: Team; mapId: string }) {
  const us = attackEdge(g, me, opp, mapId), them = attackEdge(g, opp, me, mapId);
  const tend = tendency(opp);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="faint" style={{ fontSize: 13 }}>Gaya {opp.short}: {tend.length ? tend.join(", ") : "seimbang, tanpa kecenderungan menonjol"}.</div>
      <div className="kv">
        <span>Kita attack di {MAP_NAMES[mapId]}</span><span className={`mono ${us.v >= 0 ? "good" : "bad"}`}>{pct(us.v)} round</span>
        <span>{opp.short} attack</span><span className={`mono ${them.v <= 0 ? "good" : "bad"}`}>{pct(them.v)} round</span>
      </div>
      <details>
        <summary className="muted" style={{ cursor: "pointer", fontSize: 13 }}>Lihat rinciannya</summary>
        {[...us.lines.map((l) => ({ ...l, side: "Attack kita" })), ...them.lines.map((l) => ({ ...l, v: -l.v, side: "Defense kita" }))]
        .filter((l) => Math.abs(l.v) >= 0.01).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 4)
        .map((l, i) => (
          <div key={i} className="row between" style={{ fontSize: 13 }}>
            <span className="muted">{l.side}: {l.label}</span><span className={`mono ${l.v >= 0 ? "good" : "bad"}`}>{pct(l.v)}</span>
          </div>
        ))}
      </details>
    </div>
  );
}
