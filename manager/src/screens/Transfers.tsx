import { wageMarket } from "../game/subregions";
import { Link } from "react-router-dom";
import { ageOn, fmtDate, fmtShort } from "../game/dates";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, knowledgeOf, marketValue, stars, wageDemand } from "../game/player";
import { useG, useGame } from "../game/store";
import { MAX_ROSTER, transferWindowOpen } from "../game/transfers";
import { Flag, PageHead, Panel, Stars, Stat } from "../components/ui";

export function Transfers() {
  const g = useG();
  const answerBid = useGame((s) => s.answerBid);
  const team = g.teams[g.userTeamId];
  const win = transferWindowOpen(g);
  const bids = g.inbox.filter((m) => m.action?.type === "transferBid" && !m.resolved);
  const listed = team.playerIds.map((id) => g.players[id]).filter((p) => p.transferListed);
  const free = Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && ageOn(p.birth, g.date) >= 18 && knowledgeOf(g, p) >= 25)
    .sort((a, b) => computeCA(b) - computeCA(a)).slice(0, 12);
  const news = g.inbox.filter((m) => m.kind === "news" || (m.kind === "transfer" && !m.action)).slice(0, 10);
  const wageBill = team.playerIds.reduce((s, id) => s + (g.players[id].contract?.wage ?? 0), 0);
  return (
    <>
      <PageHead title="Transfer" sub="Tawaran masuk, pemain dijual, agen bebas, dan berita bursa" />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Jendela transfer" v={win.open ? "Terbuka" : "Terkunci"} d={win.reason?.replace(/\d{4}-\d\d-\d\d/, fmtDate) ?? "Transfer bisa diproses"} />
        <Stat k="Ukuran roster" v={`${team.playerIds.length}/${MAX_ROSTER}`} d="Minimal 6 termasuk cadangan" />
        <Stat k="Saldo" v={money(team.balance)} />
        <Stat k="Total gaji pemain" v={money(wageBill)} d="per tahun" />
      </div>
      <div className="grid g2">
        <Panel title={`Tawaran masuk (${bids.length})`} tight>
          {bids.length === 0 && <div className="empty">Belum ada tawaran untuk pemainmu.</div>}
          {bids.map((m) => {
            const p = g.players[m.action!.playerId!];
            const b = g.teams[m.action!.fromTeamId!];
            return (
              <div key={m.id} className="list-item">
                <div className="grow"><b>{b.short}</b> menawar <Link to={`/player/${p.id}`}><b>{p.handle}</b></Link><div className="faint" style={{ fontSize: 13 }}>{money(m.action!.fee!)} · nilai {money(marketValue(p, g.date))} · {fmtShort(m.date)}</div></div>
                <button className="btn sm primary" onClick={() => answerBid(m.id, true)}>Terima</button>
                <button className="btn sm" onClick={() => answerBid(m.id, false)}>Tolak</button>
              </div>
            );
          })}
        </Panel>
        <Panel title="Pemain yang kamu jual" tight>
          {listed.length === 0 && <div className="empty">Tidak ada. Tandai "Daftar jual" di profil pemain untuk menarik tawaran.</div>}
          {listed.map((p) => (
            <div key={p.id} className="list-item"><Link to={`/player/${p.id}`} className="grow"><b>{p.handle}</b></Link><span className="mono">{money(marketValue(p, g.date))}</span></div>
          ))}
        </Panel>
        <Panel title="Agen bebas & talenta tanpa kontrak (yang sudah dipantau)" tight>
          <table className="t">
            <thead><tr><th>Pemain</th><th>Neg.</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th className="num">Minta gaji</th></tr></thead>
            <tbody>
              {free.map((p) => (
                <tr key={p.id}><td><Link to={`/player/${p.id}`}><b>{p.handle}</b></Link></td><td><Flag code={p.nationality} /></td><td className="num">{ageOn(p.birth, g.date)}</td><td className="muted">{CLASS_LABEL[p.cls]}</td><td><Stars n={stars(computeCA(p))} /></td><td className="num mono">{money(wageDemand(p, g.date, team.reputation, wageMarket(team)))}</td></tr>
              ))}
            </tbody>
          </table>
          {free.length === 0 && <div className="empty">Belum ada yang cukup dipantau scout.</div>}
        </Panel>
        <Panel title="Berita bursa" tight>
          {news.length === 0 && <div className="empty">Belum ada.</div>}
          {news.map((m) => <div key={m.id} className="list-item"><span className="grow">{m.subject}</span><span className="faint" style={{ fontSize: 13 }}>{fmtShort(m.date)}</span></div>)}
        </Panel>
      </div>
    </>
  );
}
