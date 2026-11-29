import { useState } from "react";
import { seasonNet } from "../game/advance";
import { fmtShort, monthName, toDate } from "../game/dates";
import { money } from "../game/format";
import { useG } from "../game/store";
import { FIN, projectedYear } from "../game/finance";
import { PageHead, Panel, Stat, Tabs } from "../components/ui";

export function Finances() {
  const g = useG();
  const [tab, setTab] = useState<"summary" | "ledger">("summary");
  const team = g.teams[g.userTeamId];
  const from = `${g.season - 1}-12-01`;
  const season = g.ledger.filter((l) => l.date >= from);
  const byCat = new Map<string, number>();
  for (const l of season) byCat.set(l.cat, (byCat.get(l.cat) ?? 0) + l.amount);
  const income = [...byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const spend = [...byCat.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  // monthly net for the chart
  const months = new Map<string, [number, number]>();
  for (const l of season) {
    const k = l.date.slice(0, 7);
    const v = months.get(k) ?? [0, 0];
    if (l.amount > 0) v[0] += l.amount; else v[1] -= l.amount;
    months.set(k, v);
  }
  const mlist = [...months.entries()].sort();
  const max = Math.max(1, ...mlist.flatMap(([, v]) => v));
  const wages = team.playerIds.reduce((s, id) => s + (g.players[id].contract?.wage ?? 0), 0);
  const staffW = team.staffIds.reduce((s, id) => s + g.staff[id].wage, 0);
  const totalIn = income.reduce((s, [, v]) => s + v, 0) || 1;
  const totalOut = -spend.reduce((s, [, v]) => s + v, 0) || 1;
  return (
    <>
      <PageHead title="Keuangan" sub={`Musim ${g.season} (sejak 1 Des ${g.season - 1})`} />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Saldo" v={money(team.balance)} />
        <Stat k="Laba/rugi musim" v={<span className={seasonNet(g) >= 0 ? "good" : "bad"}>{money(seasonNet(g))}</span>} />
        <Stat k="Gaji pemain" v={money(wages)} d="per tahun" />
        <Stat k="Gaji staf" v={money(staffW)} d="per tahun" />
      </div>
      <Tabs tabs={[["summary", "Ringkasan"], ["ledger", "Buku besar"]]} value={tab} onChange={setTab} />
      {tab === "summary" ? (
        <div className="grid g-side">
          <Panel title="Arus kas bulanan">
            {mlist.length === 0 ? <div className="empty">Belum ada transaksi.</div> : (
              <svg width="100%" viewBox={`0 0 ${mlist.length * 60} 180`} style={{ maxHeight: 220 }}>
                {mlist.map(([k, [inc, out]], i) => {
                  const hi = (inc / max) * 140, ho = (out / max) * 140;
                  return (
                    <g key={k} transform={`translate(${i * 60 + 10}, 0)`}>
                      <rect x={0} y={150 - hi} width={18} height={hi} rx={3} fill="var(--good)" opacity={0.85}><title>Masuk {money(inc)}</title></rect>
                      <rect x={20} y={150 - ho} width={18} height={ho} rx={3} fill="var(--bad)" opacity={0.75}><title>Keluar {money(out)}</title></rect>
                      <text x={19} y={168} textAnchor="middle" fontSize={11} fill="var(--muted)">{monthName(toDate(k + "-01").getUTCMonth()).slice(0, 3)}</text>
                    </g>
                  );
                })}
              </svg>
            )}
            <div className="row" style={{ gap: 14, fontSize: 12 }}><span className="row"><i style={{ width: 10, height: 10, background: "var(--good)", borderRadius: 2, display: "inline-block" }} /> Pemasukan</span><span className="row"><i style={{ width: 10, height: 10, background: "var(--bad)", borderRadius: 2, display: "inline-block" }} /> Pengeluaran</span></div>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
            <Panel title="Proyeksi setahun" tight>
              {(() => { const p = projectedYear(g, team); return (<>
                <div className="list-item"><span className="grow">Pemasukan tetap (partner, sponsor, merch)</span><span className="mono good">{money(p.income)}</span></div>
                <div className="list-item"><span className="grow">Gaji, fasilitas, perjalanan</span><span className="mono bad">{money(-p.costs)}</span></div>
                <div className="list-item"><span className="grow"><b>Sebelum hadiah & bonus</b></span><span className={`mono ${p.net >= 0 ? "good" : "bad"}`}><b>{money(p.net)}</b></span></div>
                <div className="faint" style={{ fontSize: 12, padding: "6px 12px" }}>Selisihnya ditutup hadiah turnamen dan bonus performa Riot ({money(FIN.bonusPerCP)} per Championship Point di akhir musim).</div>
              </>); })()}
            </Panel>
            <Panel title="Pemasukan" tight>
              {income.map(([k, v]) => <div key={k} className="list-item"><span className="grow">{k}</span><span className="faint" style={{ fontSize: 12 }}>{Math.round((v / totalIn) * 100)}%</span><span className="mono good">{money(v)}</span></div>)}
              {!income.length && <div className="empty">–</div>}
            </Panel>
            <Panel title="Pengeluaran" tight>
              {spend.map(([k, v]) => <div key={k} className="list-item"><span className="grow">{k}</span><span className="faint" style={{ fontSize: 12 }}>{Math.round((-v / totalOut) * 100)}%</span><span className="mono bad">{money(v)}</span></div>)}
              {!spend.length && <div className="empty">–</div>}
            </Panel>
          </div>
        </div>
      ) : (
        <Panel tight>
          <table className="t">
            <thead><tr><th>Tanggal</th><th>Kategori</th><th>Keterangan</th><th className="num">Jumlah</th></tr></thead>
            <tbody>{[...g.ledger].reverse().slice(0, 200).map((l, i) => <tr key={i}><td className="faint">{fmtShort(l.date)}</td><td>{l.cat}</td><td className="muted">{l.note}</td><td className={`num mono ${l.amount >= 0 ? "good" : "bad"}`}>{money(l.amount)}</td></tr>)}</tbody>
          </table>
          {!g.ledger.length && <div className="empty">Belum ada transaksi. Gaji dibayar tiap Senin, pemasukan tiap tanggal 1.</div>}
        </Panel>
      )}
    </>
  );
}
