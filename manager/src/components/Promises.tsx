import { Link } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { activePromises, credibility, makePromise, PROMISE_INFO, promiseOptions } from "../game/promises";
import { useG, useGame } from "../game/store";
import type { Player } from "../game/types";
import { Panel } from "./ui";

const STATUS: Record<string, string> = { aktif: "badge", ditepati: "badge good", dilanggar: "badge bad" };

/** Player profile: promises made to him and the ones that can be made now. */
export function PromisePanel({ p }: { p: Player }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const mine = (g.promises ?? []).filter((x) => x.playerId === p.id).slice(-4).reverse();
  const opts = promiseOptions(g, p);
  return (
    <Panel title="Janji" right={<span className="faint" style={{ fontSize: 12 }}>Kredibilitasmu {credibility(g)}/100</span>}>
      <div className="col" style={{ gap: 6 }}>
        {mine.map((x) => (
          <div key={x.id} className="row between" style={{ fontSize: 13 }}>
            <span>{PROMISE_INFO[x.kind].label}<span className="faint" style={{ fontSize: 11 }}> · tenggat {fmtDate(x.due)}</span></span>
            <span className={STATUS[x.status]}>{x.status}</span>
          </div>
        ))}
        {opts.length > 0 && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>Janji menaikkan morale sekarang. Kalau dilanggar, morale anjlok dan ia bisa minta pergi.</div>}
        {opts.map((k) => (
          <button key={k} className="btn sm ghost" style={{ justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", height: "auto", padding: "6px 10px" }}
            onClick={() => act((d) => makePromise(d, p.id, k), { save: true })} title={PROMISE_INFO[k].help}>
            Janjikan: {PROMISE_INFO[k].label} <span className="faint" style={{ fontSize: 11 }}>({PROMISE_INFO[k].help})</span>
          </button>
        ))}
        {!opts.length && !mine.length && <div className="empty">Belum ada janji.</div>}
        {activePromises(g, p.id).length > 0 && !opts.length && <div className="faint" style={{ fontSize: 12 }}>Satu janji aktif per pemain.</div>}
      </div>
    </Panel>
  );
}

/** Squad overview: every promise and the manager's credibility. */
export function PromiseList() {
  const g = useG();
  const list = [...(g.promises ?? [])].reverse().slice(0, 12);
  return (
    <Panel title="Janji ke pemain" right={<span className="faint" style={{ fontSize: 12 }}>Kredibilitas {credibility(g)}/100</span>} tight>
      {list.length === 0 ? <div className="empty">Belum ada janji. Buat janji dari profil pemain.</div> : (
        <table className="t dense"><tbody>
          {list.map((x) => (
            <tr key={x.id}>
              <td><Link to={`/player/${x.playerId}`}>{g.players[x.playerId]?.handle ?? "?"}</Link></td>
              <td>{PROMISE_INFO[x.kind].label}</td>
              <td className="faint">{fmtDate(x.due)}</td>
              <td><span className={STATUS[x.status]}>{x.status}</span></td>
            </tr>
          ))}
        </tbody></table>
      )}
    </Panel>
  );
}
