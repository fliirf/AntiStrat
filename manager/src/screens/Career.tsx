import { useState } from "react";
import { Link } from "react-router-dom";
import { REGION_NAMES } from "../game/data/countries";
import { fmtShort } from "../game/dates";
import { applications, apply, canApply, interview, interviewQuestions, repCeiling, vacancies } from "../game/jobs";
import { useG, useGame } from "../game/store";
import { PageHead, Panel, Stat } from "../components/ui";

const STATUS: Record<string, string> = { menunggu: "badge", wawancara: "badge warn", ditolak: "badge bad", ditawari: "badge good" };

function Interview({ teamId }: { teamId: string }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const qs = interviewQuestions(g, teamId);
  const [ans, setAns] = useState<number[]>([]);
  return (
    <div className="col" style={{ gap: 10, marginTop: 8 }}>
      {qs.map((q, i) => (
        <div key={i}>
          <div style={{ fontWeight: 600 }}>"{q.text}"</div>
          <div className="col" style={{ gap: 4, marginTop: 4 }}>
            {q.answers.map((a, j) => (
              <label key={j} className="row" style={{ gap: 6, fontSize: 13 }}>
                <input type="radio" name={`q${teamId}${i}`} checked={ans[i] === j} onChange={() => { const n = [...ans]; n[i] = j; setAns(n); }} /> {a}
              </label>
            ))}
          </div>
        </div>
      ))}
      <button className="btn primary" disabled={qs.some((_q, i) => ans[i] === undefined)} onClick={() => act((d) => interview(d, teamId, ans), { save: true })}>Selesaikan wawancara</button>
    </div>
  );
}

export function Career() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [region, setRegion] = useState<string>("semua");
  const me = g.unemployed ? null : g.teams[g.userTeamId];
  const vac = vacancies(g).filter((v) => region === "semua" || g.teams[v.teamId]?.region === region).sort((a, b) => (g.teams[b.teamId]?.reputation ?? 0) - (g.teams[a.teamId]?.reputation ?? 0));
  const apps = [...applications(g)].reverse().slice(0, 12);
  const move = g.jobs?.pendingMove ? g.teams[g.jobs.pendingMove] : null;
  return (
    <>
      <PageHead title="Karier" sub={me ? `${g.manager.name} · manajer ${me.name}` : `${g.manager.name} · tanpa klub`} />
      <div className="grid g4">
        <Stat k="Reputasi manajer" v={String(g.manager.reputation)} d="Naik dari hasil dan gelar" />
        <Stat k="Batas klub" v={String(repCeiling(g))} d="Reputasi klub tertinggi yang mau mempertimbangkanmu" />
        <Stat k="Lowongan" v={String(vacancies(g).length)} d="Di semua region" />
        <Stat k="Bergabung" v={me ? fmtShort(g.manager.joined) : "-"} d={me ? me.name : "Menunggu tawaran"} />
      </div>
      {move && <div className="note" style={{ marginTop: 12 }}>Kamu sudah menerima tawaran {move.name} ({REGION_NAMES[move.region]}). Kamu mulai bertugas saat musim baru dimulai.</div>}
      <div className="sp" />
      <div className="grid g-side">
        <Panel title="Lowongan manajer" right={<select value={region} onChange={(e) => setRegion(e.target.value)}><option value="semua">Semua region</option>{Object.entries(REGION_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>} tight>
          {vac.length === 0 && <div className="empty">Belum ada lowongan. Klub memecat pelatihnya setelah rentetan hasil buruk.</div>}
          {vac.map((v) => {
            const t = g.teams[v.teamId];
            if (!t) return null;
            const block = canApply(g, v.teamId);
            return (
              <div key={v.teamId} className="list-item" style={{ padding: "10px 12px" }}>
                <div className="grow">
                  <Link to={`/team/${t.id}`}><b>{t.name}</b></Link> <span className="faint" style={{ fontSize: 12 }}>· {REGION_NAMES[t.region]} · reputasi {t.reputation}</span>
                  <div className="faint" style={{ fontSize: 12 }}>Lowong sejak {fmtShort(v.since)}{v.was ? ` · ${v.was} dipecat` : ""} · {v.why}</div>
                </div>
                <button className="btn sm" disabled={!!block} title={block ?? ""} onClick={() => act((d) => apply(d, v.teamId), { save: true })}>{block === "Lamaran sudah dikirim." ? "Terkirim" : "Lamar"}</button>
              </div>
            );
          })}
          <div className="faint" style={{ fontSize: 12, padding: "8px 12px" }}>Pindah ke region lain berlaku saat musim baru dimulai. Klub dengan reputasi di atas batasmu tidak akan membalas.</div>
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Lamaran & wawancara">
            {apps.length === 0 && <div className="faint">Belum ada lamaran.</div>}
            {apps.map((a, i) => {
              const t = g.teams[a.teamId];
              return (
                <div key={i} style={{ borderTop: i ? "1px solid var(--line)" : undefined, padding: "8px 0" }}>
                  <div className="row between"><b>{t?.name}</b><span className={STATUS[a.status]}>{a.status}</span></div>
                  {a.status === "menunggu" && <div className="faint" style={{ fontSize: 12 }}>Board akan membalas sekitar {fmtShort(a.interviewOn)}.</div>}
                  {a.note && <div className="faint" style={{ fontSize: 12 }}>{a.note}</div>}
                  {a.status === "ditawari" && <Link to="/inbox" style={{ fontSize: 12 }}>Lihat tawaran di inbox</Link>}
                  {a.status === "wawancara" && <Interview teamId={a.teamId} />}
                </div>
              );
            })}
          </Panel>
          <Panel title="Bursa pelatih" tight>
            {(g.jobs?.log ?? []).slice(0, 12).map((l, i) => <div key={i} className="list-item" style={{ fontSize: 13 }}><span className="faint" style={{ width: 52 }}>{fmtShort(l.date)}</span><span className="grow">{l.text}</span></div>)}
            {!(g.jobs?.log ?? []).length && <div className="empty">Belum ada pergantian pelatih.</div>}
          </Panel>
        </div>
      </div>
    </>
  );
}
