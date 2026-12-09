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
  aiVetoChoice, engineOnline, lineupFor, MapSim, mapStrength, modifiers, pickAgents, simTeam, simulateSeriesLocal, simulateSeriesRemote, teamChemistry, VETO_ORDER,
} from "../game/sim";
import { PLAN_GROUPS, playParams, ROUND_PLANS, styleBias, withPlan } from "../game/style";
import { APPROACHES, SETUPS, tendencies, type Approach, type Setup } from "../game/gameplan";
import { useG, useGame } from "../game/store";
import { repairComps } from "../game/tactics";
import type { Fixture, GameState, MapPlay, SeriesResult, Team, VetoStep } from "../game/types";
import { Crest, PageHead, Panel } from "../components/ui";
import { StyleMatchup } from "../components/StyleMatchup";
import { RoundReplay } from "../components/RoundReplay";
import { applyPrep, PREP_FOCUS } from "../game/prep";
import { giveTalk, halftimeEdge, oppReport, planLabel, reactionLabel, talkContext, TONES, type Tone } from "../game/talks";

const BUY: Record<string, string> = { pistol: "P", eco: "E", force: "F", bonus: "B", full: "" };
const HOW: Record<string, string> = { elim: "eliminasi", detonate: "spike meledak", defuse: "defuse", time: "waktu habis" };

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

function Header({ g, f, score }: { g: GameState; f: Fixture; score?: [number, number] }) {
  const h = g.teams[f.home], a = g.teams[f.away];
  return (
    <section className="panel" style={{ marginBottom: 14 }}>
      <div className="panel-b row between wrap" style={{ gap: 20 }}>
        <div className="row" style={{ gap: 14 }}><Crest team={h} size="lg" /><div><div style={{ fontSize: 18, fontWeight: 700 }}>{h.name}</div><div className="muted">CA starter {avgCA(g, h)}</div></div></div>
        <div className="center">
          {score ? <div className="scorebig">{score[0]} : {score[1]}</div> : <div className="scorebig faint">vs</div>}
          <div className="muted">{compById(g, f.compId)?.name} · {f.round} · Bo{f.bestOf}</div>
        </div>
        <div className="row" style={{ gap: 14 }}><div className="right"><div style={{ fontSize: 18, fontWeight: 700 }}>{a.name}</div><div className="muted">CA starter {avgCA(g, a)}</div></div><Crest team={a} size="lg" /></div>
      </div>
    </section>
  );
}

const avgCA = (g: GameState, t: Team) => Math.round(t.starters.reduce((s, id) => s + computeCA(g.players[id]), 0) / Math.max(1, t.starters.length));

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
                <tr key={id}><td><Link to={`/player/${id}`}>{p.handle}</Link> <span className="faint" style={{ fontSize: 11 }}>{p.cls}{p.primaryRole === "igl" ? " · IGL" : ""}</span></td>
                  <td className="num">{computeCA(p)}</td><td className="num">{Math.round(p.morale)}</td><td className={`num ${p.fatigue > 65 ? "bad" : ""}`}>{Math.round(p.fatigue)}</td></tr>
              ); })}
            </tbody>
          </table>
          {issues.length > 0 && <div className="panel-b">{issues.map((x, i) => <div key={i} className="bad" style={{ fontSize: 12 }}>• {x}</div>)}</div>}
        </Panel>
      </div>
      <Panel title="Sesi terakhir sebelum match" right={<span className="faint" style={{ fontSize: 12 }}>Pilih satu</span>}>
        <div className="col" style={{ gap: 6, alignItems: "stretch" }}>
          {PREP_FOCUS.map((x) => (
            <button key={x.key} className={`btn ${chosen === x.key ? "primary" : ""}`} disabled={!!chosen} style={{ justifyContent: "space-between" }}
              onClick={() => act((d) => applyPrep(d, d.fixtures.find((y) => y.id === f.id)!, x.key), { save: true })}>
              <b>{x.label}</b><span className="faint" style={{ fontSize: 11.5 }}>{x.help}</span>
            </button>
          ))}
        </div>
      </Panel>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <Link className="btn" to="/tactics">Taktik & game plan</Link>
        <Link className="btn" to="/training">Jadwal latihan</Link>
        <span className="faint" style={{ fontSize: 12 }}>Tekan Lanjut kalau sudah siap.</span>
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
  const [online, setOnline] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [manager, setManager] = useState(false);
  const order = VETO_ORDER[f.bestOf];
  const remaining = MAP_POOL.filter((m) => !veto.some((v) => v.map === m));
  const vetoDone = veto.length > order.length;
  const issues = lineupIssues(g, me, me.starters, f.compId);

  useEffect(() => { engineOnline().then(setOnline); }, []);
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

  const play = async () => {
    setBusy(true);
    const lineups: [string[], string[]] = [lineupFor(g, teams[0]), lineupFor(g, teams[1])];
    let r: SeriesResult | null = null;
    if (online) r = await simulateSeriesRemote(g, teams[0], teams[1], f.bestOf, veto, lineups, g.rngSeed);
    if (!r) r = simulateSeriesLocal(g, new Rng(g.rngSeed ^ 0x5bd1e995), teams[0], teams[1], f.bestOf, veto, lineups, /^(masters|champions)/.test(f.compId));
    setRes(r);
    setBusy(false);
  };

  if (manager) return <ManagerLive g={g} f={f} veto={veto} onDone={(r) => { finishMatch(f.id, r); nav(`/match/${f.id}`); }} />;
  if (res) return <Live g={g} f={f} res={res} onDone={() => { finishMatch(f.id, res); nav(`/match/${f.id}`); }} />;

  const vetoMaps = veto.filter((v) => v.action !== "ban").map((v) => v.map);
  return (
    <>
      <PageHead title="Hari pertandingan" sub={fmtLong(f.date)} right={<span className={`badge ${online ? "good" : "warn"}`}>{online === null ? "Cek engine…" : online ? "Engine Python (mode Cepat)" : "Engine Python offline · pakai simulator TS"}</span>} />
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
                    <span className="faint" style={{ fontSize: 11 }}>kita {mapStrength(g, me, m).toFixed(1)} · lawan {mapStrength(g, opp, m).toFixed(1)}</span>
                    {v && <span className="badge" style={{ alignSelf: "flex-start" }}>{v.action === "decider" ? "Decider" : `${v.action === "ban" ? "Ban" : "Pick"} ${v.team === null ? "" : teams[v.team].short}`}</span>}
                    {!v && me.tactics.mapPriority.indexOf(m) <= 1 && <span className="accent" style={{ fontSize: 11 }}>prioritas pick</span>}
                    {!v && me.tactics.mapPriority.indexOf(m) >= MAP_POOL.length - 2 && <span className="warn" style={{ fontSize: 11 }}>kandidat ban</span>}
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
              <button className="btn lg" disabled={busy} onClick={play}>{busy ? "Menyimulasikan…" : "Tonton saja"}</button>
            </div>
            <div className="faint" style={{ fontSize: 12 }}>
              "Pimpin dari bangku": main round per round, ganti rencana attack/defense/ekonomi, dan panggil timeout (2 per map). Memakai simulator TS supaya bisa dihentikan di tiap round.{" "}
              "Tonton saja": {online ? "round dimainkan oleh engine Python mode Cepat dengan atribut efektif dari layar manajemen." : "Engine Python tidak terdeteksi di /api, jadi match dimainkan simulator TypeScript (logika sama, koefisien terkalibrasi). Jalankan `uvicorn antistrat.quick.service:app` untuk memakai engine Python."}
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
  const [speed, setSpeed] = useState(2600);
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
          <label className="row" style={{ fontSize: 12.5 }}><input type="checkbox" checked={view2d} onChange={(e) => { setView2d(e.target.checked); setSpeed(e.target.checked ? 2600 : 220); }} /> Tampilan 2D</label>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{(view2d ? [[4200, "Lambat"], [2600, "Normal"], [1100, "Cepat"]] : [[500, "Lambat"], [220, "Normal"], [60, "Cepat"]]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {shown < total ? <button className="btn" onClick={() => setShown(total)}>Lewati ke hasil</button> : <button className="btn primary" onClick={onDone}>Selesai ▶</button>}
        </>
      } />
      <Header g={g} f={f} score={seriesScore} />
      <div className="grid g-side">
        <Panel title={<span>{MAP_NAMES[cur.map]} <span className="mono" style={{ marginLeft: 10 }}>{sc[0]} : {sc[1]}</span></span>}>
          {view2d && cur.rounds.length > 0 && <div style={{ marginBottom: 12 }}><RoundReplay mapId={cur.map} round={cur.rounds[cur.rounds.length - 1]} rounds={cur.rounds} follow lineups={res.lineups} teams={teams} names={nameMap(g, res.lineups)} photos={photoMap(g, res.lineups)} agents={agentMap(teams, res.lineups, cur.map, cur.agents)} duration={speed * 0.9} /></div>}
          <Timeline m={cur} teams={teams} />
        </Panel>
        <Panel title="Jalannya round" tight>
          {feed.map((r) => (
            <div key={r.no} className="list-item" style={{ fontSize: 13 }}>
              <span className="mono faint" style={{ width: 28 }}>R{r.no}</span>
              <span className="grow">
                <b style={{ color: teams[r.winner].colors[0] === "#ffffff" ? undefined : undefined }}>{teams[r.winner].short}</b> menang ({HOW[r.how] ?? r.how}){r.attacker === r.winner ? " di attack" : " di defense"}
                {r.clutches.filter((c) => c.won && c.vs >= 2).map((c, i) => <span key={i} className="accent"> · clutch 1v{c.vs}!</span>)}
                <div className="faint" style={{ fontSize: 11.5 }}>Buy: {teams[0].short} {r.buys[0]} · {teams[1].short} {r.buys[1]}{r.firstBlood !== null ? ` · first blood ${teams[r.firstBlood].short}` : ""}</div>
              </span>
            </div>
          ))}
          {!feed.length && <div className="empty">Pistol round dimulai…</div>}
        </Panel>
      </div>
    </>
  );
}

function Timeline({ m, teams, onPick, picked }: { m: MapPlay; teams: Team[]; onPick?: (no: number) => void; picked?: number }) {
  return (
    <div className="col" style={{ gap: 6 }}>
      {[0, 1].map((t) => (
        <div key={t} className="timeline-row">
          <span style={{ width: 44, fontWeight: 700 }}>{teams[t].short}</span>
          <div className="rounds">
            {m.rounds.map((r) => {
              const won = r.winner === t;
              return (
                <div key={r.no} className={`rd ${r.no === 12 ? "half" : ""} ${onPick ? "click" : ""} ${picked === r.no ? "picked" : ""}`} title={`R${r.no}: ${HOW[r.how] ?? r.how}, ${r.buys[t]}`} onClick={() => onPick?.(r.no)}
                  style={{ background: won ? (r.attacker === t ? "rgba(240,97,109,0.75)" : "rgba(90,167,255,0.75)") : "var(--panel-2)", color: won ? "#fff" : "var(--faint)" }}>
                  {won ? (r.how === "defuse" ? "D" : r.how === "detonate" ? "✸" : "✕") : BUY[r.buys[t]] ?? ""}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="faint" style={{ fontSize: 11.5 }}>Merah = menang di attack, biru = menang di defense. ✕ eliminasi, ✸ spike meledak, D defuse. Huruf di kotak kalah: P pistol, E eco, F force, B bonus.</div>
    </div>
  );
}

/** Agents per player for the 2D replay: the map's own record, else each team's comp for that map. */
const agentMap = (teams: Team[], lineups: [string[], string[]], mapId: string, given?: Record<string, string>) => {
  const out: Record<string, string> = { ...pickAgents(teams[0], mapId, lineups[0]), ...pickAgents(teams[1], mapId, lineups[1]) };
  for (const [id, a] of Object.entries(given ?? {})) if (a && a !== "?") out[id] = a;
  return out;
};
const photoMap = (g: GameState, lineups: [string[], string[]]) => Object.fromEntries([...lineups[0], ...lineups[1]].flatMap((id) => { const u = g.players[id]?.photo?.[0]; return u ? [[id, u]] : []; }));
const nameMap = (g: GameState, lineups: [string[], string[]]) => Object.fromEntries([...lineups[0], ...lineups[1]].map((id) => [id, g.players[id]?.handle ?? "?"]));

// ------------------------------------------------------------------ result

function Result({ g, f, res }: { g: GameState; f: Fixture; res?: SeriesResult }) {
  const [mi, setMi] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const teams = [g.teams[f.home], g.teams[f.away]];
  const m = res?.maps[mi];
  const rows = useMemo(() => {
    if (!m || !res) return [];
    enrichSeries(g, res, f.id);
    return res.lineups.map((lu) => lu.map((id) => ({ id, b: m.box[id], agent: m.agents[id] })).sort((a, b) => (b.b?.k ?? 0) - (a.b?.k ?? 0)));
  }, [m, res]);
  return (
    <>
      <PageHead title="Hasil match" sub={`${fmtLong(f.date)}${res ? ` · engine: ${res.engine === "python-quick" ? "Python mode Cepat" : "simulator TS"}` : ""}`} right={<Link className="btn" to="/home">Kembali ke Home</Link>} />
      <Header g={g} f={f} score={f.result!.score} />
      {!res || !m ? (
        <Panel title="Ringkasan">{f.result!.maps.map((x) => <div key={x.map} className="row between"><span>{MAP_NAMES[x.map]}</span><span className="mono">{x.score.join(" - ")}</span></div>)}</Panel>
      ) : (
        <>
          <div className="tabs">{res.maps.map((x, i) => <button key={i} className={i === mi ? "on" : ""} onClick={() => { setMi(i); setPick(null); }}>{MAP_NAMES[x.map]} <span className="mono">{x.score.join("-")}</span></button>)}</div>
          <Panel title="Round demi round" right={<span className="faint" style={{ fontSize: 12 }}>Klik round untuk replay 2D</span>}>
            <Timeline m={m} teams={teams} onPick={setPick} picked={pick ?? undefined} />
            {pick !== null && m.rounds[pick - 1] && <div style={{ marginTop: 12 }}><RoundReplay key={`${mi}-${pick}`} mapId={m.map} round={m.rounds[pick - 1]} rounds={m.rounds} lineups={res.lineups} teams={teams} names={nameMap(g, res.lineups)} photos={photoMap(g, res.lineups)} agents={agentMap(teams, res.lineups, m.map, m.agents)} /></div>}
          </Panel>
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

// ------------------------------------------------------------------ interactive (manager mode)

function ManagerLive({ g, f, veto, onDone }: { g: GameState; f: Fixture; veto: VetoStep[]; onDone: (r: SeriesResult) => void }) {
  const us: 0 | 1 = f.home === g.userTeamId ? 0 : 1;
  const teams: [Team, Team] = [g.teams[f.home], g.teams[f.away]];
  const maps = useMemo(() => veto.filter((v) => v.action !== "ban").map((v) => v.map), [veto]);
  const lineups = useMemo<[string[], string[]]>(() => [lineupFor(g, teams[0]), lineupFor(g, teams[1])], [g, teams]);
  const rng = useRef(new Rng(g.rngSeed ^ 0x2c1b3c6d));
  const [, setGpTick] = useState(0);   // re-render after a live game-plan change
  const [plans, setPlans] = useState<string[]>(() => {
    const rep = oppReport(g, teams[us], teams[1 - us]);
    return rep ? [rep.attackPlan, rep.defensePlan, "identitas"] : ["identitas", "identitas", "identitas"];
  });
  const [played, setPlayed] = useState<MapPlay[]>([]);
  const [halftime, setHalftime] = useState<Record<string, string>>({});   // map -> talk summary
  const [, bump] = useState(0);
  const need = Math.floor(f.bestOf / 2) + 1;
  const series: [number, number] = [0, 0];
  for (const m of played) series[m.score[0] > m.score[1] ? 0 : 1]++;
  const over = Math.max(...series) >= need;
  const mapId = maps[played.length];
  const styled = (pk: string[]) => {
    const mine = withPlan(teams[us], pk);
    const pair: [Team, Team] = us === 0 ? [mine, teams[1]] : [teams[0], mine];
    return { tb: styleBias(g, pair[0], pair[1], mapId), pp: playParams(mine) };
  };
  const simRef = useRef<{ map: string; sim: MapSim } | null>(null);
  if (!over && mapId && simRef.current?.map !== mapId) {
    const big = /^(masters|champions)/.test(f.compId);
    const A = simTeam(g, teams[0], lineups[0], mapId, big), B = simTeam(g, teams[1], lineups[1], mapId, big);
    const auto: [boolean, boolean] = us === 0 ? [false, true] : [true, false];
    const sim = new MapSim(rng.current, A, B, mapId, 0, styleBias(g, teams[0], teams[1], mapId), auto);
    simRef.current = { map: mapId, sim };
    const s = styled(plans); sim.teamBias = s.tb; sim.teams[us].pp = s.pp;
  }
  const sim = simRef.current?.sim;
  const setPlan = (i: number, k: string) => {
    const np = plans.map((x, j) => (j === i ? k : x));
    setPlans(np);
    if (sim) { const s = styled(np); sim.teamBias = s.tb; sim.teams[us].pp = s.pp; }
  };
  const needTalk = !!sim && !sim.done && sim.rounds.length === 12 && !halftime[sim.mapId];
  const run = (n: number) => {
    if (!sim) return;
    for (let i = 0; i < n && !sim.done; i++) {
      sim.step(rng.current);
      if (sim.rounds.length === 12 && !halftime[sim.mapId]) break;   // stop for the half-time talk
    }
    bump((x) => x + 1);
  };
  const nextMap = () => {
    if (!sim) return;
    const mp = sim.result();
    mp.agents = { ...pickAgents(teams[0], mp.map, lineups[0]), ...pickAgents(teams[1], mp.map, lineups[1]) };
    setPlayed((p) => [...p, mp]);
  };
  const finish = () => onDone({ engine: "ts-interaktif", teams: [teams[0].id, teams[1].id], lineups, maps: played, score: series, winner: series[0] > series[1] ? 0 : 1, veto });
  const cur = sim?.result();
  const att = sim && !sim.done ? sim.nextAttacker() : null;
  const opp = (1 - us) as 0 | 1;
  const edge = sim ? sim.teamBias[us] * 75 : 0, edgeOpp = sim ? sim.teamBias[opp] * 75 : 0;
  const feed = (cur?.rounds ?? []).slice(-8).reverse();
  const tips: string[] = [];
  if (sim && !sim.done) {
    if (sim.lossRun[us] >= 3) tips.push(`Kalah ${sim.lossRun[us]} round beruntun: tim mulai goyah. Timeout akan menenangkan mereka.`);
    if (edge < -1 && att === us) tips.push("Rencana attack kita sedang dibaca lawan. Coba ganti gaya attack.");
    if (edgeOpp > 1 && att === opp) tips.push("Attack lawan unggul melawan setup defense kita. Coba ganti rencana defense.");
  }
  return (
    <>
      <PageHead title="Live · mode manajer" sub={mapId ? `${MAP_NAMES[mapId]} · map ${played.length + 1}` : "Seri selesai"} right={over
        ? <button className="btn primary" onClick={finish}>Selesai ▶</button>
        : <span className="badge">Simulator TS round per round</span>} />
      <Header g={g} f={f} score={series} />
      {!over && sim && cur && (
        <div className="grid g-side">
          <div className="col" style={{ gap: 14 }}>
            <Panel title={<span>{MAP_NAMES[cur.map]} <span className="mono" style={{ marginLeft: 10 }}>{cur.score[0]} : {cur.score[1]}</span></span>}
              right={att !== null ? <span className="faint" style={{ fontSize: 12 }}>Round {cur.rounds.length + 1}: kita {att === us ? "attack" : "defense"}</span> : null}>
              {cur.rounds.length > 0 && <div style={{ marginBottom: 12 }}><RoundReplay mapId={cur.map} round={cur.rounds[cur.rounds.length - 1]} rounds={cur.rounds} follow lineups={lineups} teams={teams} names={nameMap(g, lineups)} photos={photoMap(g, lineups)} agents={agentMap(teams, lineups, cur.map)} duration={2200} /></div>}
              <Timeline m={cur} teams={teams} />
              <div className="sp" />
              <div className="row wrap">
                {sim.done ? <button className="btn primary" onClick={nextMap}>{series[cur.score[0] > cur.score[1] ? 0 : 1] + 1 >= need ? "Akhiri seri ▶" : "Map berikutnya ▶"}</button> : <>
                  <button className="btn primary" disabled={needTalk} onClick={() => run(1)}>Round berikut</button>
                  <button className="btn" disabled={needTalk} onClick={() => run(3)}>3 round</button>
                  <button className="btn" disabled={needTalk} onClick={() => run(99)}>Sampai akhir map</button>
                  <button className="btn" disabled={sim.timeouts[us] <= 0} onClick={() => { sim.timeout(us); bump((x) => x + 1); }}>Timeout ({sim.timeouts[us]})</button>
                </>}
              </div>
              {tips.map((t, i) => <div key={i} className="note" style={{ marginTop: 8 }}>{t}</div>)}
              {halftime[cur.map] && <div className="note" style={{ marginTop: 8 }}>{halftime[cur.map]}</div>}
            </Panel>
            {needTalk && <HalftimeTalk g={g} lineup={lineups[us]} ctx={{ ...talkContext(g, teams[us], teams[opp]), losing: cur.score[us] < cur.score[opp] }}
              onPick={(tone, edge, per) => {
                sim.extra[us] = edge;
                const good = Object.values(per).filter((x) => x > 0).length;
                setHalftime((h) => ({ ...h, [cur.map]: `Team talk half: "${TONES.find((t) => t.key === tone)!.label}". ${good}/5 pemain merespons positif (${edge >= 0 ? "+" : ""}${(edge * 75).toFixed(1)}% round di half kedua).` }));
              }} />}
            <Panel title="Rencana round">
              <div className="grid g3" style={{ gap: 10 }}>
                {PLAN_GROUPS.map((gr, i) => (
                  <label key={gr.label} className="f">{gr.label}
                    <select value={plans[i]} onChange={(e) => setPlan(i, e.target.value)}>
                      {gr.keys.map((k) => <option key={k} value={k}>{ROUND_PLANS.find((p) => p.key === k)!.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>{plans.map((k) => ROUND_PLANS.find((p) => p.key === k)!).filter((p) => p.key !== "identitas").map((p) => p.help).join(" ") || "Mengikuti slider identitas tim."}</div>
              {sim.teams[us].plan && (() => {
                const mine = sim.teams[us].plan!, theirs = tendencies(sim.rounds, opp);
                return (
                  <div className="grid g2" style={{ gap: 10, marginTop: 10 }}>
                    <label className="f">Game plan attack
                      <select value={mine.atk.approach} onChange={(e) => { mine.atk.approach = e.target.value as Approach; setGpTick((x) => x + 1); }}>
                        {(Object.keys(APPROACHES) as Approach[]).map((k) => <option key={k} value={k}>{APPROACHES[k].label}</option>)}
                      </select>
                    </label>
                    <label className="f">Setup defense
                      <select value={mine.def.setup} onChange={(e) => { mine.def.setup = e.target.value as Setup; setGpTick((x) => x + 1); }}>
                        {(Object.keys(SETUPS) as Setup[]).map((k) => <option key={k} value={k}>{SETUPS[k].label}</option>)}
                      </select>
                    </label>
                    <div className="faint" style={{ fontSize: 12, gridColumn: "1 / -1" }}>
                      {theirs.n >= 3 ? `Kebiasaan attack ${teams[opp].short}: ${theirs.sites.map(([s, n]) => `site ${s} ${Math.round(100 * n / theirs.n)}%`).join(", ")} · ${theirs.approaches.map(([a, n]) => `${APPROACHES[a as Approach]?.label ?? a} ${n}x`).join(", ")}.` : "Kebiasaan lawan terbaca setelah beberapa ronde attack mereka."}
                      {sim.planLog.filter((x) => x.team === opp).slice(-1).map((x, i) => <span key={i} className="warn"> {teams[opp].short} ganti rencana di R{x.round}.</span>)}
                    </div>
                  </div>
                );
              })()}
              <div className="kv" style={{ marginTop: 8 }}>
                <span>Keunggulan gaya saat kita attack</span><span className={`mono ${edge >= 0 ? "good" : "bad"}`}>{edge >= 0 ? "+" : ""}{edge.toFixed(1)}% round</span>
                <span>Keunggulan gaya saat lawan attack</span><span className={`mono ${edgeOpp <= 0 ? "good" : "bad"}`}>{edgeOpp >= 0 ? "+" : ""}{edgeOpp.toFixed(1)}% round</span>
                <span>Timeout lawan tersisa</span><span className="mono">{sim.timeouts[opp]}</span>
              </div>
            </Panel>
          </div>
          <Panel title="Jalannya round" tight>
            {feed.map((r) => (
              <div key={r.no} className="list-item" style={{ fontSize: 13 }}>
                <span className="mono faint" style={{ width: 28 }}>R{r.no}</span>
                <span className="grow">
                  <b>{teams[r.winner].short}</b> menang ({HOW[r.how] ?? r.how}){r.attacker === r.winner ? " di attack" : " di defense"}
                  {r.clutches.filter((c) => c.won && c.vs >= 2).map((c, i) => <span key={i} className="accent"> · clutch 1v{c.vs}!</span>)}
                  {sim.timeoutLog.filter((t) => t.round === r.no).map((t, i) => <span key={i} className="faint"> · timeout {teams[t.team].short}</span>)}
                  <div className="faint" style={{ fontSize: 11.5 }}>Buy: {teams[0].short} {r.buys[0]} · {teams[1].short} {r.buys[1]}{r.site ? ` · ${teams[r.attacker].short} ke site ${r.site} (${APPROACHES[r.plan![0] as Approach]?.label ?? r.plan![0]} vs ${SETUPS[r.plan![1] as Setup]?.label ?? r.plan![1]})${r.read ? " · defense sudah stack di sana" : ""}` : ""}</div>
                </span>
              </div>
            ))}
            {!feed.length && <div className="empty">Pistol round menunggu. Atur rencana lalu mainkan.</div>}
          </Panel>
        </div>
      )}
      {over && <Panel title="Seri selesai"><div className="muted">{teams[series[0] > series[1] ? 0 : 1].name} menang {Math.max(...series)}-{Math.min(...series)}. Tekan Selesai untuk melihat laporan.</div></Panel>}
    </>
  );
}

// ------------------------------------------------------------------ analyst report & team talk

function OppReportPanel({ g, me, opp }: { g: GameState; me: Team; opp: Team }) {
  const r = useMemo(() => oppReport(g, me, opp), [g, me, opp]);
  if (!r) return <Panel title="Laporan analis"><div className="muted">Tidak ada analis di staf. Rekrut analis untuk laporan lawan.</div></Panel>;
  return (
    <Panel title="Laporan analis" right={<span className="faint" style={{ fontSize: 12 }}>Akurasi {Math.round(r.quality * 100)}%</span>}>
      <div className="kv">
        <span>Form 5 match</span><span className="mono">{r.form}</span>
        <span>Map kuat</span><span>{r.strongMaps.map((m) => MAP_NAMES[m]).join(", ")}</span>
        <span>Map lemah</span><span>{r.weakMaps.map((m) => MAP_NAMES[m]).join(", ")}</span>
        {r.threats.map((t) => <Fragment key={t.id}><span>Waspadai</span><span><b>{g.players[t.id].handle}</b> <span className="faint">({t.why})</span></span></Fragment>)}
        <span>Saran rencana</span><span>Attack: {planLabel(r.attackPlan)} · Defense: {planLabel(r.defensePlan)}</span>
      </div>
      {r.notes.map((n, i) => <div key={i} className="faint" style={{ fontSize: 12, marginTop: 4 }}>• {n}</div>)}
    </Panel>
  );
}

function TalkPanel({ g, f, me, opp }: { g: GameState; f: Fixture; me: Team; opp: Team }) {
  const act = useGame((s) => s.act);
  const [res, setRes] = useState<Record<string, number> | null>(null);
  const done = g.talkDone === f.id;
  const ctx = talkContext(g, me, opp);
  return (
    <Panel title="Team talk sebelum match" right={<span className="faint" style={{ fontSize: 12 }}>{ctx.favourite ? "Kita favorit" : ctx.underdog ? "Kita underdog" : "Seimbang"}</span>}>
      {!done ? (
        <div className="col" style={{ gap: 6, alignItems: "stretch" }}>
          {TONES.map((t) => (
            <button key={t.key} className="btn" style={{ justifyContent: "space-between" }} onClick={() => {
              let out: Record<string, number> = {};
              act((dg) => { out = giveTalk(dg, dg.teams[me.id], dg.teams[opp.id], t.key); dg.talkDone = f.id; }, { save: true });
              setRes(out);
            }}><b>{t.label}</b><span className="faint" style={{ fontSize: 11.5 }}>{t.help}</span></button>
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

function HalftimeTalk({ g, lineup, ctx, onPick }: { g: GameState; lineup: string[]; ctx: ReturnType<typeof talkContext>; onPick: (tone: Tone, edge: number, per: Record<string, number>) => void }) {
  return (
    <Panel title="Jeda half: team talk">
      <div className="row wrap">
        {TONES.map((t) => <button key={t.key} className="btn" onClick={() => { const r = halftimeEdge(g, lineup, t.key, ctx); onPick(t.key, r.edge, r.per); }}>{t.label}</button>)}
      </div>
      <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>Reaksi pemain menentukan performa di half kedua. {ctx.losing ? "Kita tertinggal." : "Kita unggul atau imbang."}</div>
    </Panel>
  );
}
