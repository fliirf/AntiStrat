import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { academy, academyBanned, academyCandidates, academyImports, academyOpen, academyTeam, closeAcademy, EXC_FEE, OPEN_COST, openAcademy, opensNameProblem, requestOpensException, academyPlayers, capacity, joinAcademy, monthlyCost, promote, releaseFromAcademy, holdTrial, SOURCES, TRIAL_COST, trialBlock, trialPlayers, type TalentSource } from "../game/academy";
import { ageOn } from "../game/dates";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, knowledgeOf, paEstimate, stars } from "../game/player";
import { useG, useGame } from "../game/store";
import type { AgentClass, Player, TrainingFocus } from "../game/types";
import { ACADEMY, academyLevel, infraOf, ITEMS, type AcademyKey } from "../game/infra";
import { ItemDetail, LevelDots } from "../components/Facility";
import { Flag, PageHead, Panel, PlayerLink, Stars, Stat, Tabs } from "../components/ui";
import { LoanModal } from "../components/LoanModal";
import { teamHome } from "../game/subregions";

const FOCUS: Record<TrainingFocus, string> = { umum: "Umum", aim: "Mekanik", utility: "Utility & taktik", komunikasi: "Komunikasi", peran: "Peran", istirahat: "Istirahat" };

export function Academy() {
  const g = useG();
  const act = useGame((s) => s.act);
  const setToast = useGame((s) => s.setToast);
  const [showAll, setShowAll] = useState(false);
  const [loan, setLoan] = useState<Player | null>(null);
  const banned = academyBanned(g);
  const [excName, setExcName] = useState("");
  const [tab, setTab] = useState<"skuad" | "fasilitas" | "bakat" | "turnamen">("skuad");
  const [item, setItem] = useState<AcademyKey>("asrama");
  const side = academyTeam(g);
  const cups = g.comps.filter((c) => c.tier2?.kind === "youth" && c.region === g.region);
  const excBad = excName ? opensNameProblem(g, excName) : null;
  const home = teamHome(g.teams[g.userTeamId]);
  const a = academy(g);
  const squad = academyPlayers(g).sort((x, y) => computeCA(y) - computeCA(x));
  const cands = academyCandidates(g).filter((p) => !a.trial?.ids.includes(p.id)).filter((p) => showAll || knowledgeOf(g, p) >= 15)
    .sort((x, y) => paEstimate(y, knowledgeOf(g, y) * 0.8)[1] - paEstimate(x, knowledgeOf(g, x) * 0.8)[1]).slice(0, 25);
  const run = (fn: Parameters<typeof act>[0]) => act(fn, { save: true });
  const say = (f: (dg: Parameters<Parameters<typeof act>[0]>[0], rng: Parameters<Parameters<typeof act>[0]>[1]) => string) => {
    let msg = "";
    run((dg, rng) => { msg = f(dg, rng); });
    setToast(msg);
  };
  const trial = trialPlayers(g), noTrial = trialBlock(g);
  const row = (p: Player, actions: React.ReactNode) => {
    const k = knowledgeOf(g, p);
    return (
      <tr key={p.id}>
        <td><Flag code={p.nationality} /> <PlayerLink p={p} /></td>
        <td className="num">{ageOn(p.birth, g.date)}</td>
        <td>{CLASS_LABEL[p.cls]}</td>
        <td><Stars n={stars(computeCA(p))} /></td>
        <td><Stars n={0} range={paEstimate(p, k * 0.8)} /></td>
        <td className="faint" style={{ fontSize: 13 }}>{p.club ?? ""}</td>
        <td className="right">{actions}</td>
      </tr>
    );
  };
  if (!academyOpen(g)) return (
    <>
      <PageHead title="Akademi" sub="Klub belum punya akademi. Akademi itu opsional: ada biaya buka dan biaya bulanan." />
      <Panel title="Buka akademi">
        <div className="col" style={{ gap: 10, fontSize: 13 }}>
          <div>Mulai dari yang sederhana: kamar kos, PC bekas tim utama, dan sesi VOD mingguan. Setelah buka, kamu tingkatkan satu per satu. Biaya buka {money(OPEN_COST)}, lalu sekitar {money(8000)} per bulan plus {money(1500)} per pemain.</div>
          <div className="muted">Intake tiap musim mayoritas dari {home}. {banned ? "Di VCT 2027 tim akademi tidak boleh ikut Opens (satu pemilik satu tim VCT); mereka main di Youth & Campus Cup bersama tim youth dan tim kampus, atau dipinjamkan ke klub tier 2." : ""}</div>
          <div><button className="btn primary" onClick={() => say((dg, rng) => openAcademy(dg, rng))}>Buka akademi ({money(OPEN_COST)})</button></div>
        </div>
      </Panel>
    </>
  );
  return (
    <>
      <PageHead title={`${g.teams[g.userTeamId].short} Academy`} sub={banned ? "Pemain muda berlatih di sini, main di Youth & Campus Cup, atau dipinjamkan ke klub tier 2 supaya dapat menit di Opens." : "Pemain muda berlatih dengan staf tim utama dan bermain di Challengers."} />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Pemain" v={`${squad.length}/${capacity(g)}`} d="Tempat ditentukan asrama" />
        <Stat k="Biaya per bulan" v={money(monthlyCost(g))} d="Fasilitas dan uang saku pemain" />
        <Stat k="Prestise" v={`${a.prestige ?? 0}/10`} d="Naik dari hasil Youth & Campus Cup" />
        <Stat k={banned ? "Turnamen musim ini" : "Challengers musim ini"} v={`${a.season.w}-${a.season.l}`} d={a.lastMonth} />
      </div>
      {trial.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Panel title="Hasil seleksi" right={<span className="faint">Putuskan sebelum {fmtDate(a.trial!.until)}</span>} tight>
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th></th><th></th></tr></thead>
              <tbody>{trial.map((p) => row(p, <button className="btn sm primary" onClick={() => say((dg) => joinAcademy(dg, dg.players[p.id]))}>Terima</button>))}</tbody>
            </table></div>
            <div className="row between" style={{ padding: "10px 16px" }}><span className="muted">Yang tidak diterima kembali main di sirkuit terbuka.</span>
              <button className="btn sm" onClick={() => run((dg) => { dg.academy!.trial = undefined; })}>Selesai memilih</button></div>
          </Panel>
        </div>
      )}
      <Tabs tabs={[["skuad", "Skuad"], ["fasilitas", "Fasilitas"], ["bakat", "Pencarian bakat"], ["turnamen", banned ? "Turnamen & Opens" : "Pengaturan"]]} value={tab} onChange={setTab} />
      {tab === "fasilitas" && (
        <div className="grid g-side">
          <div className="ac-items">
            {ACADEMY.map((k) => (
              <button key={k} className={`fp-room ${item === k ? "on" : ""}`} aria-pressed={item === k} onClick={() => setItem(k)}>
                <b>{ITEMS[k].name}</b><LevelDots n={academyLevel(g, k)} of={4} />
                <span>{ITEMS[k].levels[academyLevel(g, k) - 1].name}</span>
                {infraOf(g.teams[g.userTeamId]).projects.some((p) => p.key === k) && <span className="info">Sedang dikerjakan</span>}
              </button>
            ))}
          </div>
          <ItemDetail k={item} />
        </div>
      )}
      {tab === "bakat" && (
        <div className="grid g2" style={{ marginBottom: 14 }}>
          <Panel title="Cari bakat di mana">
            <div className="col" style={{ gap: 10 }}>
              {(Object.keys(SOURCES) as TalentSource[]).map((k) => (
                <label key={k} className="row" style={{ alignItems: "flex-start" }}>
                  <input type="radio" name="source" checked={(a.source ?? "terbuka") === k} onChange={() => run((dg) => { academy(dg).source = k; })} style={{ marginTop: 4 }} />
                  <span><b>{SOURCES[k].label}</b><br /><span className="muted">{SOURCES[k].help}</span></span>
                </label>
              ))}
              <label className="f">Kelas yang diutamakan
                <select value={a.cls ?? ""} onChange={(e) => run((dg) => { academy(dg).cls = (e.target.value || undefined) as AgentClass | undefined; })}>
                  <option value="">Semua kelas</option>
                  {Object.entries(CLASS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
            </div>
          </Panel>
          <Panel title="Gelar seleksi">
            <div className="col" style={{ gap: 12 }}>
              <div>Empat remaja dari {home} datang mencoba. Kamu punya dua minggu untuk memilih siapa yang masuk.</div>
              <div className="muted">Di luar seleksi, tiap awal musim {1 + academyLevel(g, "pencarian")} pemain baru masuk sendiri. Asal dan kelasnya mengikuti pilihan di samping.</div>
              {noTrial && <div className="note">{noTrial}</div>}
              <button className="btn primary" disabled={!!noTrial} onClick={() => say((dg, rng) => holdTrial(dg, rng))}>Gelar seleksi ({money(TRIAL_COST)})</button>
            </div>
          </Panel>
        </div>
      )}
      {tab === "skuad" && <Panel title="Skuad akademi" right={<span className="faint" style={{ fontSize: 13 }}>Lokal {home}: {squad.length - academyImports(g, squad)} · impor {academyImports(g, squad)} (wajib mayoritas lokal, impor maks 2)</span>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th></th><th></th></tr></thead>
          <tbody>{squad.map((p) => row(p, <span className="row" style={{ justifyContent: "flex-end" }}>
            <select aria-label={`Fokus latihan ${p.handle}`} value={p.focus ?? "umum"} onChange={(e) => run((dg) => { dg.players[p.id].focus = e.target.value as TrainingFocus; })}>{Object.entries(FOCUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button className="btn sm primary" onClick={() => say((dg, rng) => promote(dg, rng, dg.players[p.id]))}>Promosikan</button>
            {p.loan ? <span className="badge">dipinjamkan s/d {p.loan.until}</span> : <button className="btn sm" onClick={() => setLoan(p)}>Pinjamkan</button>}
            <button className="btn sm" onClick={() => run((dg) => releaseFromAcademy(dg, dg.players[p.id]))}>Lepas</button>
          </span>))}</tbody>
        </table>
        {!squad.length && <div className="empty">Akademi kosong. Cari pemain di tab Pencarian bakat. Tiap awal musim juga ada pemain baru yang masuk sendiri.</div>}
      </Panel>}
      {tab === "bakat" && <Panel title="Kandidat (tanpa tim, umur ≤ 20)" right={<label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Tampilkan yang belum dipantau scout</label>} tight>
        <table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Kelas</th><th>Kemampuan</th><th>Potensi</th><th>Asal</th><th></th></tr></thead>
          <tbody>{cands.map((p) => row(p, <button className="btn sm" onClick={() => say((dg) => joinAcademy(dg, dg.players[p.id]))}>Rekrut ke akademi</button>))}</tbody>
        </table>
        {!cands.length && <div className="empty">Belum ada kandidat yang dikenal. Kirim scout ke pool Challengers.</div>}
      </Panel>}
      {tab === "turnamen" && banned && (
        <>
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
      {tab === "turnamen" && <div style={{ marginTop: 14 }}><button className="btn sm danger" onClick={() => { if (window.confirm("Tutup akademi? Semua pemain akademi dilepas dan biaya buka tidak kembali.")) say((dg) => closeAcademy(dg)); }}>Tutup akademi</button></div>}
      {loan && <LoanModal p={loan} onClose={() => setLoan(null)} />}
    </>
  );
}
