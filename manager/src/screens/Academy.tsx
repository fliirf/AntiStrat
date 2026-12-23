import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { academy, academyBanned, academyCandidates, academyImports, academyOpen, academyTeam, closeAcademy, EXC_FEE, OPEN_COST, openAcademy, opensNameProblem, requestOpensException, academyPlayers, capacity, joinAcademy, monthlyCost, promote, releaseFromAcademy, upgradeAcademy, upgradeCost } from "../game/academy";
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
  const [excName, setExcName] = useState("");
  const side = academyTeam(g);
  const cups = g.comps.filter((c) => c.tier2?.kind === "youth" && c.region === g.region);
  const excBad = excName ? opensNameProblem(g, excName) : null;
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
        <td className="faint" style={{ fontSize: 13 }}>{p.teamId ? g.teams[p.teamId]?.name : p.club ?? ""}</td>
        <td className="right">{actions}</td>
      </tr>
    );
  };
  if (!academyOpen(g)) return (
    <>
      <PageHead title="Akademi" sub="Klub belum punya akademi. Akademi itu opsional: ada biaya buka dan biaya bulanan." />
      <Panel title="Buka akademi">
        <div className="col" style={{ gap: 10, fontSize: 13 }}>
          <div>Biaya buka {money(OPEN_COST)} (fasilitas, pelatih akademi, scouting lokal), lalu sekitar {money(8000)} per bulan plus {money(1500)} per pemain.</div>
          <div className="muted">Intake tiap musim mayoritas dari {home}. {banned ? "Di VCT 2027 tim akademi tidak boleh ikut Opens (satu pemilik satu tim VCT); mereka main di Youth & Campus Cup bersama tim youth dan tim kampus, atau dipinjamkan ke klub tier 2." : ""}</div>
          <div><button className="btn primary" onClick={() => say((dg, rng) => openAcademy(dg, rng))}>Buka akademi ({money(OPEN_COST)})</button></div>
        </div>
      </Panel>
    </>
  );
  return (
    <>
      <PageHead title={`${g.teams[g.userTeamId].short} Academy`} sub={banned ? "Tim akademi main di Youth & Campus Cup (bukan Opens). Pemain muda berlatih dengan staf tim utama, atau dipinjamkan ke klub tier 2 untuk dapat menit di Opens." : "Pemain muda berlatih dengan staf tim utama dan bermain di Challengers"} right={
        upgradeCost(a.level) ? <button className="btn" onClick={() => say((dg) => upgradeAcademy(dg))}>Upgrade ke level {a.level + 1} ({money(upgradeCost(a.level))})</button> : <span className="badge good">Level maksimum</span>
      } />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Level" v={a.level} d={`perhatian latihan ${Math.round((0.45 + a.level * 0.1) * 100)}% · prestise ${a.prestige ?? 0}/10`} />
        <Stat k="Pemain" v={`${squad.length}/${capacity(g)}`} />
        <Stat k="Biaya bulanan" v={money(monthlyCost(g))} />
        <Stat k={banned ? "Turnamen musim ini" : "Challengers musim ini"} v={`${a.season.w}-${a.season.l}`} d={a.lastMonth} />
      </div>
      <Panel title="Skuad akademi" right={<span className="faint" style={{ fontSize: 13 }}>Lokal {home}: {squad.length - academyImports(g, squad)} · impor {academyImports(g, squad)} (wajib mayoritas lokal, impor maks 2)</span>} tight>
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
      <Panel title="Kandidat (tanpa tim, tim youth, dan kampus, umur ≤ 20)" right={<label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Tampilkan yang belum dipantau scout</label>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th>Asal</th><th></th></tr></thead>
          <tbody>{cands.map((p) => row(p, <button className="btn sm" onClick={() => say((dg) => joinAcademy(dg, dg.players[p.id]))}>Rekrut ke akademi</button>))}</tbody>
        </table>
        {!cands.length && <div className="empty">Belum ada kandidat yang dikenal. Centang pilihan di atas atau kirim scout ke pool Challengers.</div>}
      </Panel>
      {banned && (
        <>
          <div className="sp" />
          <div className="grid g2">
            <Panel title="Youth & Campus Cup">
              <div className="col" style={{ gap: 6, fontSize: 13 }}>
                <div className="muted">Turnamen pihak ketiga untuk tim akademi, tim youth dan tim kampus di {g.region.toUpperCase()}: Februari, Mei, Agustus, dan LAN Oktober. Tim akademi dijalankan pelatih akademi.</div>
                {cups.length ? cups.map((c) => <div key={c.id} className="row" style={{ justifyContent: "space-between" }}>
                  <Link to={`/competitions/${c.id}`}>{c.name}</Link>
                  <span className="faint">{fmtDate(c.start)} · {c.status === "done" ? `juara ${g.teams[c.champion ?? ""]?.name ?? "-"}${side && c.placings?.[side.id] ? `, kita ${c.placings[side.id]}` : ""}` : c.status === "running" ? "berjalan" : "akan datang"}</span>
                </div>) : <div className="empty">Belum ada edisi musim ini.</div>}
              </div>
            </Panel>
            <Panel title="Ikut Opens sebagai tim terpisah">
              <div className="col" style={{ gap: 8, fontSize: 13 }}>
                <div className="muted">Aturan Riot 2027: satu pemilik hanya boleh punya satu tim (Art. 15), kecuali tim Game Changers (Art. 18). Ganti nama saja tidak cukup. Akademi bisa ikut Opens hanya dengan pengecualian Riot (Art. 17): nama dan brand terpisah (Art. 40 dan 43), pelatih sendiri (Art. 116), dan klub tidak boleh mengatur tim itu (Art. 19-20). Biaya legal {money(EXC_FEE)}, keputusan sekitar 2 minggu, tidak dijamin disetujui.</div>
                {side?.opensExcUntil && g.date <= side.opensExcUntil ? <div className="note good">Disetujui: {side.name} boleh ikut Opens sampai {side.opensExcUntil}.</div>
                  : a.exc ? <div className="note">Permohonan atas nama {a.exc.name} sedang diproses, keputusan sekitar {a.exc.decide}.</div>
                  : <>
                    <input value={excName} onChange={(e) => setExcName(e.target.value)} placeholder="Nama tim baru, tanpa brand klub" />
                    {excBad && <div className="note bad">{excBad}</div>}
                    <div><button className="btn" disabled={!excName || !!excBad} onClick={() => say((dg) => requestOpensException(dg, excName))}>Ajukan ke Riot ({money(EXC_FEE)})</button></div>
                  </>}
              </div>
            </Panel>
          </div>
        </>
      )}
      <div className="sp" />
      <div><button className="btn sm danger" onClick={() => { if (window.confirm("Tutup akademi? Semua pemain akademi dilepas dan biaya buka tidak kembali.")) say((dg) => closeAcademy(dg)); }}>Tutup akademi</button></div>
      {loan && <LoanModal p={loan} onClose={() => setLoan(null)} />}
    </>
  );
}
