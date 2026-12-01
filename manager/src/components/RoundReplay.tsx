// 2D round replay on schematic real-map layouts (game/data/maplayouts.ts). Players walk the map's
// lanes (attack routes from the round's game plan: site, approach; defense setup), agents use their
// utility (smokes, flashes, recon, mollies, walls, sentinel traps) at the moments an execute or a
// retake would, every player has a vision cone, and the viewer can watch with fog of war from one
// team's eyes. Kills, plant and defuse follow the engine's round log in order and timing, so this
// is a reconstruction of what the engine decided, not a recording.
import { useEffect, useMemo, useRef, useState } from "react";
import { agentClass, MAP_NAMES } from "../game/data/agents";
import { layoutOf, path, siteNode, type MapLayout, type Pt } from "../game/data/maplayouts";
import type { RoundLog, Team } from "../game/types";

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const jit = (p: Pt, seed: number, r = 3): Pt => [p[0] + (((seed % 97) / 97) - 0.5) * 2 * r, p[1] + ((((seed >> 7) % 89) / 89) - 0.5) * 2 * r];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

type Way = [number, Pt][];
type UtilKind = "smoke" | "flash" | "recon" | "molly" | "wall" | "turret" | "trip";
interface Util { kind: UtilKind; side: 0 | 1; at: Pt; to?: Pt; t0: number; t1: number; by: string }

// what each agent brings (kept small: the pieces that read on a minimap)
const KIT: Record<string, UtilKind[]> = {
  Omen: ["smoke", "smoke"], Brimstone: ["smoke", "smoke", "smoke", "molly"], Astra: ["smoke", "smoke", "smoke"], Harbor: ["wall", "smoke"], Clove: ["smoke", "smoke"], Viper: ["wall", "smoke", "molly"],
  Sova: ["recon", "molly"], Breach: ["flash", "flash"], Skye: ["flash", "recon"], "KAY/O": ["flash", "molly"], Fade: ["recon"], Gekko: ["flash", "molly"], Tejo: ["recon", "molly"],
  Phoenix: ["flash", "molly"], Reyna: ["flash"], Yoru: ["flash"], Raze: ["molly"], Jett: ["smoke"], Neon: ["wall"], Iso: ["wall"], Waylay: [],
  Killjoy: ["turret", "molly"], Cypher: ["trip", "smoke"], Sage: ["wall", "molly"], Chamber: ["trip"], Deadlock: ["trip", "wall"], Vyse: ["trip", "wall"], Veto: ["trip"],
};
const kitOf = (agent?: string): UtilKind[] => (agent ? KIT[agent] ?? (agentClass(agent) === "controller" ? ["smoke", "smoke"] : agentClass(agent) === "initiator" ? ["flash"] : []) : []);

/** Points along a node path, timed from t0 to t1 by distance. */
function along(pts: Pt[], t0: number, t1: number): Way {
  const seg = pts.slice(1).map((p, i) => dist(pts[i], p));
  const tot = seg.reduce((a, b) => a + b, 0) || 1;
  const out: Way = [[t0, pts[0]]];
  let acc = 0;
  seg.forEach((d, i) => { acc += d; out.push([t0 + (t1 - t0) * (acc / tot), pts[i + 1]]); });
  return out;
}
const nodesPts = (L: MapLayout, ids: string[], seed: number, r = 2.5) => ids.map((n, i) => (i === 0 || i === ids.length - 1 ? L.nodes[n] : jit(L.nodes[n], seed + i * 31, r)));

function posAt(w: Way, t: number): Pt {
  if (t <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) if (t <= w[i][0]) return lerp(w[i - 1][1], w[i][1], (t - w[i - 1][0]) / Math.max(1e-6, w[i][0] - w[i - 1][0]));
  return w[w.length - 1][1];
}

const EXEC: Record<string, number> = { rush: 0.22, default: 0.42, split: 0.34, fake: 0.46, lurk: 0.38 };

/** Reconstruct the round: routes, holds, utility, death times, plant. */
function build(mapId: string, r: RoundLog, lineups: [string[], string[]], agents: Record<string, string>) {
  const L = layoutOf(mapId);
  const siteKeys = Object.keys(L.sites);
  const site = r.site && L.sites[r.site] ? r.site : siteKeys[hash(`${mapId}:${r.no}`) % siteKeys.length];
  const S = L.sites[site];
  const target = siteNode(L, site);
  const approach = r.plan?.[0] ?? "default", setup = r.plan?.[1] ?? "standar";
  const atk = lineups[r.attacker], def = lineups[1 - r.attacker];
  const A = r.attacker, D = (1 - r.attacker) as 0 | 1;
  const feed = r.feed ?? [];
  const tE = EXEC[approach] ?? 0.4;
  // kills spread from the first contact to the end of the round
  const n = feed.length;
  const firstContact = approach === "rush" ? tE + 0.04 : setup === "agresif" ? 0.24 : tE + 0.02;
  const killT = feed.map((_, i) => Math.min(0.93, firstContact + (0.9 - firstContact) * (i / Math.max(1, n))));
  const deathT: Record<string, number> = {};
  feed.forEach(([, v], i) => { deathT[v] = killT[i]; });
  const plantT = r.planted ? (r.plantAfter == null ? tE + 0.12 : r.plantAfter === 0 ? tE + 0.06 : Math.min(0.85, (killT[r.plantAfter - 1] ?? 0.6) + 0.03)) : null;
  const way: Record<string, Way> = {};
  const others = siteKeys.filter((k) => k !== site);
  // ---- attack routes
  atk.forEach((id, i) => {
    const h = hash(id + r.no);
    const stages = L.stage[site] ?? [target];
    let stage = stages[approach === "split" ? i % stages.length : approach === "rush" ? 0 : (i + h) % stages.length];
    const lurk = approach === "lurk" && i === 4 && others.length;
    const fake = approach === "fake" && others.length;
    const end = jit(S.plant, h, 5);
    if (lurk) {
      const o = L.stage[others[0]]?.[0] ?? L.mid ?? L.atk;
      const p1 = path(L, L.atk, o);
      const p2 = path(L, o, target);
      way[id] = [...along(nodesPts(L, p1, h), 0, tE + 0.05), ...along([...nodesPts(L, p2, h).slice(0, -1), end], tE + 0.25, 0.9).slice(1)];
      return;
    }
    if (fake) {
      const o = L.stage[others[0]]?.[(i + 1) % (L.stage[others[0]]?.length || 1)] ?? L.atk;
      const p1 = path(L, L.atk, o);
      const back = path(L, o, stage);
      way[id] = [...along(nodesPts(L, p1, h), 0, 0.26), ...along(nodesPts(L, back, h), 0.3, tE).slice(1), [Math.min(0.92, tE + 0.14), end]];
      return;
    }
    if (approach === "default" && i % 2 === 1 && L.mid) stage = stages.includes(L.mid) ? stage : stage;
    const p = path(L, L.atk, stage);
    const tStage = approach === "rush" ? tE - 0.02 : tE - 0.04;
    way[id] = [...along(nodesPts(L, p, h), 0, tStage), [Math.min(0.92, tE + 0.1 + i * 0.015), end]];
  });
  // ---- defense: holds from the setup, then rotate to the hit site
  const holds: { node: string; spot: Pt }[] = [];
  const sitesSpots = (k: string) => L.sites[k].holds.map((spot) => ({ node: siteNode(L, k), spot }));
  const stackOn = r.read ? site : setup === "stack" ? others[0] ?? site : undefined;
  if (stackOn) { holds.push(...sitesSpots(stackOn), { node: siteNode(L, stackOn), spot: jit(L.sites[stackOn].plant, 7, 4) }); for (const k of siteKeys) if (k !== stackOn) holds.push(sitesSpots(k)[0]); }
  else if (setup === "retake") { for (const k of siteKeys) holds.push(sitesSpots(k)[0]); holds.push({ node: L.def, spot: jit(L.nodes[L.def], 3, 5) }, { node: L.def, spot: jit(L.nodes[L.def], 9, 5) }); }
  else if (setup === "agresif") { for (const k of siteKeys) { const st = L.stage[k]?.[0]; holds.push({ node: st ?? siteNode(L, k), spot: L.nodes[st ?? siteNode(L, k)] }); } for (const k of siteKeys) holds.push(sitesSpots(k)[1]); }
  else { for (const k of siteKeys) holds.push(...sitesSpots(k)); if (L.mid) holds.splice(2, 0, { node: L.mid, spot: L.nodes[L.mid] }); }
  const rotT = Math.min(0.8, Math.max(firstContact, tE) + 0.04);
  def.forEach((id, i) => {
    const h = hash(id + r.no);
    const hd = holds[i % holds.length];
    const hold = jit(hd.spot, h, 2.5);
    const toHold = path(L, L.def, hd.node);
    const w: Way = [...along([...nodesPts(L, toHold, h).slice(0, -1), hold], 0, 0.16)];
    const onSite = dist(hold, S.plant) < 16;
    if (!onSite) {
      const rot = path(L, hd.node, target);
      const dest = jit(r.planted ? lerp(S.chokes[0] ?? S.plant, S.plant, 0.4) : S.holds[i % S.holds.length], h, 3);
      w.push([rotT, hold], ...along([...nodesPts(L, rot, h).slice(0, -1), dest], rotT, Math.min(0.95, rotT + 0.22)).slice(1));
    } else w.push([0.95, hold]);
    way[id] = w;
  });
  // ---- utility
  const util: Util[] = [];
  const atkTo = (L.stage[site] ?? []).map((s) => L.nodes[s]);
  atk.forEach((id) => {
    const kit = kitOf(agents[id]);
    let s = 0;
    kit.forEach((k, j) => {
      const from = posAt(way[id], tE);
      if (k === "smoke") { const spots = [...S.holds, ...S.chokes]; util.push({ kind: k, side: A, at: jit(spots[(s++ + hash(id)) % spots.length], hash(id) + j, 1.5), t0: tE - 0.03, t1: tE + 0.32, by: id }); }
      if (k === "flash") util.push({ kind: k, side: A, at: lerp(from, S.plant, 0.45), t0: tE + 0.01 + j * 0.02, t1: tE + 0.04 + j * 0.02, by: id });
      if (k === "recon") util.push({ kind: k, side: A, at: S.plant, t0: tE - 0.08, t1: tE - 0.02, by: id });
      if (k === "wall") util.push({ kind: k, side: A, at: S.chokes[0] ?? S.plant, to: S.holds[0] ?? S.plant, t0: tE - 0.02, t1: tE + 0.3, by: id });
      if (k === "molly" && plantT !== null) util.push({ kind: k, side: A, at: jit(S.plant, hash(id), 1.5), t0: Math.min(0.9, plantT + 0.12), t1: Math.min(0.98, plantT + 0.22), by: id });
    });
  });
  if (approach === "fake" && others.length) { const o = L.sites[others[0]]; util.push({ kind: "smoke", side: A, at: o.holds[0], t0: 0.2, t1: 0.42, by: atk[0] }, { kind: "flash", side: A, at: o.chokes[0] ?? o.plant, t0: 0.25, t1: 0.28, by: atk[0] }); }
  def.forEach((id, i) => {
    const kit = kitOf(agents[id]);
    const hd = holds[i % holds.length];
    const home = Object.entries(L.sites).find(([k]) => siteNode(L, k) === hd.node)?.[1] ?? S;
    kit.forEach((k, j) => {
      if (k === "turret") util.push({ kind: k, side: D, at: jit(home.plant, hash(id), 3), t0: 0.12, t1: deathT[id] ?? 1, by: id });
      if (k === "trip") util.push({ kind: k, side: D, at: home.chokes[0] ?? home.plant, to: lerp(home.chokes[0] ?? home.plant, home.plant, 0.25), t0: 0.12, t1: 1, by: id });
      if (k === "molly") util.push({ kind: k, side: D, at: atkTo[j % Math.max(1, atkTo.length)] ?? S.chokes[0] ?? S.plant, t0: tE + 0.03, t1: tE + 0.12, by: id });
      if (k === "smoke" && plantT !== null) util.push({ kind: k, side: D, at: jit(lerp(S.plant, S.chokes[j % S.chokes.length] ?? S.plant, 0.6), hash(id), 1), t0: plantT + 0.06, t1: Math.min(1, plantT + 0.3), by: id });
      if (k === "flash" && plantT !== null) util.push({ kind: k, side: D, at: S.plant, t0: plantT + 0.12, t1: plantT + 0.15, by: id });
      if (k === "wall" && plantT === null) util.push({ kind: k, side: D, at: S.chokes[0] ?? S.plant, to: lerp(S.chokes[0] ?? S.plant, S.plant, 0.5), t0: tE, t1: tE + 0.25, by: id });
    });
  });
  // utility only from players still alive when it is thrown
  const live = util.filter((u) => deathT[u.by] === undefined || deathT[u.by] > u.t0);
  return { L, site, S, way, deathT, killT, plantT, feed, atk, def, util: live, approach, setup, tE };
}

/** Segment from a to b passes through a smoke? */
const blocked = (a: Pt, b: Pt, smokes: Pt[]) => smokes.some((c) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2));
  return dist([a[0] + u * dx, a[1] + u * dy], c) < 4.2;
});

const APPROACH_LABEL: Record<string, string> = { rush: "eksekusi cepat", default: "default", split: "split", fake: "fake", lurk: "lurk" };
const SETUP_LABEL: Record<string, string> = { standar: "standar", stack: "stack", agresif: "agresif", retake: "retake" };

export function RoundReplay({ mapId, round, lineups, teams, names, agents = {}, autoplay = true, duration = 2600, compact = false }: {
  mapId: string; round: RoundLog; lineups: [string[], string[]]; teams: Team[]; names: Record<string, string>; agents?: Record<string, string>;
  autoplay?: boolean; duration?: number; compact?: boolean;
}) {
  const pl = useMemo(() => build(mapId, round, lineups, agents), [mapId, round, lineups, agents]);
  const [t, setT] = useState(autoplay ? 0 : 1);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  const [pov, setPov] = useState<-1 | 0 | 1>(-1);
  const raf = useRef<number | null>(null);
  useEffect(() => { setT(autoplay ? 0 : 1); setPlaying(autoplay); }, [round, autoplay]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / (duration * 1.6)) * speed; last = now;
      setT((x) => { const nx = Math.min(1, x + dt); if (nx >= 1) setPlaying(false); return nx; });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [playing, duration, speed]);
  if (!round.feed) return <div className="empty">Replay 2D tidak tersedia untuk round ini (save lama).</div>;
  const { L, site, S, way, deathT, killT, plantT, feed, atk, util, approach, setup } = pl;
  const color = (id: string) => (lineups[0].includes(id) ? teams[0].colors[0] : teams[1].colors[0]);
  const sideOf = (id: string): 0 | 1 => (lineups[0].includes(id) ? 0 : 1);
  const ids = [...lineups[0], ...lineups[1]];
  const alive = (id: string) => deathT[id] === undefined || t < deathT[id];
  const pos = (id: string) => posAt(way[id], alive(id) ? t : deathT[id]);
  const smokesNow = util.filter((u) => u.kind === "smoke" && t >= u.t0 && t <= u.t1).map((u) => u.at);
  // facing: movement direction, else toward the site (attackers) or the nearest choke (defenders)
  const facing = (id: string) => {
    const p = pos(id), q = posAt(way[id], Math.min(1, t + 0.02));
    if (dist(p, q) > 0.3) return Math.atan2(q[1] - p[1], q[0] - p[0]);
    const enemy = ids.filter((x) => sideOf(x) !== sideOf(id) && alive(x)).map(pos).sort((a, b) => dist(a, p) - dist(b, p))[0];
    const look = enemy && dist(enemy, p) < 30 ? enemy : atk.includes(id) ? S.plant : S.chokes[0] ?? L.nodes[L.atk];
    return Math.atan2(look[1] - p[1], look[0] - p[0]);
  };
  const sees = (viewer: string, target: string) => {
    const a = pos(viewer), b = pos(target);
    const d = dist(a, b);
    if (d > 30) return false;
    if (d < 5) return true;
    let da = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) - facing(viewer));
    if (da > Math.PI) da = 2 * Math.PI - da;
    return da < 0.75 && !blocked(a, b, smokesNow);
  };
  const visible = (id: string) => pov === -1 || sideOf(id) === pov || !alive(id) || ids.some((v) => sideOf(v) === pov && alive(v) && sees(v, id));
  const doneKills = feed.filter((_, i) => killT[i] <= t);
  const flash = feed.map((f, i) => ({ f, dt: t - killT[i] })).filter((x) => x.dt >= 0 && x.dt < 0.025);
  const defused = round.how === "defuse" && t > 0.96;
  const boom = round.how === "detonate" && round.planted && t > 0.97;
  const edges = L.edges.map(([a, b]) => [L.nodes[a], L.nodes[b]] as [Pt, Pt]);
  const cone = (id: string) => {
    const p = pos(id), f = facing(id), r = 11, w = 0.6;
    const a1: Pt = [p[0] + r * Math.cos(f - w), p[1] + r * Math.sin(f - w)], a2: Pt = [p[0] + r * Math.cos(f + w), p[1] + r * Math.sin(f + w)];
    return `M${p[0]} ${p[1]} L${a1[0]} ${a1[1]} A${r} ${r} 0 0 1 ${a2[0]} ${a2[1]} Z`;
  };
  return (
    <div className={compact ? "replay compact" : "replay"}>
      <div>
        <svg viewBox="0 0 100 100" className="replay-map" role="img" aria-label={`Replay round ${round.no} di ${MAP_NAMES[mapId] ?? mapId}`}>
          <rect x={0} y={0} width={100} height={100} rx={3} className="rp-bg" />
          {/* floor: lanes and rooms */}
          {edges.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="rp-floor" />)}
          {(L.special ?? []).map(([a, b], i) => <line key={`s${i}`} x1={L.nodes[a][0]} y1={L.nodes[a][1]} x2={L.nodes[b][0]} y2={L.nodes[b][1]} className="rp-special" />)}
          {Object.keys(L.labels).map((n) => <rect key={`r${n}`} x={L.nodes[n][0] - 5.5} y={L.nodes[n][1] - 4} width={11} height={8} rx={1.5} className="rp-room" />)}
          {Object.entries(L.sites).map(([k, s]) => <rect key={k} x={s.box[0]} y={s.box[1]} width={s.box[2]} height={s.box[3]} rx={2} className={`rp-room ${k === site ? "on" : ""}`} />)}
          <rect x={L.nodes[L.atk][0] - 12} y={L.nodes[L.atk][1] - 4} width={24} height={8} rx={2} className="rp-room" />
          <rect x={L.nodes[L.def][0] - 12} y={L.nodes[L.def][1] - 4} width={24} height={8} rx={2} className="rp-room" />
          {Object.entries(L.sites).map(([k, s]) => <text key={k} x={s.box[0] + 2} y={s.box[1] + 5} className={`rp-label ${k === site ? "on" : ""}`}>{k}</text>)}
          {!compact && Object.entries(L.labels).map(([n, lab]) => <text key={n} x={L.nodes[n][0]} y={L.nodes[n][1] + 4.6} textAnchor="middle" className="rp-callout">{lab}</text>)}
          {/* utility */}
          {util.filter((u) => t >= u.t0 && t <= u.t1).map((u, i) => {
            const c = teams[u.side].colors[0];
            if (u.kind === "smoke") return <circle key={i} cx={u.at[0]} cy={u.at[1]} r={4.2} className="rp-smoke" />;
            if (u.kind === "flash") return <circle key={i} cx={u.at[0]} cy={u.at[1]} r={3 + 6 * ((t - u.t0) / Math.max(0.001, u.t1 - u.t0))} className="rp-flash" />;
            if (u.kind === "recon") return <circle key={i} cx={u.at[0]} cy={u.at[1]} r={3 + 12 * ((t - u.t0) / Math.max(0.001, u.t1 - u.t0))} className="rp-recon" stroke={c} />;
            if (u.kind === "molly") return <circle key={i} cx={u.at[0]} cy={u.at[1]} r={3} className="rp-molly" />;
            if (u.kind === "wall") return <line key={i} x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} className="rp-wallu" stroke={c} />;
            if (u.kind === "turret") return (pov === -1 || u.side === pov) ? <rect key={i} x={u.at[0] - 1.1} y={u.at[1] - 1.1} width={2.2} height={2.2} className="rp-turret" fill={c} /> : null;
            if (u.kind === "trip") return (pov === -1 || u.side === pov) ? <line key={i} x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} className="rp-trip" stroke={c} /> : null;
            return null;
          })}
          {plantT !== null && t >= plantT && (
            <g>
              <circle cx={S.plant[0]} cy={S.plant[1]} r={boom ? 14 : 1.8} className={boom ? "rp-boom" : defused ? "rp-spike off" : "rp-spike"} />
              {!boom && <text x={S.plant[0]} y={S.plant[1] - 3} textAnchor="middle" className="rp-small">{defused ? "defused" : "spike"}</text>}
            </g>
          )}
          {/* vision */}
          {ids.filter((id) => alive(id) && visible(id) && (pov === -1 || sideOf(id) === pov)).map((id) => <path key={`c${id}`} d={cone(id)} className="rp-cone" fill={color(id)} />)}
          {flash.map(({ f }, i) => { const a = pos(f[0]), b = pos(f[1]); return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="rp-shot" stroke={color(f[0])} />; })}
          {ids.filter(visible).map((id) => {
            const p = pos(id);
            return !alive(id)
              ? <g key={id} opacity={0.7}><path d={`M${p[0] - 1.4} ${p[1] - 1.4} L${p[0] + 1.4} ${p[1] + 1.4} M${p[0] + 1.4} ${p[1] - 1.4} L${p[0] - 1.4} ${p[1] + 1.4}`} stroke={color(id)} strokeWidth={0.7} /></g>
              : <g key={id}>
                  <circle cx={p[0]} cy={p[1]} r={1.9} fill={color(id)} className={atk.includes(id) ? "rp-dot atk" : "rp-dot"} />
                  {!compact && <text x={p[0]} y={p[1] - 2.8} textAnchor="middle" className="rp-name">{names[id]}{agents[id] ? ` · ${agents[id]}` : ""}</text>}
                </g>;
          })}
        </svg>
        <div className="rp-timeline">
          <button className="btn sm" onClick={() => { if (t >= 1) setT(0); setPlaying((x) => !x); }} aria-label={playing ? "Jeda" : "Putar"}>{playing ? "❚❚" : "▶"}</button>
          <div className="rp-track">
            <input type="range" min={0} max={1000} value={Math.round(t * 1000)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 1000); }} aria-label="Waktu round" />
            {killT.map((k, i) => <span key={i} className="rp-mark" style={{ left: `${k * 100}%`, background: color(feed[i][0]) }} title={`${names[feed[i][0]]} ⌖ ${names[feed[i][1]]}`} />)}
            {plantT !== null && <span className="rp-mark plant" style={{ left: `${plantT * 100}%` }} title="Plant" />}
          </div>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Kecepatan">{[0.5, 1, 2].map((s) => <option key={s} value={s}>{s}x</option>)}</select>
        </div>
      </div>
      <div className="replay-side">
        <div className="row between" style={{ fontSize: 12, gap: 6 }}>
          <span className="faint">R{round.no} · {teams[round.attacker].short} ke {site}</span>
          <select value={pov} onChange={(e) => setPov(Number(e.target.value) as -1 | 0 | 1)} aria-label="Sudut pandang" style={{ fontSize: 11 }}>
            <option value={-1}>Semua terlihat</option>
            <option value={0}>Mata {teams[0].short}</option>
            <option value={1}>Mata {teams[1].short}</option>
          </select>
        </div>
        <div className="faint" style={{ fontSize: 11, marginTop: 4 }}>Attack {APPROACH_LABEL[approach] ?? approach} · defense {SETUP_LABEL[setup] ?? setup}{round.read ? " · defense sudah stack di site ini" : ""}</div>
        <div className="col" style={{ gap: 3, marginTop: 6 }}>
          {util.filter((u) => t >= u.t0 && u.t0 > 0.15 && (u.kind === "smoke" || u.kind === "flash" || u.kind === "recon" || u.kind === "wall")).slice(-3).map((u, i) => (
            <div key={`u${i}`} className="killrow faint" style={{ fontSize: 11 }}>{names[u.by]} ({agents[u.by] ?? "?"}): {u.kind === "smoke" ? "smoke" : u.kind === "flash" ? "flash" : u.kind === "recon" ? "recon" : "wall"}</div>
          ))}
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
