import { Link, useNavigate } from "react-router-dom";
import { isRosterLocked } from "../game/calendar";
import { compById, currentComp, lastUserResults, nextUserEvent, standings } from "../game/competition";
import { daysBetween, fmtDate, fmtLong, fmtShort } from "../game/dates";
import { money } from "../game/format";
import { computeCA } from "../game/player";
import { teamChemistry } from "../game/sim";
import { useG } from "../game/store";
import { Crest, Meter, PageHead, Panel, PlayerLink, Portrait, Spark, Stat, TeamLink } from "../components/ui";
import { formAvg } from "../game/growth";
import { focusLabel } from "../game/skills";
import type { Fixture, GameState } from "../game/types";

/** Last n results of any team this season, oldest first (W/L). */
function formOf(g: GameState, teamId: string, n = 5): { won: boolean; f: Fixture }[] {
  return g.fixtures.filter((f) => f.result && (f.home === teamId || f.away === teamId)).sort((a, b) => a.date.localeCompare(b.date)).slice(-n)
    .map((f) => ({ won: f.result!.winner === teamId, f }));
}

function FormDots({ g, teamId }: { g: GameState; teamId: string }) {
  const fm = formOf(g, teamId);
  if (!fm.length) return <span className="faint" style={{ fontSize: 12 }}>belum main</span>;
  return <span className="row" style={{ gap: 3 }}>{fm.map(({ won, f }) => <span key={f.id} className={`fdot ${won ? "w" : "l"}`} title={`${won ? "Menang" : "Kalah"} ${f.result!.score.join("-")} · ${f.round}`}>{won ? "M" : "K"}</span>)}</span>;
}

const avgCAof = (g: GameState, ids: string[]) => Math.round(ids.reduce((s, id) => s + computeCA(g.players[id]), 0) / Math.max(1, ids.length));
import { seasonNet } from "../game/advance";

export function Home() {
  const g = useG();
  const nav = useNavigate();
  const team = g.teams[g.userTeamId];
  const comp0 = currentComp(g);
  // a bracket slot waiting for its opponent comes before a later fixture (e.g. the next league stage)
  const ne = nextUserEvent(g);
  const nf = ne.fixture, slot = ne.slot;
  const opp = nf ? g.teams[nf.home === team.id ? nf.away : nf.home] : null;
  const comp = comp0;
  const group = comp?.groups ? (comp.groups.A.includes(team.id) ? "A" : "B") : null;
  const table = comp && group ? standings(g, comp, group) : [];
  const results = lastUserResults(g, 5);
  const players = team.playerIds.map((id) => g.players[id]);
  const issues = players.flatMap((p) => {
    const out: [string, string, string][] = [];
    if (p.injuryUntil && p.injuryUntil > g.date) out.push([p.id, `Cedera sampai ${fmtShort(p.injuryUntil)}`, "bad"]);
    if (p.visaUntil && p.visaUntil > g.date) out.push([p.id, `Menunggu visa sampai ${fmtShort(p.visaUntil)}`, "warn"]);
    if (p.fatigue > 65) out.push([p.id, `Fatigue ${Math.round(p.fatigue)}`, "warn"]);
    if (p.morale < 40) out.push([p.id, `Morale rendah (${Math.round(p.morale)})`, "bad"]);
    if (p.contract && daysBetween(g.date, p.contract.end) < 120) out.push([p.id, `Kontrak habis ${fmtDate(p.contract.end)}`, "warn"]);
    return out;
  });
  const avgCA = Math.round(team.starters.reduce((s, id) => s + computeCA(g.players[id]), 0) / Math.max(1, team.starters.length));
  const lock = isRosterLocked(g.comps, g.date);
  const news = g.inbox.slice(0, 6);
  return (
    <>
      <PageHead title={`Selamat datang, ${g.manager.name}`} sub={fmtLong(g.date)} />
      {g.gameOver && <div className="note bad" style={{ marginBottom: 14 }}>{g.gameOver}</div>}
      {g.unemployed && <div className="note bad" style={{ marginBottom: 14 }}>Kamu sedang tanpa klub sejak {g.unemployed.since}. Tawaran kerja masuk lewat Inbox; waktu tetap berjalan dan tim lamamu dipegang AI.</div>}
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Rata-rata CA starter" v={avgCA} d={`${players.length} pemain di roster`} />
        <Stat k="Chemistry starter" v={Math.round(teamChemistry(g, team.starters))} d="0–100, naik dari scrim & match" />
        <Stat k="Kepercayaan owner" v={`${Math.round(g.owner.trust)}/100`} d={g.owner.personality} />
        <Stat k="Saldo" v={money(team.balance)} d={`Musim ini ${seasonNet(g) >= 0 ? "+" : ""}${money(seasonNet(g))}`} />
      </div>
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Match berikutnya" right={nf ? <span className="badge">{compById(g, nf.compId)?.short} · {nf.round}</span> : slot && <span className="badge">{comp?.short} · {slot.label}</span>}>
            {nf && opp ? (() => {
              const h = g.teams[nf.home], a = g.teams[nf.away];
              const ca = [avgCAof(g, h.starters), avgCAof(g, a.starters)];
              const pct = Math.round(50 + (ca[0] - ca[1]) * 2.5);
              const days = daysBetween(g.date, nf.date);
              return (
                <div className="col" style={{ gap: 12 }}>
                  <div className="versus">
                    <div className="side"><Crest team={h} size="lg" /><div><div className="vname">{h.name}</div><FormDots g={g} teamId={h.id} /></div></div>
                    <div className="mid"><div className="vday">{days <= 0 ? "HARI INI" : `${days} HARI`}</div><div className="faint" style={{ fontSize: 12 }}>{fmtLong(nf.date)} · Bo{nf.bestOf}</div></div>
                    <div className="side right"><div style={{ textAlign: "right" }}><div className="vname">{a.name}</div><FormDots g={g} teamId={a.id} /></div><Crest team={a} size="lg" /></div>
                  </div>
                  <div className="col" style={{ gap: 4 }}>
                    <div className="row between faint" style={{ fontSize: 11 }}><span>Rata-rata CA starter {ca[0]}</span><span>Kekuatan di atas kertas</span><span>{ca[1]}</span></div>
                    <div className="tug"><i style={{ width: `${Math.max(8, Math.min(92, pct))}%` }} /></div>
                  </div>
                  <div className="row" style={{ justifyContent: "flex-end" }}>
                    <Link className="btn" to={`/team/${opp.id}`}>Laporan lawan</Link>
                    {g.pendingMatch === nf.id
                      ? <button className="btn primary" onClick={() => nav(`/match/${nf.id}`)}>Ke ruang match ▶</button>
                      : <Link className="btn" to="/tactics">Atur strategi</Link>}
                  </div>
                </div>
              );
            })() : slot ? (
              <div className="row between wrap" style={{ gap: 12 }}>
                <div className="row" style={{ gap: 14 }}>
                  <Crest team={team} size="lg" />
                  <div className="col" style={{ gap: 2 }}>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{slot.label}</div>
                    <div className="muted">{fmtLong(slot.date)} · lawan: {slot.from} (belum ditentukan)</div>
                  </div>
                </div>
                <Link className="btn" to={`/competitions/${comp!.id}`}>Lihat bracket</Link>
              </div>
            ) : <div className="muted">Tidak ada match terjadwal.</div>}
          </Panel>
          <div className="grid g2">
            <Panel title="Hasil terakhir" tight>
              {results.length === 0 && <div className="empty">Belum ada match.</div>}
              {results.map((f) => {
                const won = f.result!.winner === team.id;
                const o = g.teams[f.home === team.id ? f.away : f.home];
                const sc = f.home === team.id ? f.result!.score : [f.result!.score[1], f.result!.score[0]];
                return (
                  <Link key={f.id} to={`/match/${f.id}`} className="list-item">
                    <span className={`badge ${won ? "good" : "bad"}`}>{won ? "M" : "K"}</span>
                    <span className="grow row"><Crest team={o} size="sm" /> {o.name}</span>
                    <span className="mono">{sc[0]}-{sc[1]}</span>
                    <span className="faint" style={{ fontSize: 12 }}>{fmtShort(f.date)}</span>
                  </Link>
                );
              })}
            </Panel>
            <Panel title="Status skuad" tight>
              {issues.length === 0 && <div className="empty">Semua pemain fit dan siap.</div>}
              {issues.slice(0, 7).map(([pid, text, cls], i) => (
                <div key={i} className="list-item"><PlayerLink p={g.players[pid]} /><span className={`grow right ${cls}`} style={{ fontSize: 13 }}>{text}</span></div>
              ))}
            </Panel>
          </div>
          <Panel title="Berita & pesan terbaru" right={<Link className="btn sm ghost" to="/inbox">Inbox →</Link>} tight>
            {news.map((m) => (
              <Link key={m.id} to="/inbox" state={{ id: m.id }} className="list-item">
                <span className={`dot ${m.read ? "off" : ""}`} />
                <span className="grow ellipsis">{m.subject}</span>
                <span className="faint" style={{ fontSize: 12 }}>{m.from} · {fmtShort(m.date)}</span>
              </Link>
            ))}
          </Panel>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Panel title={comp ? `${comp.name}${group ? ` · Grup ${group}` : ""}` : "Kompetisi"} tight right={comp && <Link className="btn sm ghost" to={`/competitions/${comp.id}`}>Detail →</Link>}>
            {table.length ? (
              <table className="t">
                <thead><tr><th>#</th><th>Tim</th><th className="num">M-K</th><th className="num">Map</th></tr></thead>
                <tbody>
                  {table.map((r, i) => (
                    <tr key={r.teamId} className={r.teamId === team.id ? "me" : ""}>
                      <td className="faint">{i + 1}</td><td><TeamLink team={g.teams[r.teamId]} short /></td>
                      <td className="num mono">{r.w}-{r.l}</td><td className="num mono">{r.mw - r.ml > 0 ? "+" : ""}{r.mw - r.ml}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : comp && comp.format && comp.status !== "upcoming" ? (
              <div className="col">
                {g.fixtures.filter((f) => f.compId === comp.id && (f.home === team.id || f.away === team.id)).sort((a, b) => a.date.localeCompare(b.date)).map((f) => {
                  const o = g.teams[f.home === team.id ? f.away : f.home];
                  const won = f.result ? f.result.winner === team.id : null;
                  const sc = f.result ? (f.home === team.id ? f.result.score : [f.result.score[1], f.result.score[0]]) : null;
                  return (
                    <Link key={f.id} to={`/match/${f.id}`} className="list-item" style={{ fontSize: 13 }}>
                      <span className={`badge ${won === null ? "" : won ? "good" : "bad"}`}>{won === null ? "–" : won ? "M" : "K"}</span>
                      <span className="grow col" style={{ gap: 0 }}><span className="row" style={{ gap: 6 }}><Crest team={o} size="sm" />{o.short}</span><span className="faint" style={{ fontSize: 11 }}>{f.round}</span></span>
                      <span className="mono">{sc ? sc.join("-") : fmtShort(f.date)}</span>
                    </Link>
                  );
                })}
                {comp.placings?.[team.id] && <div className="list-item"><span className="badge accent">Hasil akhir: {comp.placings[team.id]}</span></div>}
                {slot && <div className="list-item faint" style={{ fontSize: 12 }}>Berikutnya: {slot.label} · {fmtShort(slot.date)}</div>}
                {!slot && !comp.placings?.[team.id] && !g.fixtures.some((f) => f.compId === comp.id && !f.result && (f.home === team.id || f.away === team.id)) && g.fixtures.some((f) => f.compId === comp.id && (f.home === team.id || f.away === team.id)) && (
                  <div className="list-item"><span className="badge bad">Tersingkir</span><span className="faint" style={{ fontSize: 12 }}>Peringkat akhir keluar setelah final.</span></div>
                )}
              </div>
            ) : <div className="empty">{comp ? `${comp.name} mulai ${fmtDate(comp.start)}` : "–"}</div>}
          </Panel>
          <Panel title="Starting five" tight right={<Link className="btn sm ghost" to="/roster">Roster →</Link>}>
            {team.starters.map((id) => {
              const p = g.players[id];
              const fa = formAvg(p);
              return (
                <Link key={id} to={`/player/${id}`} className="list-item" style={{ gap: 10 }}>
                  <Portrait p={p} size={34} />
                  <span className="grow col" style={{ gap: 1, minWidth: 0 }}>
                    <span><b>{p.handle}</b> <span className="faint" style={{ fontSize: 11 }}>{p.primaryRole.toUpperCase()} · CA {computeCA(p)}</span></span>
                    <span className="faint" style={{ fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.skillFocus ? focusLabel(p.skillFocus) : p.traits?.map((t) => t.name).slice(0, 2).join(" · ") || "–"}</span>
                  </span>
                  <span className="col" style={{ gap: 3, alignItems: "flex-end" }}>
                    {p.form && p.form.length > 1 ? <Spark values={p.form} w={54} h={14} /> : null}
                    <span className={`mono ${fa === null ? "faint" : fa >= 1.05 ? "good" : fa <= 0.95 ? "bad" : ""}`} style={{ fontSize: 11 }}>{fa === null ? "–" : fa.toFixed(2)}</span>
                  </span>
                  <span className="col" style={{ gap: 4 }}><Meter v={p.morale} width={44} /><Meter v={100 - p.fatigue} width={44} /></span>
                </Link>
              );
            })}
            <div className="faint" style={{ fontSize: 11, padding: "6px 14px" }}>Kolom kanan: morale (atas) dan kebugaran (bawah). Angka form = rating map terakhir, 1.00 rata-rata.</div>
          </Panel>
          {lock && <div className="note warn">Roster lock {lock.short} aktif sampai {fmtDate(lock.rosterLock![1])}. Transfer tidak bisa diproses.</div>}
        </div>
      </div>
    </>
  );
}
