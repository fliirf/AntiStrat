// 2D round replay: an abstract top-down map (spawns, lanes, sites) with player dots that move, trade
// kills in the logged order, plant and defuse. Positions are reconstructed from the round log (kill
// order, plant timing, winner), so it is an illustration of what the engine decided, not a recording.
import { useEffect, useMemo, useRef, useState } from "react";
import { MAP_NAMES } from "../game/data/agents";
import type { RoundLog, Team } from "../game/types";

type P = [number, number];
interface Layout { sites: Record<string, P>; mid: P; atk: P; def: P; walls: [number, number, number, number][] }

// Abstract layouts (not real map art): 2 or 3 sites, a mid, and a few blocking walls per map.
const LAYOUTS: Record<string, Layout> = {
  ascent: { sites: { A: [22, 24], B: [78, 26] }, mid: [50, 48], atk: [50, 92], def: [50, 7], walls: [[34, 30, 10, 26], [58, 32, 8, 24], [10, 52, 22, 6], [70, 54, 20, 6]] },
  bind: { sites: { A: [20, 30], B: [80, 30] }, mid: [50, 55], atk: [50, 92], def: [50, 6], walls: [[30, 20, 40, 10], [42, 40, 16, 30], [8, 60, 18, 6], [74, 60, 18, 6]] },
  breeze: { sites: { A: [18, 22], B: [82, 22] }, mid: [50, 44], atk: [50, 93], def: [50, 6], walls: [[30, 30, 8, 30], [62, 30, 8, 30], [42, 62, 16, 6]] },
  corrode: { sites: { A: [24, 20], B: [76, 24] }, mid: [48, 50], atk: [50, 92], def: [50, 7], walls: [[36, 24, 8, 24], [56, 34, 10, 20], [14, 46, 18, 8], [68, 48, 18, 8]] },
  haven: { sites: { A: [16, 24], B: [50, 20], C: [84, 26] }, mid: [50, 52], atk: [50, 92], def: [50, 6], walls: [[28, 30, 8, 30], [64, 30, 8, 30], [40, 36, 20, 6]] },
  lotus: { sites: { A: [16, 28], B: [50, 22], C: [84, 28] }, mid: [50, 56], atk: [50, 92], def: [50, 6], walls: [[30, 34, 6, 26], [64, 34, 6, 26], [42, 40, 16, 8]] },
  pearl: { sites: { A: [20, 22], B: [80, 22] }, mid: [50, 46], atk: [50, 92], def: [50, 6], walls: [[34, 26, 32, 8], [30, 50, 8, 22], [62, 50, 8, 22]] },
};
const DEFAULT: Layout = LAYOUTS.ascent;

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const jit = (p: P, seed: number, r = 5): P => [p[0] + (((seed % 97) / 97) - 0.5) * 2 * r, p[1] + ((((seed >> 7) % 89) / 89) - 0.5) * 2 * r];

/** Waypoints [time, position] for each player, plus death times and the plant. */
function plan(mapId: string, r: RoundLog, lineups: [string[], string[]]) {
  const L = LAYOUTS[mapId] ?? DEFAULT;
  const siteKeys = Object.keys(L.sites);
  const site = siteKeys[hash(`${mapId}:${r.no}`) % siteKeys.length];
  const target = L.sites[site];
  const atk = lineups[r.attacker], def = lineups[1 - r.attacker];
  const feed = r.feed ?? [];
  const n = feed.length;
  const killT = feed.map((_, i) => 0.3 + 0.6 * ((i + 1) / (n + 1)));
  const firstKill = killT[0] ?? 0.5;
  const deathT: Record<string, number> = {};
  feed.forEach(([, v], i) => { deathT[v] = killT[i]; });
  const plantT = r.planted ? (r.plantAfter == null ? 0.55 : r.plantAfter === 0 ? 0.28 : (killT[r.plantAfter - 1] ?? 0.6) + 0.02) : null;
  const way: Record<string, [number, P][]> = {};
  atk.forEach((id, i) => {
    const h = hash(id + r.no);
    const lurk = i === 4 && siteKeys.length > 1;
    const stage = lurk ? jit(L.mid, h, 6) : jit(lerp(L.atk, target, 0.55), h, 6);
    way[id] = [[0, jit(L.atk, h, 4)], [0.22, stage], [Math.max(0.3, firstKill - 0.02), lerp(stage, target, 0.6)], [0.85, jit(target, h, 10)]];
  });
  def.forEach((id, i) => {
    const h = hash(id + r.no);
    const home = i === 2 ? L.mid : L.sites[siteKeys[i % siteKeys.length]];
    const hold = jit(home, h, 9);
    const rotate = home === target ? hold : jit(lerp(home, target, 0.75), h, 9);
    way[id] = [[0, jit(L.def, h, 4)], [0.2, hold], [firstKill + 0.04, hold], [Math.min(0.95, firstKill + 0.3), rotate]];
  });
  return { L, site, target, way, deathT, killT, plantT, feed, atk };
}

function posAt(w: [number, P][], t: number): P {
  if (t <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) if (t <= w[i][0]) return lerp(w[i - 1][1], w[i][1], (t - w[i - 1][0]) / Math.max(1e-6, w[i][0] - w[i - 1][0]));
  return w[w.length - 1][1];
}

export function RoundReplay({ mapId, round, lineups, teams, names, autoplay = true, duration = 2600, compact = false }: {
  mapId: string; round: RoundLog; lineups: [string[], string[]]; teams: Team[]; names: Record<string, string>;
  autoplay?: boolean; duration?: number; compact?: boolean;
}) {
  const pl = useMemo(() => plan(mapId, round, lineups), [mapId, round, lineups]);
  const [t, setT] = useState(autoplay ? 0 : 1);
  const [playing, setPlaying] = useState(autoplay);
  const raf = useRef<number | null>(null);
  useEffect(() => { setT(autoplay ? 0 : 1); setPlaying(autoplay); }, [round, autoplay]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / duration; last = now;
      setT((x) => { const nx = Math.min(1, x + dt); if (nx >= 1) setPlaying(false); return nx; });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [playing, duration]);
  if (!round.feed) return <div className="empty">Replay 2D tidak tersedia untuk round ini (save lama).</div>;
  const { L, site, target, way, deathT, killT, plantT, feed, atk } = pl;
  const color = (id: string) => (lineups[0].includes(id) ? teams[0].colors[0] : teams[1].colors[0]);
  const ids = [...lineups[0], ...lineups[1]];
  const doneKills = feed.filter((_, i) => killT[i] <= t);
  const flash = feed.map((f, i) => ({ f, dt: t - killT[i] })).filter((x) => x.dt >= 0 && x.dt < 0.06);
  const defused = round.how === "defuse" && t > 0.93;
  const boom = round.how === "detonate" && round.planted && t > 0.95;
  return (
    <div className={compact ? "replay compact" : "replay"}>
      <svg viewBox="0 0 100 100" className="replay-map" role="img" aria-label={`Replay round ${round.no} di ${MAP_NAMES[mapId] ?? mapId}`}>
        <rect x={0} y={0} width={100} height={100} rx={3} className="rp-bg" />
        {Object.values(L.sites).map((p, i) => <path key={i} d={`M${L.atk[0]} ${L.atk[1]} Q ${L.mid[0]} ${L.mid[1]} ${p[0]} ${p[1]} M${L.def[0]} ${L.def[1]} L ${p[0]} ${p[1]}`} className="rp-lane" />)}
        {L.walls.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx={1.5} className="rp-wall" />)}
        {Object.entries(L.sites).map(([k, p]) => (
          <g key={k}>
            <circle cx={p[0]} cy={p[1]} r={9} className={`rp-site ${k === site ? "on" : ""}`} />
            <text x={p[0]} y={p[1] + 2.2} textAnchor="middle" className="rp-label">{k}</text>
          </g>
        ))}
        <text x={L.atk[0]} y={L.atk[1] + 5} textAnchor="middle" className="rp-small">spawn attack</text>
        <text x={L.def[0]} y={L.def[1] - 2} textAnchor="middle" className="rp-small">spawn defense</text>
        {plantT !== null && t >= plantT && (
          <g>
            <circle cx={target[0]} cy={target[1]} r={boom ? 14 : 2.4} className={boom ? "rp-boom" : defused ? "rp-spike off" : "rp-spike"} />
            {!boom && <text x={target[0]} y={target[1] - 4} textAnchor="middle" className="rp-small">{defused ? "defused" : "spike"}</text>}
          </g>
        )}
        {flash.map(({ f }, i) => { const a = posAt(way[f[0]], t), b = posAt(way[f[1]], t); return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="rp-shot" stroke={color(f[0])} />; })}
        {ids.map((id) => {
          const dead = deathT[id] !== undefined && t >= deathT[id];
          const p = posAt(way[id], dead ? deathT[id] : t);
          return dead
            ? <g key={id} opacity={0.75}><path d={`M${p[0] - 1.6} ${p[1] - 1.6} L${p[0] + 1.6} ${p[1] + 1.6} M${p[0] + 1.6} ${p[1] - 1.6} L${p[0] - 1.6} ${p[1] + 1.6}`} stroke={color(id)} strokeWidth={0.8} /></g>
            : <g key={id}>
                <circle cx={p[0]} cy={p[1]} r={2.1} fill={color(id)} className={atk.includes(id) ? "rp-dot atk" : "rp-dot"} />
                {!compact && <text x={p[0]} y={p[1] - 3} textAnchor="middle" className="rp-name">{names[id]}</text>}
              </g>;
        })}
      </svg>
      <div className="replay-side">
        <div className="row between" style={{ fontSize: 12 }}>
          <span className="faint">R{round.no} · {teams[round.attacker].short} attack ke {site}</span>
          <span className="row" style={{ gap: 4 }}>
            <button className="btn sm" onClick={() => { if (t >= 1) setT(0); setPlaying((x) => !x); }} aria-label={playing ? "Jeda" : "Putar"}>{playing ? "❚❚" : "▶"}</button>
          </span>
        </div>
        <div className="col" style={{ gap: 3, marginTop: 6 }}>
          {doneKills.map(([k, v], i) => (
            <div key={i} className="killrow"><b style={{ color: color(k) }}>{names[k]}</b><span className="faint">⌖</span><span style={{ color: color(v) }}>{names[v]}</span>
              {i === 0 && <span className="faint" style={{ marginLeft: "auto", fontSize: 11 }}>first blood</span>}
              {i > 0 && feed[i - 1][0] === v && <span className="accent" style={{ marginLeft: "auto", fontSize: 11 }}>trade</span>}
            </div>
          ))}
          {plantT !== null && t >= plantT && <div className="killrow faint">Spike ditanam di {site}</div>}
          {t >= 1 && <div className="killrow"><b style={{ color: teams[round.winner].colors[0] }}>{teams[round.winner].short}</b>&nbsp;menang round</div>}
        </div>
      </div>
    </div>
  );
}
