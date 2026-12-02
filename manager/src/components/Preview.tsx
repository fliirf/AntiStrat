import { Link } from "react-router-dom";
import { gprPoints } from "../game/gpr";
import { useG } from "../game/store";
import { leagueTeams } from "../game/world";
import { Panel, TeamLink } from "./ui";

/** Rankings: the media's season preview against the league's current order. */
export function PreviewPanel() {
  const g = useG();
  const p = g.preview;
  if (!p) return null;
  const now = leagueTeams(g).sort((a, b) => gprPoints(g, b.id) - gprPoints(g, a.id)).map((t) => t.id);
  return (
    <Panel title={`Prediksi media ${p.season}`} tight>
      <table className="t">
        <thead><tr><th>#</th><th>Tim</th><th className="num">Sekarang</th></tr></thead>
        <tbody>{p.ranks.map((id, i) => {
          const cur = now.indexOf(id) + 1;
          const d = cur ? i + 1 - cur : 0;
          return (
            <tr key={id} style={id === g.userTeamId ? { background: "var(--panel-2)" } : undefined}>
              <td className="faint">{i + 1}</td>
              <td>{g.teams[id] ? <TeamLink team={g.teams[id]} /> : id}</td>
              <td className={`num mono ${d > 0 ? "good" : d < 0 ? "bad" : "faint"}`}>{cur ? `#${cur}` : "-"}{d ? ` (${d > 0 ? "+" : ""}${d})` : ""}</td>
            </tr>
          );
        })}</tbody>
      </table>
      <div style={{ padding: "8px 12px", fontSize: 12 }} className="col">
        {p.pundits.map((x) => <div key={x.name} className="muted" style={{ marginBottom: 4 }}><b>{x.name}</b> <span className="faint">({x.outlet})</span>: "{x.quote}"</div>)}
        <div style={{ marginTop: 4 }}><span className="faint">Favorit Champions:</span> {p.favourites.map((id) => g.teams[id]?.short).filter(Boolean).join(", ")}</div>
        <div><span className="faint">Pemain muda yang patut ditonton:</span> {p.watch.map((id, i) => <span key={id}>{i ? ", " : ""}<Link to={`/player/${id}`}>{g.players[id]?.handle}</Link></span>)}</div>
        {p.result && <div className="note" style={{ marginTop: 6 }}>{p.result.note}: finis #{p.result.actual}, diprediksi #{p.result.predicted}.</div>}
        <div className="faint" style={{ marginTop: 4 }}>Di akhir musim, peringkat power ranking timmu di liga dibandingkan prediksi ini. Melampaui prediksi menaikkan reputasi dan kepercayaan owner.</div>
      </div>
    </Panel>
  );
}
