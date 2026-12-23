// Nerves on screen: heart rate, mood and momentum for both teams (mood.ts).
import { moodOf, MOODS, type Mood, type Vital } from "../game/mood";
import type { GameState, MapPlay, Team } from "../game/types";
import { Portrait } from "./ui";

const MOUTH: Record<Mood, string> = {
  api: "M6 11.5 Q10 16.5 14 11.5 Z", pede: "M6.5 12 Q10 15 13.5 12", fokus: "M7 13 H13", tegang: "M6.5 13.5 L8.2 12 L10 13.5 L11.8 12 L13.5 13.5", frustrasi: "M6.5 14.2 Q10 11.2 13.5 14.2", goyah: "M8 14 a2 1.7 0 1 0 4 0 a2 1.7 0 1 0 -4 0",
};
const BROW: Record<Mood, string> = { api: "M5 6 L8.5 7 M15 6 L11.5 7", pede: "", fokus: "", tegang: "M5.5 6.6 L8.3 5.6 M14.5 6.6 L11.7 5.6", frustrasi: "M5 5.4 L8.5 7.2 M15 5.4 L11.5 7.2", goyah: "M5.2 7 L8.2 5.2 M14.8 7 L11.8 5.2" };
export function MoodFace({ mood, size = 20 }: { mood: Mood; size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} className={`face ${MOODS[mood].tone}`} role="img" aria-label={MOODS[mood].label}>
      <circle cx={10} cy={10} r={8.4} /><path d={BROW[mood]} /><path d={MOUTH[mood]} className="mouth" />
      <circle cx={7} cy={8.8} r={0.9} className="eye" /><circle cx={13} cy={8.8} r={0.9} className="eye" />
    </svg>
  );
}

const hrTone = (hr: number) => (hr >= 145 ? "bad" : hr >= 122 ? "warn" : "good");
const BEAT = "l6 0 l2 -3 l2 3 l3 0 l2 3 l3 -14 l3 17 l2 -6 l4 0 l3 -4 l3 4 l7 0";
/** A moving ECG trace that beats at the player's real rate. */
export function HeartLine({ hr }: { hr: number }) {
  return (
    <svg viewBox="0 0 80 24" className={`ecg ${hrTone(hr)}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 14 ${BEAT} ${BEAT} ${BEAT}`} style={{ animationDuration: `${(60 / hr).toFixed(2)}s` }} />
    </svg>
  );
}
export const Bpm = ({ hr }: { hr: number }) => <span className={`bpm ${hrTone(hr)}`}><b>{Math.round(hr)}</b> bpm</span>;

/** Momentum -100..100 from side `us`: whose players believe right now. */
export const momentum = (v: [Vital[], Vital[]], us: 0 | 1) => {
  const m = (t: 0 | 1) => v[t].reduce((s, x) => s + x.conf - 0.35 * x.stress, 0) / 5;
  return Math.max(-100, Math.min(100, 1.6 * (m(us) - m((1 - us) as 0 | 1))));
};
export function MomentumBar({ value, left, right }: { value: number; left: Team; right: Team }) {
  const pct = 50 + value / 2;
  return (
    <div className="momentum">
      <span>{left.short}</span>
      <span className="track" role="img" aria-label={`Momentum ${Math.round(pct)}% untuk ${left.short}`}><i style={{ width: `${pct}%` }} /><em /></span>
      <span>{right.short}</span>
      <b>{value > 18 ? `Momentum di ${left.short}` : value < -18 ? `Momentum di ${right.short}` : "Seimbang"}</b>
    </div>
  );
}

/** Our five in full, the opponents in one line each. */
export function VitalStrip({ g, lineup, vitals }: { g: GameState; lineup: string[]; vitals: Vital[] }) {
  return (
    <div className="vitals">
      {lineup.map((id, i) => {
        const v = vitals[i], m = moodOf(v), p = g.players[id];
        return (
          <div key={id} className="vital">
            <Portrait p={p} size={44} />
            <div className="vital-n"><b className="ellipsis">{p.handle}</b><span className={`row ${MOODS[m].tone}`} style={{ gap: 5 }}><MoodFace mood={m} size={17} />{MOODS[m].label}</span></div>
            <HeartLine hr={v.hr} />
            <Bpm hr={v.hr} />
          </div>
        );
      })}
    </div>
  );
}

/** Average heart rate per team over a map, with each player's peak below. */
export function HeartChart({ g, m, teams, lineups }: { g: GameState; m: MapPlay; teams: Team[]; lineups: [string[], string[]] }) {
  const rs = m.rounds.filter((r) => r.hr);
  if (rs.length < 2) return null;
  const W = 640, H = 150, x = (i: number) => 34 + (i / (rs.length - 1)) * (W - 90), y = (v: number) => H - 20 - ((v - 70) / 100) * (H - 30);
  const avg = (r: (typeof rs)[number], t: 0 | 1) => r.hr![t].reduce((a, b) => a + b, 0) / 5;
  const dl = (t: 0 | 1) => rs.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(avg(r, t)).toFixed(1)}`).join(" ");
  const ends = ([0, 1] as const).map((t) => y(avg(rs[rs.length - 1], t)));
  if (Math.abs(ends[0] - ends[1]) < 15) { const up = ends[0] <= ends[1] ? 0 : 1, mid = (ends[0] + ends[1]) / 2; ends[up] = mid - 8; ends[1 - up] = mid + 8; }
  const peaks = lineups.flatMap((l, t) => l.map((id, i) => ({ id, t, v: Math.max(...rs.map((r) => r.hr![t][i])) }))).sort((a, b) => b.v - a.v);
  const hot = peaks[0], cool = peaks[peaks.length - 1];
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="hrchart" role="img" aria-label="Rata-rata detak jantung per tim tiap ronde">
        {[80, 120, 160].map((v) => <g key={v}><line x1={34} x2={W - 56} y1={y(v)} y2={y(v)} /><text x={28} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        {rs.map((r, i) => (r.no === 12 ? <line key="h" x1={x(i)} x2={x(i)} y1={6} y2={H - 20} className="half" /> : null))}
        <path d={dl(0)} className="t0" /><path d={dl(1)} className="t1" />
        {([0, 1] as const).map((t) => <text key={t} x={W - 50} y={ends[t] + 4} className={`l${t}`}>{teams[t].short}</text>)}
      </svg>
      <div className="muted" style={{ marginTop: 6 }}>Paling tegang: <b>{g.players[hot.id]?.handle}</b> ({hot.v} bpm). Paling tenang: <b>{g.players[cool.id]?.handle}</b> (puncak {cool.v} bpm).</div>
    </>
  );
}
