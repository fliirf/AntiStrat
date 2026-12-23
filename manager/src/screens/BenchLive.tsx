// The match from the bench: before every round the manager picks a card (attack or defense, buy),
// sees how the players are holding up, then watches that exact round play out.
import { useCallback, useMemo, useRef, useState } from "react";
import { APPROACHES, atkCallLabel, cardLabel, counterApproach, counterSetup, defCallLabel, masteryOf, readSites, sitesOf, verdict,
  type Approach, type AtkCall, type BuyCall, type DefCall, type Setup, type Site } from "../game/gameplan";
import { MAP_NAMES } from "../game/data/agents";
import { TIMEOUTS, type TimeoutKind } from "../game/mood";
import { Rng } from "../game/rng";
import { lineupFor, MapSim, pickAgents, simTeam } from "../game/sim";
import { styleBias } from "../game/style";
import { halftimeEdge, oppReport, talkContext, TONES, type Tone } from "../game/talks";
import type { Fixture, GameState, MapPlay, RoundLog, SeriesResult, Team, VetoStep } from "../game/types";
import { MatchPoster } from "../components/MatchPoster";
import { agentMap, HOW, nameMap, photoMap, Timeline } from "../components/matchbits";
import { Choice, RoundCard } from "../components/RoundCard";
import { RoundReplay } from "../components/RoundReplay";
import { PageHead, Panel } from "../components/ui";
import { momentum, MomentumBar, VitalStrip } from "../components/Vitals";

const BUY_NAME: Record<string, string> = { pistol: "Pistol", eco: "Hemat", bonus: "Bonus", force: "Force", full: "Full buy" };

export function BenchLive({ g, f, veto, onDone }: { g: GameState; f: Fixture; veto: VetoStep[]; onDone: (r: SeriesResult) => void }) {
  const us: 0 | 1 = f.home === g.userTeamId ? 0 : 1, opp = (1 - us) as 0 | 1;
  const teams = useMemo<[Team, Team]>(() => [g.teams[f.home], g.teams[f.away]], [g, f]);
  const maps = useMemo(() => veto.filter((v) => v.action !== "ban").map((v) => v.map), [veto]);
  const lineups = useMemo<[string[], string[]]>(() => [lineupFor(g, teams[0]), lineupFor(g, teams[1])], [g, teams]);
  const rep = useMemo(() => oppReport(g, teams[us], teams[opp]), [g, teams, us, opp]);
  const names = useMemo(() => nameMap(g, lineups), [g, lineups]), photos = useMemo(() => photoMap(g, lineups), [g, lineups]);
  const rng = useRef(new Rng(g.rngSeed ^ 0x2c1b3c6d));
  const [played, setPlayed] = useState<MapPlay[]>([]);
  const [halftime, setHalftime] = useState<Record<string, string>>({});   // map -> talk summary
  const [watching, setWatching] = useState(false);     // the last round is playing out
  const [ended, setEnded] = useState(false);           // and has reached its end
  const [, bump] = useState(0);
  const redraw = () => bump((x) => x + 1);
  const need = Math.floor(f.bestOf / 2) + 1;
  const series: [number, number] = [0, 0];
  for (const m of played) series[m.score[0] > m.score[1] ? 0 : 1]++;
  const over = Math.max(...series) >= need;
  const mapId = maps[played.length];
  const simRef = useRef<MapSim | null>(null);
  if (!over && mapId && simRef.current?.mapId !== mapId) {
    const big = /^(masters|champions)/.test(f.compId);
    simRef.current = new MapSim(rng.current, simTeam(g, teams[0], lineups[0], mapId, big), simTeam(g, teams[1], lineups[1], mapId, big), mapId, 0,
      styleBias(g, teams[0], teams[1], mapId), us === 0 ? [false, true] : [true, false]);
  }
  const sim = simRef.current;
  const agents = useMemo(() => (mapId ? agentMap(teams, lineups, mapId) : {}), [teams, lineups, mapId]);
  const onEnd = useCallback(() => setEnded(true), []);
  if (over || !sim) return (
    <>
      <PageHead title="Seri selesai" right={<button className="btn primary" onClick={() => onDone({ engine: "ts-interaktif", teams: [teams[0].id, teams[1].id], lineups, maps: played, score: series, winner: series[0] > series[1] ? 0 : 1, veto })}>Lihat laporan ▶</button>} />
      <MatchPoster g={g} f={f} score={series} compact />
    </>
  );

  const rounds = sim.rounds, last = rounds[rounds.length - 1] as RoundLog | undefined;
  const shown = watching && !ended ? rounds.slice(0, -1) : rounds;
  const score = shown.reduce((s, r) => { s[r.winner]++; return s; }, [0, 0] as [number, number]);
  const cur: MapPlay = { ...sim.result(), rounds: shown, score };
  const needTalk = !sim.done && rounds.length === 12 && !halftime[mapId];
  const run = (n: number) => {
    for (let i = 0; i < n && !sim.done; i++) {
      sim.step(rng.current);
      sim.calls[us].buy = undefined;      // a buy order is for one round; tactic cards stay
      if (sim.rounds.length === 12 && !halftime[mapId]) break;   // stop for the half-time talk
    }
    setEnded(n > 1); setWatching(n === 1); redraw();
  };
  const nextMap = () => {
    const mp = sim.result();
    mp.agents = { ...pickAgents(teams[0], mp.map, lineups[0]), ...pickAgents(teams[1], mp.map, lineups[1]) };
    setWatching(false); setEnded(false);
    setPlayed((p) => [...p, mp]);
  };
  const v = last && us !== undefined ? verdict(last, us) : null;

  return (
    <>
      <PageHead title={`${MAP_NAMES[mapId]} ${score[us]}-${score[opp]}`} sub={`Map ${played.length + 1} dari maksimal ${maps.length} · skor seri ${series[us]}-${series[opp]} lawan ${teams[opp].name}`} />
      {watching && last ? (
        <div className="col bench-live" style={{ gap: 12 }}>
          <RoundReplay mapId={mapId} round={last} rounds={rounds} follow lineups={lineups} teams={teams} names={names} photos={photos} agents={agents} duration={5600} us={us} onEnd={onEnd} />
          <div className="bench-go">
            {ended
              ? <button className="btn primary lg" autoFocus onClick={() => (sim.done ? nextMap() : setWatching(false))}>{sim.done ? (series[sim.score[0] > sim.score[1] ? 0 : 1] + 1 >= need ? "Akhiri seri ▶" : "Map berikutnya ▶") : "Siapkan ronde berikutnya ▶"}</button>
              : <button className="btn lg" onClick={() => { setEnded(true); setWatching(sim.done); }}>Lewati animasi</button>}
          </div>
        </div>
      ) : sim.done ? (
        <Panel title="Map selesai"><Timeline m={cur} teams={teams} /><div className="sp" /><button className="btn primary lg" onClick={nextMap}>{series[sim.score[0] > sim.score[1] ? 0 : 1] + 1 >= need ? "Akhiri seri ▶" : "Map berikutnya ▶"}</button></Panel>
      ) : (
        <div className="bench">
          {v && last && (
            <div className={`verdict ${v.tone}`}><b>Ronde {last.no}, {v.title}: {last.winner === us ? "menang" : "kalah"} ({HOW[last.how] ?? last.how})</b><span>{v.why}</span>
              <button className="btn sm" onClick={() => { setEnded(false); setWatching(true); }}>Tonton ulang</button></div>
          )}
          {needTalk ? <HalftimeTalk g={g} lineup={lineups[us]} ctx={{ ...talkContext(g, teams[us], teams[opp]), losing: score[us] < score[opp] }}
            onPick={(tone, edge, per) => {
              sim.extra[us] = edge;
              const good = Object.values(per).filter((x) => x > 0).length;
              setHalftime((h) => ({ ...h, [mapId]: `Team talk "${TONES.find((t) => t.key === tone)!.label}": ${good} dari 5 pemain merespons positif.` }));
            }} /> : <CallDesk sim={sim} us={us} teams={teams} mapId={mapId} scouted={rep ? rep.quality : 0.15} analyst={!!rep} onChange={redraw} onRun={run} onTimeout={(k) => { sim.timeout(us, k, rng.current); redraw(); }} />}
          {halftime[mapId] && rounds.length === 12 && <div className="note">{halftime[mapId]}</div>}
          <Panel title="Kondisi pemain" right={<MomentumBar value={momentum(sim.vitals, us)} left={teams[us]} right={teams[opp]} />}>
            <VitalStrip g={g} lineup={lineups[us]} vitals={sim.vitals[us]} />
          </Panel>
          {rounds.length > 0 && <Panel title="Jalannya map"><Timeline m={cur} teams={teams} /></Panel>}
        </div>
      )}
    </>
  );
}

function CallDesk({ sim, us, teams, mapId, scouted, analyst, onChange, onRun, onTimeout }: {
  sim: MapSim; us: 0 | 1; teams: [Team, Team]; mapId: string; scouted: number; analyst: boolean; onChange: () => void; onRun: (n: number) => void; onTimeout: (k: TimeoutKind) => void;
}) {
  const me = teams[us], opp = (1 - us) as 0 | 1, them = teams[opp];
  const attack = sim.nextAttacker() === us, no = sim.rounds.length + 1;
  const calls = sim.calls[us], ss = sitesOf(mapId), money = sim.money(us);
  const [target, setTarget] = useState<Site | "bebas">(calls.atk?.site ?? "bebas");
  const [tOpen, setTOpen] = useState(false);
  const set = (patch: Partial<typeof calls>) => { sim.calls[us] = { ...calls, ...patch }; onChange(); };
  // what we know about them on the side they play next
  const q = readSites(sim.teams[opp].plan?.atk.sites ?? {}, sim.seen[opp], mapId, scouted), top = [...ss].sort((a, b) => q[b] - q[a])[0];
  const mode = <T extends string>(xs: T[]) => { const m = new Map<T, number>(); xs.slice(-5).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
  const theirAtk = mode(sim.seen[opp].map((r) => r.approach)), theirDef = mode(sim.seen[us].map((r) => r.setup));
  const tipDef: DefCall | null = !analyst ? null : q[top] * ss.length > 1.25 ? { setup: "stack", stackSite: top } : theirAtk[0] ? { setup: counterSetup(theirAtk[0][0]) === "stack" ? "standar" : counterSetup(theirAtk[0][0]) } : null;
  const tipAtk: Approach | null = analyst && theirDef[0] ? counterApproach(theirDef[0][0], "sabar") : null;
  const defCards: DefCall[] = [{ setup: "standar" }, ...ss.map((x) => ({ setup: "stack" as Setup, stackSite: x })), { setup: "agresif" }, { setup: "retake" }];
  const sameDef = (a?: DefCall, b?: DefCall | null) => !!a && !!b && a.setup === b.setup && (a.setup !== "stack" || a.stackSite === b.stackSite);
  const pickAtk = (approach: Approach, site = target) => set({ atk: { approach, ...(site === "bebas" ? {} : { site }) } });
  const intel = sim.intel?.round === no && sim.intel.team === us ? sim.intel : null;
  const chosen = attack ? (calls.atk ? atkCallLabel(calls.atk) : null) : calls.def ? defCallLabel(calls.def) : null;
  const st = me.tactics.cardStats;
  return (
    <section className="desk">
      <header className="desk-h">
        <div><h2>Ronde {no}: kita {attack ? "attack" : "defense"}</h2><span className="muted">{chosen ? "Kartu tetap dipakai sampai kamu ganti." : "Pilih kartu, atau biarkan IGL yang memilih."}</span></div>
        <div className="desk-read">
          {attack ? (
            <><span className="muted">Defense {them.short} belakangan</span>
              <span className="row wrap">{theirDef.length ? theirDef.map(([k, n]) => <span key={k} className="badge">{cardLabel(k)} {n}x</span>) : <span className="faint">belum terbaca</span>}</span></>
          ) : (
            <><span className="muted">Perkiraan {them.short} ke site</span>
              <span className="reads">{ss.map((x) => <span key={x} className={x === top ? "top" : ""}><b>{x}</b><i style={{ height: `${Math.round(40 * q[x])}px` }} /><em>{Math.round(100 * q[x])}%</em></span>)}</span></>
          )}
        </div>
      </header>
      {intel && <div className="note good"><b>Hasil baca lawan:</b> {intel.text}</div>}
      {attack && (
        <div className="row wrap" style={{ gap: 10 }}><span className="muted">Target</span>
          <Choice<Site | "bebas"> label="Target site" value={target} options={[...ss.map((x) => [x, `Site ${x}`] as [Site, string]), ["bebas", "Bebas"]]}
            onChange={(x) => { setTarget(x); if (calls.atk) pickAtk(calls.atk.approach, x); }} />
          {target === "bebas" && <span className="faint">Site ditentukan sesuai situasi. Default bisa menemukan site yang kosong.</span>}</div>
      )}
      <div className="deck">
        <div className={`rc igl ${chosen ? "" : "on"}`}>
          <button type="button" className="rc-b" aria-pressed={!chosen} onClick={() => set(attack ? { atk: undefined } : { def: undefined })}>
            <span className="rc-name">Serahkan ke IGL</span><span className="rc-help">IGL memilih dari kartu andalan di layar Strategi, menyesuaikan dengan lawan.</span>
          </button>
        </div>
        {attack ? (Object.keys(APPROACHES) as Approach[]).map((a) => {
          const c: AtkCall = { approach: a, ...(target === "bebas" ? {} : { site: target }) };
          return <RoundCard key={a} mapId={mapId} atk={c} on={calls.atk?.approach === a} onPick={() => pickAtk(a)} mastery={masteryOf(me, a)} record={st?.[a]} tip={tipAtk === a ? "Saran analis" : undefined} />;
        }) : defCards.map((c) => (
          <RoundCard key={defCallLabel(c)} mapId={mapId} def={c} on={sameDef(calls.def, c)} onPick={() => set({ def: c })} mastery={masteryOf(me, c.setup)} record={st?.[c.setup]} tip={sameDef(c, tipDef) ? "Saran analis" : undefined} />
        ))}
      </div>
      <footer className="desk-f">
        <div className="row wrap" style={{ gap: 10 }}>
          <span className="muted">Beli</span>
          {money.fixed ? <span>{no > 24 ? "Overtime, uang direset" : "Ronde pistol, semua mulai sama"}</span> : <>
            <Choice<BuyCall | "auto"> label="Beli" value={calls.buy ?? "auto"} options={[["auto", `Otomatis (${BUY_NAME[money.auto]})`], ["force", "Force"], ["save", "Hemat"]]} onChange={(b) => set({ buy: b === "auto" ? undefined : b })} />
            <span className="faint">rata-rata ${money.credits.toLocaleString("en-US")} per pemain</span></>}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn" disabled={sim.timeouts[us] <= 0} aria-expanded={tOpen} onClick={() => setTOpen(!tOpen)}>Timeout ({sim.timeouts[us]})</button>
          <button className="btn" onClick={() => onRun(3)}>Lompat 3 ronde</button>
          <button className="btn" onClick={() => onRun(99)}>Sampai akhir map</button>
          <button className="btn primary lg" onClick={() => onRun(1)}>{chosen ? `Main ${chosen} ▶` : "Mainkan ronde ▶"}</button>
        </div>
      </footer>
      {tOpen && sim.timeouts[us] > 0 && (
        <div className="touts">{TIMEOUTS.map((t) => <button key={t.key} type="button" onClick={() => { onTimeout(t.key); setTOpen(false); }}><b>{t.label}</b><span>{t.help}</span></button>)}</div>
      )}
      {sim.lossRun[us] >= 3 && !tOpen && sim.timeouts[us] > 0 && <div className="note warn">Kalah {sim.lossRun[us]} ronde beruntun, tim mulai goyah. Timeout bisa memutusnya.</div>}
    </section>
  );
}

function HalftimeTalk({ g, lineup, ctx, onPick }: { g: GameState; lineup: string[]; ctx: ReturnType<typeof talkContext>; onPick: (tone: Tone, edge: number, per: Record<string, number>) => void }) {
  return (
    <Panel title="Jeda half: team talk">
      <div className="row wrap">
        {TONES.map((t) => <button key={t.key} className="btn" onClick={() => { const r = halftimeEdge(g, lineup, t.key, ctx); onPick(t.key, r.edge, r.per); }}>{t.label}</button>)}
      </div>
      <div className="faint" style={{ fontSize: 13, marginTop: 6 }}>Reaksi pemain menentukan performa di half kedua. {ctx.losing ? "Kita tertinggal." : "Kita unggul atau imbang."}</div>
    </Panel>
  );
}
