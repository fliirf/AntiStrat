import { Link, useNavigate } from "react-router-dom";
import { isRosterLocked } from "../game/calendar";
import { compById, currentComp, lastUserResults, nextUserFixture, standings } from "../game/competition";
import { daysBetween, fmtDate, fmtLong, fmtShort } from "../game/dates";
import { money } from "../game/format";
import { computeCA } from "../game/player";
import { teamChemistry } from "../game/sim";
import { useG } from "../game/store";
import { Crest, Meter, PageHead, Panel, PlayerLink, Stat, TeamLink } from "../components/ui";
import { seasonNet } from "../game/advance";

export function Home() {
  const g = useG();
  const nav = useNavigate();
  const team = g.teams[g.userTeamId];
  const nf = nextUserFixture(g);
  const opp = nf ? g.teams[nf.home === team.id ? nf.away : nf.home] : null;
  const comp = currentComp(g);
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
        <Stat k="Kepercayaan owner" v={`${g.owner.trust}/100`} d={g.owner.personality} />
        <Stat k="Saldo" v={money(team.balance)} d={`Musim ini ${seasonNet(g) >= 0 ? "+" : ""}${money(seasonNet(g))}`} />
      </div>
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Match berikutnya" right={nf && <span className="badge">{compById(g, nf.compId)?.short} · {nf.round}</span>}>
            {nf && opp ? (
              <div className="row between wrap" style={{ gap: 16 }}>
                <div className="row" style={{ gap: 14 }}>
                  <Crest team={g.teams[nf.home]} size="lg" />
                  <div className="col" style={{ gap: 2 }}>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{g.teams[nf.home].name} <span className="muted">vs</span> {g.teams[nf.away].name}</div>
                    <div className="muted">{fmtLong(nf.date)} · Bo{nf.bestOf} · {daysBetween(g.date, nf.date) <= 0 ? "hari ini" : `${daysBetween(g.date, nf.date)} hari lagi`}</div>
                  </div>
                  <Crest team={g.teams[nf.away]} size="lg" />
                </div>
                <div className="row">
                  <Link className="btn" to={`/team/${opp.id}`}>Laporan lawan</Link>
                  {g.pendingMatch === nf.id
                    ? <button className="btn primary" onClick={() => nav(`/match/${nf.id}`)}>Ke ruang match ▶</button>
                    : <Link className="btn" to="/tactics">Atur strategi</Link>}
                </div>
              </div>
            ) : <div className="muted">Tidak ada match terjadwal. Musim berikutnya dimulai setelah 31 Oktober.</div>}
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
            ) : <div className="empty">{comp ? `${comp.name} mulai ${fmtDate(comp.start)}` : "–"}</div>}
          </Panel>
          <Panel title="Pemain">
            <div className="col">
              {team.starters.map((id) => {
                const p = g.players[id];
                return (
                  <div key={id} className="row">
                    <span className="grow"><PlayerLink p={p} /> <span className="faint" style={{ fontSize: 12 }}>{p.primaryRole.toUpperCase()}</span></span>
                    <span className="faint" style={{ fontSize: 11 }}>morale</span><Meter v={p.morale} width={60} />
                  </div>
                );
              })}
            </div>
          </Panel>
          {lock && <div className="note warn">Roster lock {lock.short} aktif sampai {fmtDate(lock.rosterLock![1])}. Transfer tidak bisa diproses.</div>}
        </div>
      </div>
    </>
  );
}
