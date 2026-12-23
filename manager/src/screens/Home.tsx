import { Link, useNavigate } from "react-router-dom";
import { seasonNet } from "../game/advance";
import { isRosterLocked } from "../game/calendar";
import { isFounder } from "../game/career";
import { compById, currentComp, lastUserResults, nextUserEvent, standings } from "../game/competition";
import { dayName, daysBetween, fmtDate, fmtLong, fmtShort, monthName, toDate, weekday } from "../game/dates";
import { money } from "../game/format";
import { formAvg } from "../game/growth";
import { expectedWin, trustShown } from "../game/owner";
import { computeCA } from "../game/player";
import { focusLabel } from "../game/skills";
import { teamChemistry } from "../game/sim";
import { useG } from "../game/store";
import type { Competition, Fixture, GameState } from "../game/types";
import { duelColors } from "../components/clubColor";
import { monthlyNet, nextChance, seasonSteps, todos, week } from "../components/home";
import { GuidePanel, PhasePanel } from "../components/PhasePanel";
import { Icon } from "../components/icons";
import { MatchPoster } from "../components/MatchPoster";
import { Bar, Crest, Meter, Panel, Portrait, Spark, TeamLink } from "../components/ui";

const ROLE: Record<string, string> = { entry: "Entry", lurk: "Lurker", anchor: "Anchor", support: "Support", igl: "IGL", flex: "Flex" };
const inDays = (n: number) => (n <= 0 ? "Hari ini" : n === 1 ? "Besok" : `${n} hari lagi`);

export function Home() {
  const g = useG();
  return (
    <>
      {g.gameOver && <div className="note bad" style={{ marginBottom: 14 }}>{g.gameOver}</div>}
      {g.unemployed && <div className="note bad" style={{ marginBottom: 14 }}>Kamu tanpa klub sejak {fmtDate(g.unemployed.since)}. Tawaran kerja masuk lewat Inbox. Waktu tetap berjalan dan tim lamamu dipegang AI. <Link to="/career" style={{ textDecoration: "underline" }}>Lihat lowongan</Link></div>}
      <div className="home">
        <div className="col">
          <Hero g={g} />
          <GuidePanel />
          <WeekPanel g={g} />
          <FivePanel g={g} />
        </div>
        <div className="col">
          <TodoPanel g={g} />
          <PhasePanel />
          <CompPanel g={g} />
          <NewsPanel g={g} />
        </div>
        <div className="wide"><SeasonPanel g={g} /></div>
        <div className="grid g2 wide">
          <OwnerPanel g={g} />
          <MoneyPanel g={g} />
        </div>
      </div>
    </>
  );
}

function Hero({ g }: { g: GameState }) {
  const nav = useNavigate();
  const team = g.teams[g.userTeamId];
  const { fixture: nf, slot } = nextUserEvent(g);
  if (nf) {
    const h = g.teams[nf.home], a = g.teams[nf.away];
    const opp = h.id === team.id ? a : h;
    const mine = Math.round(expectedWin(g, team, opp) * 100);
    const homePct = h.id === team.id ? mine : 100 - mine;
    const colors = duelColors(h, a);
    return (
      <MatchPoster g={g} f={nf}>
        <div className="when"><b>{inDays(daysBetween(g.date, nf.date))}</b><span>{fmtLong(nf.date)}</span><br /><span>{compById(g, nf.compId)?.short} · {nf.round} · Bo{nf.bestOf}</span></div>
        <div title="Dihitung dari CA kelima starter. Form, map, dan strategi belum masuk hitungan.">
          <div className="row between muted" style={{ fontSize: 14, marginBottom: 5 }}><span>{h.short} {homePct}%</span><span>Peluang di atas kertas</span><span>{100 - homePct}% {a.short}</span></div>
          <div className="duel"><i style={{ width: `${homePct}%`, background: colors[0].bg }} /><i style={{ flex: 1, background: colors[1].bg }} /></div>
        </div>
        <div className="row wrap">
          <Link className="btn" to="/tactics">Atur strategi</Link>
          <button className="btn primary" onClick={() => nav(`/match/${nf.id}`)}>{g.pendingMatch === nf.id ? "Ke match" : "Persiapan match"}</button>
        </div>
      </MatchPoster>
    );
  }
  const cur = currentComp(g);
  const running = cur && cur.start <= g.date && cur.status !== "done" ? cur : null;
  const played = !!running && g.fixtures.some((f) => f.compId === running.id && (f.home === team.id || f.away === team.id));
  const chance = nextChance(g);
  return (
    <div className="poster solo">
      <div className="ghost-name" aria-hidden="true">{team.short}</div>
      <div className="poster-side">
        {slot ? (
          <><h2>{slot.label}, {inDays(daysBetween(g.date, slot.date)).toLowerCase()}</h2><div>Lawan belum ditentukan: {slot.from}. Dimainkan {fmtLong(slot.date)}.</div></>
        ) : (
          <><h2>{chance ? `${daysBetween(g.date, chance.date)} hari menuju ${chance.name}` : "Musim kompetisi sudah selesai"}</h2>
            <div>{running ? `${team.name} ${played ? "sudah tersingkir dari" : "tidak ikut"} ${running.name} yang berjalan sampai ${fmtShort(running.end)}. ` : ""}{chance ? `${chance.name} mulai ${fmtLong(chance.date)}. Belum ada match di kalender, jadi ini waktunya latihan dan membenahi skuad.` : "Pakai jeda ini untuk kontrak, transfer, dan rencana musim depan."}</div></>
        )}
        <div className="row wrap">
          {slot && <Link className="btn primary" to={`/competitions/${slot.compId}`}>Lihat bracket</Link>}
          <Link className={`btn ${slot ? "" : "primary"}`} to="/training">Atur latihan</Link>
          <Link className="btn" to="/scouting">Cari pemain</Link>
        </div>
      </div>
    </div>
  );
}

function TodoPanel({ g }: { g: GameState }) {
  const list = todos(g);
  const lock = isRosterLocked(g.comps, g.date);
  const shown = list.slice(0, 7);
  return (
    <Panel title="Perlu keputusanmu" right={list.length > 0 && <span className="muted">{list.length}</span>} tight>
      {shown.map((t) => (
        <Link key={t.key} to={t.to} state={t.state} className="todo">
          <span className={t.tone} style={{ gridRow: "span 2" }}><Icon name={t.icon} size={20} /></span>
          <b className="ellipsis" title={t.title}>{t.title}</b><span className="sub">{t.sub}</span>
          <span className="go"><Icon name="arrow" size={16} /></span>
        </Link>
      ))}
      {list.length > shown.length && <div className="faint" style={{ padding: "8px 16px" }}>Dan {list.length - shown.length} hal lain di Agenda, Inbox, dan Roster.</div>}
      {!list.length && <div className="empty">Tidak ada yang mendesak. Tekan Lanjut untuk memajukan waktu.</div>}
      {lock && <div className="note warn" style={{ borderRadius: 0 }}>Roster lock {lock.short} sampai {fmtDate(lock.rosterLock![1])}. Transfer belum bisa diproses.</div>}
    </Panel>
  );
}

function WeekPanel({ g }: { g: GameState }) {
  return (
    <Panel title="Tujuh hari ke depan" right={<Link className="btn sm ghost" to="/training">Ubah latihan</Link>} tight>
      <div className="week">
        {week(g).map(({ date, match, sessions }, i) => {
          const opp = match && g.teams[match.home === g.userTeamId ? match.away : match.home];
          return (
            <div key={date} className={match ? "match" : i === 0 ? "today" : ""}>
              <b>{i === 0 ? "Hari ini" : `${dayName(weekday(date))} ${toDate(date).getUTCDate()}`}</b>
              {match ? <Link to={`/match/${match.id}`}>vs {opp!.short}<br />{compById(g, match.compId)?.short}</Link> : sessions.map((s) => <span key={s}>{s}</span>)}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function FivePanel({ g }: { g: GameState }) {
  const team = g.teams[g.userTeamId];
  return (
    <Panel title="Starting five" right={<><span className="muted">Chemistry {Math.round(teamChemistry(g, team.starters))}</span><Link className="btn sm ghost" to="/roster">Roster</Link></>} tight>
      <table className="t five">
        <thead><tr><th>Pemain</th><th className="num">CA</th><th className="num" title="Rating map terakhir, 1.00 rata-rata">Form</th><th className="hide-sm" /><th>Morale</th><th>Kebugaran</th></tr></thead>
        <tbody>
          {team.starters.map((id) => {
            const p = g.players[id];
            const fa = formAvg(p);
            return (
              <tr key={id}>
                <td><Link to={`/player/${id}`} className="name"><Portrait p={p} size={38} /><span style={{ minWidth: 0 }}><b>{p.handle}</b><span className="sub ellipsis">{ROLE[p.primaryRole]}{p.skillFocus ? ` · ${focusLabel(p.skillFocus)}` : ""}</span></span></Link></td>
                <td className="num mono">{computeCA(p)}</td>
                <td className={`num mono ${fa === null ? "faint" : fa >= 1.05 ? "good" : fa <= 0.95 ? "bad" : ""}`}>{fa === null ? "–" : fa.toFixed(2)}</td>
                <td className="hide-sm">{p.form && p.form.length > 1 && <Spark values={p.form} w={72} h={20} />}</td>
                <td title={`${Math.round(p.morale)}/100`}><Meter v={p.morale} width={64} /></td>
                <td title={`${Math.round(100 - p.fatigue)}/100`}><Meter v={100 - p.fatigue} width={64} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!team.starters.length && <div className="empty">Belum ada starter. Pilih lima pemain di Roster.</div>}
    </Panel>
  );
}

function ResultRow({ g, f, round }: { g: GameState; f: Fixture; round?: boolean }) {
  const me = g.userTeamId;
  const o = g.teams[f.home === me ? f.away : f.home];
  const won = f.result ? f.result.winner === me : null;
  const sc = f.result && (f.home === me ? f.result.score : [f.result.score[1], f.result.score[0]]);
  return (
    <Link to={`/match/${f.id}`} className="list-item">
      <span className={`badge ${won === null ? "" : won ? "good" : "bad"}`} style={{ width: 24 }} title={won === null ? "Belum dimainkan" : won ? "Menang" : "Kalah"}>{won === null ? "–" : won ? "M" : "K"}</span>
      <Crest team={o} size="sm" />
      <span className="grow"><span className="ellipsis" style={{ display: "block" }}>{o.name}</span><span className="faint" style={{ fontSize: 13.5 }}>{round ? f.round : `${compById(g, f.compId)?.short} · ${fmtShort(f.date)}`}</span></span>
      <span className="mono">{sc ? sc.join("-") : fmtShort(f.date)}</span>
    </Link>
  );
}

/** Group table, the club's bracket path, or recent results when the club is not in the running event. */
function CompPanel({ g }: { g: GameState }) {
  const me = g.userTeamId;
  const comp: Competition | undefined = currentComp(g);
  const group = comp?.groups ? (comp.groups.A.includes(me) ? "A" : comp.groups.B.includes(me) ? "B" : null) : null;
  const path = comp ? g.fixtures.filter((f) => f.compId === comp.id && (f.home === me || f.away === me)).sort((a, b) => a.date.localeCompare(b.date)) : [];
  if (comp && group) return (
    <Panel title={`${comp.short}, Grup ${group}`} right={<Link className="btn sm ghost" to={`/competitions/${comp.id}`}>Detail</Link>} tight>
      <table className="t">
        <thead><tr><th>#</th><th>Tim</th><th className="num">M-K</th><th className="num">Map</th></tr></thead>
        <tbody>
          {standings(g, comp, group).map((r, i) => (
            <tr key={r.teamId} className={r.teamId === me ? "me" : ""}>
              <td className="faint">{i + 1}</td><td><TeamLink team={g.teams[r.teamId]} short /></td>
              <td className="num mono">{r.w}-{r.l}</td><td className="num mono">{r.mw - r.ml > 0 ? "+" : ""}{r.mw - r.ml}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
  if (comp && path.length) {
    const place = comp.placings?.[me];
    return (
      <Panel title={`Jalan di ${comp.short}`} right={<Link className="btn sm ghost" to={`/competitions/${comp.id}`}>Bracket</Link>} tight>
        {path.slice(-6).map((f) => <ResultRow key={f.id} g={g} f={f} round />)}
        {place && <div className="list-item"><b>Hasil akhir: {place}</b></div>}
      </Panel>
    );
  }
  const results = lastUserResults(g, 5);
  return (
    <Panel title="Hasil terakhir" right={<Link className="btn sm ghost" to="/schedule">Jadwal</Link>} tight>
      {results.map((f) => <ResultRow key={f.id} g={g} f={f} />)}
      {!results.length && <div className="empty">Belum ada match musim ini.</div>}
    </Panel>
  );
}

function SeasonPanel({ g }: { g: GameState }) {
  const steps = seasonSteps(g);
  if (!steps.length) return null;
  return (
    <Panel title={`Musim ${g.season}`} right={<Link className="btn sm ghost" to="/schedule">Kalender</Link>} tight>
      <div className="season">
        {steps.map(({ c, state, when, note }) => <Link key={c.id} to={`/competitions/${c.id}`} className={state}><b>{c.tier2 && c.tier2.cycle ? `Opens: ${c.short}` : c.short}</b><span>{when}</span><span style={state === "next" ? undefined : { color: "var(--text)" }}>{note}</span></Link>)}
      </div>
    </Panel>
  );
}

function OwnerPanel({ g }: { g: GameState }) {
  const t = trustShown(g);
  const tone = { berjalan: "", tercapai: "good", gagal: "bad" } as const;
  return (
    <Panel title="Owner" right={<Link className="btn sm ghost" to="/club">Detail</Link>} tight>
      <div className="col" style={{ padding: "12px 16px" }}>
        <div className="row between"><span className="muted">Kepercayaan</span><span className="mono">{t}/100</span></div>
        <Bar v={t} color={t >= 60 ? "var(--good)" : t >= 35 ? "var(--warn)" : "var(--bad)"} />
        <span className="faint">{g.owner.personality}.{isFounder(g) ? "" : " Di bawah 20 pada akhir musim, kamu dipecat."}</span>
      </div>
      {g.owner.targets.map((x) => <div key={x.key} className="list-item"><span className="grow">{x.label}<span className="faint"> · {x.level}</span></span><span className={`badge ${tone[x.status]}`}>{x.status}</span></div>)}
    </Panel>
  );
}

function MoneyPanel({ g }: { g: GameState }) {
  const team = g.teams[g.userTeamId];
  const net = seasonNet(g);
  const months = monthlyNet(g);
  const up = Math.max(1, ...months.map(([, v]) => v)), down = Math.max(1, ...months.map(([, v]) => -v));
  const H = 84, base = (up / (up + down)) * H;
  return (
    <Panel title="Keuangan" right={<Link className="btn sm ghost" to="/finances">Detail</Link>}>
      <div className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stat" style={{ padding: 0 }}><div className="k">Saldo</div><div className={`v ${team.balance < 0 ? "bad" : ""}`}>{money(team.balance)}</div></div>
        <div className="stat right" style={{ padding: 0 }}><div className="k">Laba/rugi musim ini</div><div className={`v ${net < 0 ? "bad" : "good"}`}>{net > 0 ? "+" : ""}{money(net)}</div></div>
      </div>
      {months.length > 0 && (
        <div className="row" style={{ gap: 6, marginTop: 16, alignItems: "stretch" }}>
          {months.map(([m, v]) => (
            <div key={m} className="grow center faint" style={{ fontSize: 13 }} title={`${monthName(Number(m.slice(5)) - 1)}: ${money(v)}`}>
              <div style={{ position: "relative", height: H }}>
                <i style={{ position: "absolute", left: "12%", right: "12%", borderRadius: 1, background: v >= 0 ? "var(--good)" : "var(--bad)", height: Math.max(2, (Math.abs(v) / (up + down)) * H), top: v >= 0 ? base - Math.max(2, (v / (up + down)) * H) : base }} />
                <i style={{ position: "absolute", left: 0, right: 0, top: base, borderTop: "1px solid var(--line-2)" }} />
              </div>
              {monthName(Number(m.slice(5)) - 1).slice(0, 3)}
            </div>
          ))}
        </div>
      )}
      <div className="faint" style={{ marginTop: 8 }}>Selisih pemasukan dan pengeluaran per bulan.</div>
    </Panel>
  );
}

function NewsPanel({ g }: { g: GameState }) {
  return (
    <Panel title="Pesan terbaru" right={<Link className="btn sm ghost" to="/inbox">Inbox</Link>} tight>
      {g.inbox.slice(0, 5).map((m) => (
        <Link key={m.id} to="/inbox" state={{ id: m.id }} className="list-item" style={{ alignItems: "flex-start" }}>
          <span className={`dot ${m.read ? "off" : ""}`} />
          <span className="grow"><span className="ellipsis" style={{ display: "block", fontWeight: m.read ? 400 : 650 }}>{m.subject}</span><span className="faint" style={{ fontSize: 13.5 }}>{m.from} · {fmtShort(m.date)}</span></span>
        </Link>
      ))}
      {!g.inbox.length && <div className="empty">Inbox kosong.</div>}
    </Panel>
  );
}
