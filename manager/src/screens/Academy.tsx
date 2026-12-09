import { useState } from "react";
import { academy, academyBanned, academyCandidates, academyImports, academyPlayers, capacity, joinAcademy, monthlyCost, promote, releaseFromAcademy, upgradeAcademy, upgradeCost } from "../game/academy";
import { ageOn } from "../game/dates";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, knowledgeOf, paEstimate, stars } from "../game/player";
import { useG, useGame } from "../game/store";
import type { Player } from "../game/types";
import { Flag, PageHead, Panel, PlayerLink, Stars, Stat } from "../components/ui";
import { LoanModal } from "../components/LoanModal";
import { teamHome } from "../game/subregions";

export function Academy() {
  const g = useG();
  const act = useGame((s) => s.act);
  const setToast = useGame((s) => s.setToast);
  const [showAll, setShowAll] = useState(false);
  const [loan, setLoan] = useState<Player | null>(null);
  const banned = academyBanned(g);
  const home = teamHome(g.teams[g.userTeamId]);
  const a = academy(g);
  const squad = academyPlayers(g).sort((x, y) => computeCA(y) - computeCA(x));
  const cands = academyCandidates(g).filter((p) => showAll || knowledgeOf(g, p) >= 15)
    .sort((x, y) => paEstimate(y, knowledgeOf(g, y) * 0.8)[1] - paEstimate(x, knowledgeOf(g, x) * 0.8)[1]).slice(0, 25);
  const run = (fn: Parameters<typeof act>[0]) => act(fn, { save: true });
  const say = (f: (dg: Parameters<Parameters<typeof act>[0]>[0], rng: Parameters<Parameters<typeof act>[0]>[1]) => string) => {
    let msg = "";
    run((dg, rng) => { msg = f(dg, rng); });
    setToast(msg);
  };
  const row = (p: Player, actions: React.ReactNode) => {
    const k = knowledgeOf(g, p);
    return (
      <tr key={p.id}>
        <td><Flag code={p.nationality} /> <PlayerLink p={p} /></td>
        <td className="num">{ageOn(p.birth, g.date)}</td>
        <td>{CLASS_LABEL[p.cls]}</td>
        <td><Stars n={stars(computeCA(p))} /></td>
        <td><Stars n={0} range={paEstimate(p, k * 0.8)} /></td>
        <td className="faint" style={{ fontSize: 12 }}>{p.club ?? ""}</td>
        <td className="right">{actions}</td>
      </tr>
    );
  };
  return (
    <>
      <PageHead title={`${g.teams[g.userTeamId].short} Academy`} sub={banned ? "VCT 2027 tidak mengizinkan roster akademi di event resmi. Pemain muda berlatih dengan staf tim utama, scrim dan main turnamen komunitas, atau dipinjamkan ke klub tier 2 untuk ikut Opens." : "Pemain muda berlatih dengan staf tim utama dan bermain di Challengers"} right={
        upgradeCost(a.level) ? <button className="btn" onClick={() => say((dg) => upgradeAcademy(dg))}>Upgrade ke level {a.level + 1} ({money(upgradeCost(a.level))})</button> : <span className="badge good">Level maksimum</span>
      } />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Level" v={a.level} d={`perhatian latihan ${Math.round((0.45 + a.level * 0.1) * 100)}%`} />
        <Stat k="Pemain" v={`${squad.length}/${capacity(g)}`} />
        <Stat k="Biaya bulanan" v={money(monthlyCost(g))} />
        <Stat k={banned ? "Scrim & turnamen komunitas" : "Challengers musim ini"} v={`${a.season.w}-${a.season.l}`} d={a.lastMonth} />
      </div>
      <Panel title="Skuad akademi" right={<span className="faint" style={{ fontSize: 12 }}>Lokal {home}: {squad.length - academyImports(g, squad)} · impor {academyImports(g, squad)} (wajib mayoritas lokal, impor maks 2)</span>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th></th><th></th></tr></thead>
          <tbody>{squad.map((p) => row(p, <span className="row" style={{ justifyContent: "flex-end" }}>
            <button className="btn sm primary" onClick={() => say((dg, rng) => promote(dg, rng, dg.players[p.id]))}>Promosikan</button>
            {p.loan ? <span className="badge">dipinjamkan s/d {p.loan.until}</span> : <button className="btn sm" onClick={() => setLoan(p)}>Pinjamkan</button>}
            <button className="btn sm" onClick={() => run((dg) => releaseFromAcademy(dg, dg.players[p.id]))}>Lepas</button>
          </span>))}</tbody>
        </table>
        {!squad.length && <div className="empty">Akademi kosong. Rekrut remaja di bawah, dan tiap musim baru ada intake otomatis.</div>}
      </Panel>
      <div className="sp" />
      <Panel title="Kandidat (tanpa tim, umur ≤ 20)" right={<label className="row" style={{ fontSize: 12 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Tampilkan yang belum dipantau scout</label>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th>Asal</th><th></th></tr></thead>
          <tbody>{cands.map((p) => row(p, <button className="btn sm" onClick={() => say((dg) => joinAcademy(dg, dg.players[p.id]))}>Rekrut ke akademi</button>))}</tbody>
        </table>
        {!cands.length && <div className="empty">Belum ada kandidat yang dikenal. Kirim scout ke pool Challengers.</div>}
      </Panel>
      {loan && <LoanModal p={loan} onClose={() => setLoan(null)} />}
    </>
  );
}
