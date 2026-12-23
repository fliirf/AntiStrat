import { enrichSeries } from "../game/boxscore";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { compById } from "../game/competition";
import { fmtLong } from "../game/dates";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { computeCA } from "../game/player";
import { Rng } from "../game/rng";
import { lineupIssues } from "../game/rules";
import {
  aiVetoChoice, lineupFor, mapStrength, modifiers, simulateSeriesLocal, teamChemistry, VETO_ORDER,
} from "../game/sim";
import { cardLabel, verdict } from "../game/gameplan";
import { useG, useGame } from "../game/store";
import { repairComps } from "../game/tactics";
import type { Fixture, GameState, MapPlay, SeriesResult, Team, VetoStep } from "../game/types";
import { Crest, PageHead, Panel } from "../components/ui";
import { MatchPoster } from "../components/MatchPoster";
import { StyleMatchup } from "../components/StyleMatchup";
import { RoundReplay } from "../components/RoundReplay";
import { applyPrep, PREP_FOCUS } from "../game/prep";
import { giveTalk, oppReport, reactionLabel, talkContext, TONES } from "../game/talks";
import { agentMap, HOW, nameMap, photoMap, Timeline } from "../components/matchbits";
import { HeartChart } from "../components/Vitals";
import { BenchLive } from "./BenchLive";

export function MatchDay() {
  const { id } = useParams();
  const g = useG();
  const f = g.fixtures.find((x) => x.id === id);
  if (!f) return <div className="empty">Match tidak ditemukan.</div>;
  const report = g.reports[f.id];
  if (f.result) return <Result g={g} f={f} res={report} />;
  if (g.pendingMatch === f.id) return <PreMatch g={g} f={f} />;
  return <Preview g={g} f={f} />;
}

function Header({ g, f, score, full }: { g: GameState; f: Fixture; score?: [number, number]; full?: boolean }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <MatchPoster g={g} f={f} score={score} compact={!full} />
      <div className="muted" style={{ marginTop: 8 }}>{compById(g, f.compId)?.name} · {f.round} · Bo{f.bestOf}</div>
    </div>
  );
}

function Preview({ g, f }: { g: GameState; f: Fixture }) {
  const act = useGame((s) => s.act);
  const mine = f.home === g.userTeamId || f.away === g.userTeamId;
  if (!mine) return (
    <>
      <PageHead title="Pratinjau match" sub={fmtLong(f.date)} />
      <Header g={g} f={f} />
      <div className="note">Match ini belum dimainkan.</div>
    </>
  );
  const me = g.teams[g.userTeamId], opp = g.teams[f.home === me.id ? f.away : f.home];
  const days = Math.round((new Date(`${f.date}T00:00:00Z`).getTime() - new Date(`${g.date}T00:00:00Z`).getTime()) / 864e5);
  const issues = lineupIssues(g, me, me.starters, f.compId);
  const chosen = g.prep?.fixture === f.id ? g.prep.focus : undefined;
  return (
    <>
      <PageHead title={days <= 1 ? "Persiapan match (H-1)" : `Pratinjau match (H-${days})`} sub={fmtLong(f.date)} />
      <Header g={g} f={f} />
      <div className="grid g2">
        <OppReportPanel g={g} me={me} opp={opp} />
        <Panel title="Starter kita" tight right={<Link className="btn sm" to="/roster">Atur roster</Link>}>
          <table className="t">
            <thead><tr><th>Pemain</th><th className="num">CA</th><th className="num">Morale</th><th className="num">Fatigue</th></tr></thead>
            <tbody>
              {me.starters.map((id) => { const p = g.players[id]; return (
                <tr key={id}><td><Link to={`/player/${id}`}>{p.handle}</Link> <span className="faint" style={{ fontSize: 13 }}>{p.cls}{p.primaryRole === "igl" ? " · IGL" : ""}</span></td>
                  <td className="num">{computeCA(p)}</td><td className="num">{Math.round(p.morale)}</td><td className={`num ${p.fatigue > 65 ? "bad" : ""}`}>{Math.round(p.fatigue)}</td></tr>
              ); })}
            </tbody>
          </table>
          {issues.length > 0 && <div className="panel-b">{issues.map((x, i) => <div key={i} className="bad" style={{ fontSize: 13 }}>• {x}</div>)}</div>}
        </Panel>
      </div>
      <div className="sp" />
      <Panel title="Sesi terakhir sebelum match" right={<span className="faint" style={{ fontSize: 13 }}>Pilih satu</span>}>
        <div className="col" style={{ gap: 6, alignItems: "stretch" }}>
          {PREP_FOCUS.map((x) => (
            <button key={x.key} className={`btn ${chosen === x.key ? "primary" : ""}`} disabled={!!chosen} style={{ justifyContent: "space-between" }}
              onClick={() => act((d) => applyPrep(d, d.fixtures.find((y) => y.id === f.id)!, x.key), { save: true })}>
              <b>{x.label}</b><span className="faint" style={{ fontSize: 13 }}>{x.help}</span>
            </button>
          ))}
        </div>
      </Panel>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <Link className="btn" to="/tactics">Taktik & game plan</Link>
        <Link className="btn" to="/training">Jadwal latihan</Link>
        <span className="faint" style={{ fontSize: 13 }}>Tekan Lanjut kalau sudah siap.</span>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ pre-match

function PreMatch({ g, f }: { g: GameState; f: Fixture }) {
  const act = useGame((s) => s.act);
  const finishMatch = useGame((s) => s.finishMatch);
  const nav = useNavigate();
  const us: 0 | 1 = f.home === g.userTeamId ? 0 : 1;
  const teams: [Team, Team] = [g.teams[f.home], g.teams[f.away]];
  const me = teams[us], opp = teams[1 - us];
  const [step, setStep] = useState<"lineup" | "veto" | "play">("lineup");
  const [veto, setVeto] = useState<VetoStep[]>([]);
  const [res, setRes] = useState<SeriesResult | null>(null);
  const [manager, setManager] = useState(false);
  const order = VETO_ORDER[f.bestOf];
  const remaining = MAP_POOL.filter((m) => !veto.some((v) => v.map === m));
  const vetoDone = veto.length > order.length;
  const issues = lineupIssues(g, me, me.starters, f.compId);

  // AI makes its veto moves
  useEffect(() => {
    if (step !== "veto" || vetoDone) return;
    const i = veto.length;
    if (i === order.length) { setVeto([...veto, { team: null, action: "decider", map: remaining[0] }]); return; }
    const t = (i % 2) as 0 | 1;
    if (t !== us) {
      const m = aiVetoChoice(g, teams[t], teams[1 - t], remaining, order[i]);
      const timer = setTimeout(() => setVeto((v) => [...v, { team: t, action: order[i], map: m }]), 450);
      return () => clearTimeout(timer);
    }
  }, [step, veto, vetoDone, order, remaining, us, g, teams]);

  const myTurn = step === "veto" && !vetoDone && veto.length < order.length && veto.length % 2 === us;
  const pick = (m: string) => { if (myTurn && remaining.includes(m)) setVeto([...veto, { team: us, action: order[veto.length], map: m }]); };

  const play = () => {
    const lineups: [string[], string[]] = [lineupFor(g, teams[0]), lineupFor(g, teams[1])];
    setRes(simulateSeriesLocal(g, new Rng(g.rngSeed ^ 0x5bd1e995), teams[0], teams[1], f.bestOf, veto, lineups, /^(masters|champions)/.test(f.compId)));
  };

  if (manager) return <BenchLive g={g} f={f} veto={veto} onDone={(r) => { finishMatch(f.id, r); nav(`/match/${f.id}`); }} />;
  if (res) return <Live g={g} f={f} res={res} onDone={() => { finishMatch(f.id, res); nav(`/match/${f.id}`); }} />;

  const vetoMaps = veto.filter((v) => v.action !== "ban").map((v) => v.map);
  return (
    <>
      <PageHead title="Hari pertandingan" sub={fmtLong(f.date)}  />
      <Header g={g} f={f} />
      <div className="row" style={{ marginBottom: 14, gap: 6 }}>
        {(["lineup", "veto", "play"] as const).map((s, i) => <span key={s} className={`badge ${step === s ? "accent" : ""}`}>{i + 1}. {s === "lineup" ? "Lineup" : s === "veto" ? "Pick-ban" : "Main"}</span>)}
      </div>
      {step === "lineup" && (
        <div className="grid g-side">
          <Panel title="Starting lineup" tight>
            <table className="t">
              <thead><tr><th>Slot</th><th>Pemain</th><th className="num">CA</th><th className="num">Morale</th><th className="num">Kebugaran</th></tr></thead>
              <tbody>
                {[0, 1, 2, 3, 4].map((i) => {
                  const pid = me.starters[i];
                  return (
                    <tr key={i}>
                      <td className="faint">{i + 1}</td>
                      <td>
                        <select value={pid ?? ""} onChange={(e) => act((d) => {
                          const t = d.teams[d.userTeamId];
                          const v = e.target.value;
                          const j = t.starters.indexOf(v);
                          if (j >= 0) t.starters[j] = t.starters[i];
                          t.starters[i] = v;
                          t.starters = t.starters.filter(Boolean);
                          repairComps(t.tactics, t.starters.map((x) => d.players[x]));
                        }, { save: true })}>
                          {me.playerIds.map((x) => <option key={x} value={x}>{g.players[x].handle}</option>)}
                        </select>
                      </td>
                      <td className="num">{pid ? computeCA(g.players[pid]) : "–"}</td>
                      <td className="num">{pid ? Math.round(g.players[pid].morale) : "–"}</td>
                      <td className="num">{pid ? Math.round(100 - g.players[pid].fatigue) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="panel-b">
              {issues.length ? <div className="note bad">{issues.map((x, i) => <div key={i}>⚠ {x}</div>)}</div> : <div className="note good">Lineup sah menurut aturan liga.</div>}
            </div>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
          <OppReportPanel g={g} me={me} opp={opp} />
          <TalkPanel g={g} f={f} me={me} opp={opp} />
          <Panel title="Lawan">
            <div className="kv">
              <span>Chemistry starter</span><span>{Math.round(teamChemistry(g, opp.starters))}</span>
              <span>Map terkuat</span><span>{[...MAP_POOL].sort((a, b) => mapStrength(g, opp, b) - mapStrength(g, opp, a)).slice(0, 2).map((m) => MAP_NAMES[m]).join(", ")}</span>
              <span>Map terlemah</span><span>{[...MAP_POOL].sort((a, b) => mapStrength(g, opp, a) - mapStrength(g, opp, b)).slice(0, 2).map((m) => MAP_NAMES[m]).join(", ")}</span>
            </div>
            <div className="sp" />
            <StyleMatchup g={g} me={me} opp={opp} mapId={me.tactics.mapPriority[0]} />
            <div className="sp" />
            <Link className="btn sm" to={`/team/${opp.id}`}>Laporan lengkap</Link>
            <div className="sp" />
            <button className="btn primary" disabled={issues.length > 0} onClick={() => setStep("veto")}>Lanjut ke pick-ban ▶</button>
          </Panel>
          </div>
        </div>
      )}
      {step === "veto" && (
        <div className="grid g-side">
          <Panel title={vetoDone ? "Pick-ban selesai" : myTurn ? `Giliranmu: ${order[veto.length] === "ban" ? "BAN" : "PICK"} satu map` : `${opp.short} sedang memilih…`}>
            <div className="veto">
              {MAP_POOL.map((m) => {
                const v = veto.find((x) => x.map === m);
                const cls = v ? (v.action === "ban" ? "banned" : "picked") : "";
                return (
                  <div key={m} className={`mapcard ${cls}`} onClick={() => pick(m)}>
                    <b>{MAP_NAMES[m]}</b>
                    <span className="faint" style={{ fontSize: 13 }}>kita {mapStrength(g, me, m).toFixed(1)} · lawan {mapStrength(g, opp, m).toFixed(1)}</span>
                    {v && <span className="badge" style={{ alignSelf: "flex-start" }}>{v.action === "decider" ? "Decider" : `${v.action === "ban" ? "Ban" : "Pick"} ${v.team === null ? "" : teams[v.team].short}`}</span>}
                    {!v && me.tactics.mapPriority.indexOf(m) <= 1 && <span className="accent" style={{ fontSize: 13 }}>prioritas pick</span>}
                    {!v && me.tactics.mapPriority.indexOf(m) >= MAP_POOL.length - 2 && <span className="warn" style={{ fontSize: 13 }}>kandidat ban</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Urutan map">
            {vetoMaps.length === 0 && <div className="muted">Belum ada map dipilih.</div>}
            {vetoMaps.map((m, i) => {
              const comp = me.tactics.comps[m] ?? {};
              const chem = teamChemistry(g, me.starters);
              const mods = me.starters.map((pid) => modifiers(g, me, g.players[pid], m, comp[pid] ?? "", chem).total);
              const avg = mods.reduce((s, x) => s + x, 0) / Math.max(1, mods.length);
              return (
                <div key={m} className="list-item" style={{ padding: "8px 0" }}>
                  <span className="faint">Map {i + 1}</span><b className="grow">{MAP_NAMES[m]}</b>
                  <span className={`mono ${avg >= 0 ? "good" : "bad"}`} title="Rata-rata modifier atribut dari morale, kemahiran map/agent, chemistry, fatigue, familiaritas, coach">{avg >= 0 ? "+" : ""}{avg.toFixed(2)}</span>
                </div>
              );
            })}
            <div className="sp" />
            <div className="row">
              <Link className="btn sm" to="/tactics">Ubah komposisi</Link>
              <button className="btn primary" disabled={!vetoDone} onClick={() => setStep("play")}>Lanjut ▶</button>
            </div>
          </Panel>
        </div>
      )}
      {step === "play" && (
        <Panel title="Siap bertanding">
          <div className="col" style={{ gap: 10 }}>
            <div className="muted">Map: {vetoMaps.map((m) => MAP_NAMES[m]).join(" → ")}</div>
            <div className="row">
              <button className="btn primary lg" onClick={() => setManager(true)}>Pimpin dari bangku ▶</button>
              <button className="btn lg" onClick={play}>Biarkan IGL memimpin</button>
            </div>
            <div className="faint" style={{ fontSize: 14, maxWidth: "70ch" }}>
              Dari bangku, kamu pilih kartu tiap ronde (Stack B, Rush A, dan lainnya), atur beli, dan panggil timeout. Kalau diserahkan, IGL memilih dari kartu andalan di layar <Link to="/tactics" style={{ textDecoration: "underline" }}>Strategi</Link>.
            </div>
          </div>
        </Panel>
      )}
    </>
  );
}

// ------------------------------------------------------------------ live playback

function Live({ g, f, res, onDone }: { g: GameState; f: Fixture; res: SeriesResult; onDone: () => void }) {
  const total = res.maps.reduce((s, m) => s + m.rounds.length, 0);
  const [shown, setShown] = useState(0);
  const [view2d, setView2d] = useState(true);
  const [speed, setSpeed] = useState(5600);
  const us: 0 | 1 = f.home === g.userTeamId ? 0 : 1;
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (shown >= total) return;
    timer.current = window.setTimeout(() => setShown((s) => s + 1), speed);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [shown, total, speed]);
  // which map and round are we on
  let left = shown, mi = 0;
  while (mi < res.maps.length && left > res.maps[mi].rounds.length) { left -= res.maps[mi].rounds.length; mi++; }
  mi = Math.min(mi, res.maps.length - 1);
  const partial: MapPlay[] = res.maps.map((m, i) => (i < mi ? m : i === mi ? { ...m, rounds: m.rounds.slice(0, left) } : { ...m, rounds: [] }));
  const seriesScore: [number, number] = [0, 0];
  partial.forEach((_, i) => {
    const done = i < mi || (i === mi && left >= res.maps[i].rounds.length);
    if (done) seriesScore[res.maps[i].score[0] > res.maps[i].score[1] ? 0 : 1]++;
  });
  const cur = partial[mi];
  const sc = cur.rounds.reduce((s, r) => { s[r.winner]++; return s; }, [0, 0] as [number, number]);
  const teams = [g.teams[f.home], g.teams[f.away]];
  const feed = cur.rounds.slice(-8).reverse();
  return (
    <>
      <PageHead title="Live" sub={`${MAP_NAMES[cur.map] ?? cur.map} · map ${mi + 1}`} right={
        <>
          <label className="row" style={{ fontSize: 12.5 }}><input type="checkbox" checked={view2d} onChange={(e) => { setView2d(e.target.checked); setSpeed(e.target.checked ? 5600 : 220); }} /> Tampilan 2D</label>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{(view2d ? [[9000, "Lambat"], [5600, "Normal"], [2200, "Cepat"]] : [[500, "Lambat"], [220, "Normal"], [60, "Cepat"]]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {shown < total ? <button className="btn" onClick={() => setShown(total)}>Lewati ke hasil</button> : <button className="btn primary" onClick={onDone}>Selesai ▶</button>}
        </>
      } />
      <Header g={g} f={f} score={seriesScore} />
      <div className="grid g-side">
        <Panel title={<span>{MAP_NAMES[cur.map]} <span className="mono" style={{ marginLeft: 10 }}>{sc[0]} : {sc[1]}</span></span>}>
          {view2d && cur.rounds.length > 0 && <div style={{ marginBottom: 12 }}><RoundReplay mapId={cur.map} round={cur.rounds[cur.rounds.length - 1]} rounds={cur.rounds} follow lineups={res.lineups} teams={teams} names={nameMap(g, res.lineups)} photos={photoMap(g, res.lineups)} agents={agentMap(teams, res.lineups, cur.map, cur.agents)} duration={speed * 0.55} us={us} /></div>}
          <Timeline m={cur} teams={teams} />
        </Panel>
        <Panel title="Jalannya round" tight>
          {feed.map((r) => (
            <div key={r.no} className="list-item" style={{ fontSize: 13 }}>
              <span className="mono faint" style={{ width: 28 }}>R{r.no}</span>
              <span className="grow">
                <b style={{ color: teams[r.winner].colors[0] === "#ffffff" ? undefined : undefined }}>{teams[r.winner].short}</b> menang ({HOW[r.how] ?? r.how}){r.attacker === r.winner ? " di attack" : " di defense"}
                {r.clutches.filter((c) => c.won && c.vs >= 2).map((c, i) => <span key={i} className="accent"> · clutch 1v{c.vs}!</span>)}
                <div className="faint" style={{ fontSize: 13 }}>Buy: {teams[0].short} {r.buys[0]} · {teams[1].short} {r.buys[1]}{r.firstBlood !== null ? ` · first blood ${teams[r.firstBlood].short}` : ""}</div>
                {(() => { const v = verdict(r, us); return v && <div className={v.tone === "good" ? "good" : v.tone === "bad" ? "bad" : "muted"} style={{ fontSize: 13 }}>{v.title}: {v.why}</div>; })()}
              </span>
            </div>
          ))}
          {!feed.length && <div className="empty">Pistol round dimulai…</div>}
        </Panel>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ result

function Result({ g, f, res }: { g: GameState; f: Fixture; res?: SeriesResult }) {
  const [mi, setMi] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const teams = [g.teams[f.home], g.teams[f.away]];
  const m = res?.maps[mi];
  const mine: 0 | 1 | undefined = f.home === g.userTeamId ? 0 : f.away === g.userTeamId ? 1 : undefined;
  const rows = useMemo(() => {
    if (!m || !res) return [];
    enrichSeries(g, res, f.id);
    return res.lineups.map((lu) => lu.map((id) => ({ id, b: m.box[id], agent: m.agents[id] })).sort((a, b) => (b.b?.k ?? 0) - (a.b?.k ?? 0)));
  }, [m, res]);
  return (
    <>
      <PageHead title="Hasil match" sub={fmtLong(f.date)} right={<Link className="btn" to="/home">Kembali ke Beranda</Link>} />
      <Header full g={g} f={f} score={f.result!.score} />
      {!res || !m ? (
        <Panel title="Ringkasan">{f.result!.maps.map((x) => <div key={x.map} className="row between"><span>{MAP_NAMES[x.map]}</span><span className="mono">{x.score.join(" - ")}</span></div>)}</Panel>
      ) : (
        <>
          <div className="tabs">{res.maps.map((x, i) => <button key={i} className={i === mi ? "on" : ""} onClick={() => { setMi(i); setPick(null); }}>{MAP_NAMES[x.map]} <span className="mono">{x.score.join("-")}</span></button>)}</div>
          <Panel title="Round demi round" right={<span className="faint" style={{ fontSize: 13 }}>Klik round untuk replay 2D</span>}>
            <Timeline m={m} teams={teams} onPick={setPick} picked={pick ?? undefined} />
            {pick !== null && m.rounds[pick - 1] && <div style={{ marginTop: 12 }}><RoundReplay key={`${mi}-${pick}`} mapId={m.map} round={m.rounds[pick - 1]} rounds={m.rounds} lineups={res.lineups} teams={teams} names={nameMap(g, res.lineups)} photos={photoMap(g, res.lineups)} agents={agentMap(teams, res.lineups, m.map, m.agents)} us={mine} duration={4500} /></div>}
          </Panel>
          {m.rounds.some((r) => r.hr) && <><div className="sp" /><Panel title="Detak jantung tim"><HeartChart g={g} m={m} teams={teams} lineups={res.lineups} /></Panel></>}
          <div className="sp" />
          <div className="grid g2">
            {rows.map((r, t) => (
              <Panel key={t} title={<span className="row"><Crest team={teams[t]} size="sm" />{teams[t].name}</span>} tight>
                <table className="t">
                  <thead><tr><th>Pemain</th><th>Agent</th><th className="num">K</th><th className="num">D</th><th className="num">A</th><th className="num">ACS</th><th className="num">ADR</th><th className="num">KAST</th><th className="num">FK</th><th className="num">FD</th></tr></thead>
                  <tbody>
                    {r.map(({ id, b, agent }) => (
                      <tr key={id}>
                        <td><Link to={`/player/${id}`}><b>{g.players[id]?.handle ?? "?"}</b></Link></td>
                        <td className="muted">{agent}</td>
                        <td className="num">{b?.k ?? 0}</td><td className="num">{b?.d ?? 0}</td>
                        <td className="num">{b?.a ?? 0}</td>
                        <td className="num mono">{Math.round((b?.acs ?? 0) / m.rounds.length)}</td>
                        <td className="num mono">{Math.round((b?.dmg ?? 0) / m.rounds.length)}</td>
                        <td className="num mono">{Math.round(100 * (b?.kast ?? 0) / m.rounds.length)}%</td>
                        <td className="num">{b?.fk ?? 0}</td><td className="num">{b?.fd ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ))}
          </div>
          <div className="sp" />
          <Panel title="Pick-ban">
            <div className="row wrap">{res.veto.map((v, i) => <span key={i} className={`badge ${v.action === "ban" ? "" : "accent"}`}>{v.team === null ? "Decider" : `${teams[v.team].short} ${v.action}`} {MAP_NAMES[v.map]}</span>)}</div>
          </Panel>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ analyst report & team talk

function OppReportPanel({ g, me, opp }: { g: GameState; me: Team; opp: Team }) {
  const r = useMemo(() => oppReport(g, me, opp), [g, me, opp]);
  if (!r) return <Panel title="Laporan analis"><div className="muted">Tidak ada analis di staf. Rekrut analis untuk laporan lawan.</div></Panel>;
  return (
    <Panel title="Laporan analis" right={<span className="faint" style={{ fontSize: 13 }}>Akurasi {Math.round(r.quality * 100)}%</span>}>
      <div className="kv">
        <span>Form 5 match</span><span className="mono">{r.form}</span>
        <span>Map kuat</span><span>{r.strongMaps.map((m) => MAP_NAMES[m]).join(", ")}</span>
        <span>Map lemah</span><span>{r.weakMaps.map((m) => MAP_NAMES[m]).join(", ")}</span>
        {r.threats.map((t) => <Fragment key={t.id}><span>Waspadai</span><span><b>{g.players[t.id].handle}</b> <span className="faint">({t.why})</span></span></Fragment>)}
        <span>Kartu yang cocok</span><span>Attack: {cardLabel(r.attackPlan)} · Defense: {cardLabel(r.defensePlan)}</span>
      </div>
      {r.notes.map((n, i) => <div key={i} className="faint" style={{ fontSize: 13, marginTop: 4 }}>• {n}</div>)}
    </Panel>
  );
}

function TalkPanel({ g, f, me, opp }: { g: GameState; f: Fixture; me: Team; opp: Team }) {
  const act = useGame((s) => s.act);
  const [res, setRes] = useState<Record<string, number> | null>(null);
  const done = g.talkDone === f.id;
  const ctx = talkContext(g, me, opp);
  return (
    <Panel title="Team talk sebelum match" right={<span className="faint" style={{ fontSize: 13 }}>{ctx.favourite ? "Kita favorit" : ctx.underdog ? "Kita underdog" : "Seimbang"}</span>}>
      {!done ? (
        <div className="col" style={{ gap: 6, alignItems: "stretch" }}>
          {TONES.map((t) => (
            <button key={t.key} className="btn" style={{ justifyContent: "space-between" }} onClick={() => {
              let out: Record<string, number> = {};
              act((dg) => { out = giveTalk(dg, dg.teams[me.id], dg.teams[opp.id], t.key); dg.talkDone = f.id; }, { save: true });
              setRes(out);
            }}><b>{t.label}</b><span className="faint" style={{ fontSize: 13 }}>{t.help}</span></button>
          ))}
        </div>
      ) : res ? (
        <div className="col" style={{ gap: 4 }}>
          {Object.entries(res).map(([id, d]) => <div key={id} className="row between"><span>{g.players[id].handle}</span><span className={d > 0 ? "good" : d < 0 ? "bad" : "faint"}>{reactionLabel(d)} ({d > 0 ? "+" : ""}{d} morale)</span></div>)}
        </div>
      ) : <div className="muted">Team talk sudah diberikan.</div>}
    </Panel>
  );
}
