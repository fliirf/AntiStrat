import { Link } from "react-router-dom";
import { CLUB_SHARE, contentState, followers, HOUSES, hoursOf, setHouse, setHours, STREAM_OPTIONS, streamIncome, wantedHours, type House, type StreamHours } from "../game/content";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { Panel } from "./ui";

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}jt` : n >= 1000 ? `${Math.round(n / 1000)}rb` : String(n));

/** Finances: player streaming hours and the club's content team. */
export function ContentPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId];
  const s = contentState(g);
  const ps = t.playerIds.map((id) => g.players[id]).filter(Boolean).sort((a, b) => followers(b) - followers(a));
  const share = ps.reduce((sum, p) => sum + (p.contract?.streaming ? Math.round(streamIncome(g, p) * CLUB_SHARE) : 0), 0);
  const H = HOUSES[s.house];
  return (
    <div className="grid g-side">
      <Panel title="Streaming pemain" right={<span className="faint" style={{ fontSize: 12 }}>Bagi hasil klub ~{money(share)}/bulan</span>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Pengikut</th><th>Jam/minggu</th><th className="num">Pendapatan/bln</th><th>Klausul</th></tr></thead>
          <tbody>{ps.map((p) => {
            const h = hoursOf(g, p), want = wantedHours(p);
            return (
              <tr key={p.id}>
                <td><Link to={`/player/${p.id}`}>{p.handle}</Link>{want > h + 5 && <span className="warn" style={{ fontSize: 11 }} title={`Ingin ${want} jam`}> · ingin {want}</span>}</td>
                <td className="num mono">{short(followers(p))}</td>
                <td><select value={h} onChange={(e) => act((d) => setHours(d, p.id, Number(e.target.value) as StreamHours), { save: true })}>
                  {STREAM_OPTIONS.map((o) => <option key={o} value={o}>{o === 0 ? "Tidak stream" : `${o} jam`}</option>)}
                </select></td>
                <td className="num mono">{money(streamIncome(g, p, h))}</td>
                <td className={p.contract?.streaming ? "good" : "faint"} style={{ fontSize: 12 }}>{p.contract?.streaming ? `Ya (${Math.round(CLUB_SHARE * 100)}%)` : "Tidak"}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <div className="faint" style={{ fontSize: 12, padding: "8px 12px" }}>Klub hanya dapat bagian dari pemain dengan klausul streaming di kontraknya. Jam stream menambah fatigue; 10 jam ke atas juga menambah beban mental. Pemain yang dibatasi jauh di bawah keinginannya jadi kurang senang. Penonton naik saat fans senang dan saat tim main di event internasional.</div>
      </Panel>
      <Panel title="Tim konten klub">
        <div className="col" style={{ gap: 6 }}>
          {(Object.keys(HOUSES) as House[]).map((k) => (
            <label key={k} className="row" style={{ gap: 8, alignItems: "flex-start", fontSize: 13 }}>
              <input type="radio" name="house" checked={s.house === k} onChange={() => act((d) => setHouse(d, k), { save: true })} />
              <span><b>{HOUSES[k].label}</b>{HOUSES[k].cost ? <span className="faint"> · {money(HOUSES[k].cost)}/bulan</span> : null}<br /><span className="faint" style={{ fontSize: 12 }}>{HOUSES[k].help}</span></span>
            </label>
          ))}
        </div>
        {s.house !== "none" && <div className="kv" style={{ marginTop: 10 }}>
          <span>Perkiraan bersih</span><span className={t.fans * H.perFan - H.cost >= 0 ? "good" : "bad"}>{money(Math.round(t.fans * H.perFan - H.cost))}/bulan</span>
          <span>Pertumbuhan fans</span><span>+{(H.growth * 100).toFixed(1)}%/bulan</span>
        </div>}
        {s.last && <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Bulan lalu: bagi hasil {money(s.last.share)}, tim konten {money(s.last.house)}.</div>}
      </Panel>
    </div>
  );
}
