import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { compById } from "../game/competition";
import { fmtLong } from "../game/dates";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { computeCA } from "../game/player";
import { Rng } from "../game/rng";
import { lineupIssues } from "../game/rules";
import {
  aiVetoChoice, engineOnline, lineupFor, mapStrength, modifiers, simulateSeriesLocal, simulateSeriesRemote, teamChemistry, VETO_ORDER,
} from "../game/sim";
import { useG, useGame } from "../game/store";
import { repairComps } from "../game/tactics";
import type { Fixture, GameState, MapPlay, SeriesResult, Team, VetoStep } from "../game/types";
import { Crest, PageHead, Panel } from "../components/ui";
import { StyleMatchup } from "../components/StyleMatchup";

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
  return (
    <>
      <PageHead title="Pratinjau match" sub={fmtLong(f.date)} />
      <Header g={g} f={f} />
      <div className="note">Match ini belum dimainkan. Tekan Lanjut sampai hari pertandingan.</div>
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
  const order = VETO_ORDER[f.bestOf];
  const remaining = MAP_POOL.filter((m) => !veto.some((v) => v.map === m));
  const vetoDone = veto.length > order.length;
  const issues = lineupIssues(g, me, me.starters);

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
    if (!r) r = simulateSeriesLocal(g, new Rng(g.rngSeed ^ 0x5bd1e995), teams[0], teams[1], f.bestOf, veto, lineups);
    setRes(r);
    setBusy(false);
  };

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
              <button className="btn primary lg" disabled={busy} onClick={play}>{busy ? "Menyimulasikan…" : "Mainkan ▶"}</button>
            </div>
            <div className="faint" style={{ fontSize: 12 }}>
              {online ? "Round dimainkan oleh engine Python mode Cepat dengan atribut efektif dari layar manajemen." : "Engine Python tidak terdeteksi di /api, jadi match dimainkan simulator TypeScript (logika sama, koefisien terkalibrasi). Jalankan `uvicorn antistrat.quick.service:app` untuk memakai engine Python."}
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
  const [speed, setSpeed] = useState(220);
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
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}><option value={500}>Lambat</option><option value={220}>Normal</option><option value={60}>Cepat</option></select>
          {shown < total ? <button className="btn" onClick={() => setShown(total)}>Lewati ke hasil</button> : <button className="btn primary" onClick={onDone}>Selesai ▶</button>}
        </>
      } />
      <Header g={g} f={f} score={seriesScore} />
      <div className="grid g-side">
        <Panel title={<span>{MAP_NAMES[cur.map]} <span className="mono" style={{ marginLeft: 10 }}>{sc[0]} : {sc[1]}</span></span>}>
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

function Timeline({ m, teams }: { m: MapPlay; teams: Team[] }) {
  return (
    <div className="col" style={{ gap: 6 }}>
      {[0, 1].map((t) => (
        <div key={t} className="timeline-row">
          <span style={{ width: 44, fontWeight: 700 }}>{teams[t].short}</span>
          <div className="rounds">
            {m.rounds.map((r) => {
              const won = r.winner === t;
              return (
                <div key={r.no} className={`rd ${r.no === 12 ? "half" : ""}`} title={`R${r.no}: ${HOW[r.how] ?? r.how}, ${r.buys[t]}`}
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

// ------------------------------------------------------------------ result

function Result({ g, f, res }: { g: GameState; f: Fixture; res?: SeriesResult }) {
  const [mi, setMi] = useState(0);
  const teams = [g.teams[f.home], g.teams[f.away]];
  const m = res?.maps[mi];
  const rows = useMemo(() => {
    if (!m || !res) return [];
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
          <div className="tabs">{res.maps.map((x, i) => <button key={i} className={i === mi ? "on" : ""} onClick={() => setMi(i)}>{MAP_NAMES[x.map]} <span className="mono">{x.score.join("-")}</span></button>)}</div>
          <Panel title="Round demi round"><Timeline m={m} teams={teams} /></Panel>
          <div className="sp" />
          <div className="grid g2">
            {rows.map((r, t) => (
              <Panel key={t} title={<span className="row"><Crest team={teams[t]} size="sm" />{teams[t].name}</span>} tight>
                <table className="t">
                  <thead><tr><th>Pemain</th><th>Agent</th><th className="num">K</th><th className="num">D</th><th className="num">ACS*</th><th className="num">KAST*</th><th className="num">FK</th><th className="num">FD</th></tr></thead>
                  <tbody>
                    {r.map(({ id, b, agent }) => (
                      <tr key={id}>
                        <td><Link to={`/player/${id}`}><b>{g.players[id]?.handle ?? "?"}</b></Link></td>
                        <td className="muted">{agent}</td>
                        <td className="num">{b?.k ?? 0}</td><td className="num">{b?.d ?? 0}</td>
                        <td className="num mono">{Math.round(70 + 175 * (b?.k ?? 0) / m.rounds.length)}</td>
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
