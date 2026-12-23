// 2D match viewer. The round is drawn on the real map (useMapGeo: the official minimap rendered as a
// miniature diorama, callouts where they really are, movement along real corridors, optional tilt)
// with the schematic layout as fallback. Around it a broadcast-style HUD: score, round clock and
// players alive on top, each team's players at the sides (health, shield, gun, credits, K/D,
// utility left), a kill feed, and playback controls (play, speed, round by round, fog of war).
// Kills, plant and defuse follow the engine's round log in order and timing, so this is a
// reconstruction of what the engine decided, not a recording.
import { useEffect, useMemo, useRef, useState } from "react";
import { agentClass, MAP_NAMES } from "../game/data/agents";
import { route } from "../game/data/mapgeo";
import { layoutOf, path, siteNode, type MapLayout, type Pt } from "../game/data/maplayouts";
import { APPROACHES, defCallLabel, postSite, verdict, type Approach, type DefCall } from "../game/gameplan";
import { moodOf } from "../game/mood";
import { postPoint } from "./CardDiagram";
import { Bpm, HeartLine, MoodFace } from "./Vitals";
import { hudAt, scoreBefore, type HudLine } from "../game/replayhud";
import type { RoundLog, Team } from "../game/types";
import { useMapGeoState } from "./useMapGeo";

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const jit = (p: Pt, seed: number, r = 3): Pt => [p[0] + (((seed % 97) / 97) - 0.5) * 2 * r, p[1] + ((((seed >> 7) % 89) / 89) - 0.5) * 2 * r];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

type Way = [number, Pt][];
type UtilKind = "smoke" | "flash" | "recon" | "molly" | "wall" | "turret" | "trip";
interface Util { kind: UtilKind; side: 0 | 1; at: Pt; to?: Pt; t0: number; t1: number; by: string }
type Router = ((a: Pt, b: Pt) => Pt[]) | null;

// what each agent brings (kept small: the pieces that read on a minimap)
const KIT: Record<string, UtilKind[]> = {
  Omen: ["smoke", "smoke"], Brimstone: ["smoke", "smoke", "smoke", "molly"], Astra: ["smoke", "smoke", "smoke"], Harbor: ["wall", "smoke"], Clove: ["smoke", "smoke"], Viper: ["wall", "smoke", "molly"],
  Sova: ["recon", "molly"], Breach: ["flash", "flash"], Skye: ["flash", "recon"], "KAY/O": ["flash", "molly"], Fade: ["recon"], Gekko: ["flash", "molly"], Tejo: ["recon", "molly"],
  Phoenix: ["flash", "molly"], Reyna: ["flash"], Yoru: ["flash"], Raze: ["molly"], Jett: ["smoke"], Neon: ["wall"], Iso: ["wall"], Waylay: [],
  Killjoy: ["turret", "molly"], Cypher: ["trip", "smoke"], Sage: ["wall", "molly"], Chamber: ["trip"], Deadlock: ["trip", "wall"], Vyse: ["trip", "wall"], Veto: ["trip"],
};
// smoke colour by agent, so a controller's smokes read at a glance
const SMOKE_TINT: Record<string, string> = { Omen: "#5b4a8f", Brimstone: "#b9773f", Astra: "#6d4bb3", Viper: "#3d9a62", Clove: "#b77ccc", Harbor: "#2f86ae", Jett: "#c9d6e2", Cypher: "#b5bcc6" };
const kitOf = (agent?: string): UtilKind[] => (agent ? KIT[agent] ?? (agentClass(agent) === "controller" ? ["smoke", "smoke"] : agentClass(agent) === "initiator" ? ["flash"] : []) : []);

/** Points along a path, timed from t0 to t1 by distance. */
function along(pts: Pt[], t0: number, t1: number): Way {
  const seg = pts.slice(1).map((p, i) => dist(pts[i], p));
  const tot = seg.reduce((a, b) => a + b, 0) || 1;
  const out: Way = [[t0, pts[0]]];
  let acc = 0;
  seg.forEach((d, i) => { acc += d; out.push([t0 + (t1 - t0) * (acc / tot), pts[i + 1]]); });
  return out;
}

function posAt(w: Way, t: number): Pt {
  if (t <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) if (t <= w[i][0]) return lerp(w[i - 1][1], w[i][1], (t - w[i - 1][0]) / Math.max(1e-6, w[i][0] - w[i - 1][0]));
  return w[w.length - 1][1];
}

const EXEC: Record<string, number> = { rush: 0.22, default: 0.42, split: 0.34, fake: 0.46, lurk: 0.38 };

/** Reconstruct the round: routes, holds, utility, death times, plant. */
function build(L: MapLayout, rt: Router, mapId: string, r: RoundLog, lineups: [string[], string[]], agents: Record<string, string>) {
  const real = !!rt;
  const J = real ? 0.8 : 2.5;                       // jitter: small on real corridors
  const ex = (pts: Pt[]) => (rt ? pts.flatMap((p, i) => (i === 0 ? [p] : rt(pts[i - 1], p).slice(1))) : pts);
  const nodesPts = (ids: string[], seed: number) => ids.map((n, i) => (i === 0 || i === ids.length - 1 ? L.nodes[n] : jit(L.nodes[n], seed + i * 31, J)));
  const siteKeys = Object.keys(L.sites);
  const site = r.site && L.sites[r.site] ? r.site : siteKeys[hash(`${mapId}:${r.no}`) % siteKeys.length];
  const S = L.sites[site];
  const target = siteNode(L, site);
  const approach = r.plan?.[0] ?? "default", setup = r.plan?.[1] ?? "standar";
  const atk = lineups[r.attacker], def = lineups[1 - r.attacker];
  const A = r.attacker, D = (1 - r.attacker) as 0 | 1;
  const feed = r.feed ?? [];
  const tE = EXEC[approach] ?? 0.4;
  const n = feed.length;
  // defenders pushed in front of this site meet the attackers early
  const pushed = r.posts ? r.posts.includes(`depan${site}`) : setup === "agresif";
  const firstContact = pushed ? Math.min(tE, 0.3) : approach === "rush" ? tE + 0.04 : tE + 0.02;
  // kill times: evenly spread, with room for the plant between the kills around it
  const pa = r.planted ? r.plantAfter ?? null : null, gapN = Math.max(1, n + (pa !== null ? 1.6 : 0));
  const killT = feed.map((_, i) => firstContact + (0.92 - firstContact) * ((i + (pa !== null && i >= pa ? 1.6 : 0)) / gapN));
  const deathT: Record<string, number> = {};
  feed.forEach(([, v], i) => { deathT[v] = killT[i]; });
  const plantT = r.planted ? (pa === null ? tE + 0.12 : pa === 0 ? Math.max(tE + 0.06, firstContact + 0.5 * (0.92 - firstContact) / gapN) : (killT[pa - 1] ?? 0.6) + 0.8 * (0.92 - firstContact) / gapN) : null;
  const way: Record<string, Way> = {};
  const others = siteKeys.filter((k) => k !== site);
  const near = (p: Pt, seed: number, rad: number) => (rt ? rt(p, jit(p, seed, rad)).pop()! : jit(p, seed, rad));
  // ---- attack routes
  atk.forEach((id, i) => {
    const h = hash(id + r.no);
    const stages = L.stage[site] ?? [target];
    const stage = stages[approach === "split" ? i % stages.length : approach === "rush" ? 0 : (i + h) % stages.length];
    const lurk = (r.lurk ? id === r.lurk : approach === "lurk" && i === 4) && approach !== "fake" && others.length;
    const fake = approach === "fake" && others.length;
    const end = near(S.plant, h, real ? 3 : 5);
    if (lurk) {
      const o = L.stage[others[0]]?.[0] ?? L.mid ?? L.atk;
      way[id] = [...along(ex(nodesPts(path(L, L.atk, o), h)), 0, tE + 0.05), ...along(ex([...nodesPts(path(L, o, target), h).slice(0, -1), end]), tE + 0.25, 0.9).slice(1)];
      return;
    }
    if (fake) {
      const o = L.stage[others[0]]?.[(i + 1) % (L.stage[others[0]]?.length || 1)] ?? L.atk;
      const back = ex([...nodesPts(path(L, o, stage), h), end]);
      way[id] = [...along(ex(nodesPts(path(L, L.atk, o), h)), 0, 0.26), ...along(back.slice(0, -1), 0.3, tE).slice(1), ...along(back.slice(-2), tE, Math.min(0.92, tE + 0.14)).slice(1)];
      return;
    }
    const tStage = approach === "rush" ? tE - 0.02 : tE - 0.04;
    const go = ex(nodesPts(path(L, L.atk, stage), h));
    way[id] = [...along(go, 0, tStage), ...along(ex([go[go.length - 1], end]), tStage, Math.min(0.92, tE + 0.1 + i * 0.015)).slice(1)];
  });
  // ---- defense: holds from the setup, then rotate to the hit site
  const holds: { node: string; spot: Pt }[] = [];
  const posts: string[] = r.posts ?? def.map((_, i) => siteKeys[i % siteKeys.length]);
  const used: Record<string, number> = {};
  for (const p of posts) {
    const j = used[p] = (used[p] ?? -1) + 1, k = postSite(p);
    if (p === "spawn") holds.push({ node: L.def, spot: L.nodes[L.def] });
    else if (p === "mid" && L.mid) holds.push({ node: L.mid, spot: L.nodes[L.mid] });
    else if (p.startsWith("depan") && L.stage[k]?.[0]) holds.push({ node: L.stage[k][0], spot: L.nodes[L.stage[k][0]] });
    else { const s0 = L.sites[k] ?? S, spots = [...s0.holds, s0.plant, ...s0.chokes]; holds.push({ node: siteNode(L, L.sites[k] ? k : site), spot: spots[j % spots.length] }); }
  }
  def.forEach((id, i) => {
    const h = hash(id + r.no);
    const hd = holds[i];
    const hold = near(hd.spot, h, real ? 2 : 2.5);
    const w: Way = along(ex([...nodesPts(path(L, L.def, hd.node), h).slice(0, -1), hold]), 0, 0.16);
    // the engine's arrival: after so many duels, or once the spike is down
    const wait = r.arr?.[i] ?? 0;
    const byKills = wait > 0 && wait <= n ? killT[wait - 1] + 0.02 : 0.9, byPlant = plantT !== null ? plantT + 0.05 : 0.95;
    const arrive = Math.min(byKills, byPlant);
    if (wait > 0) {
      const go = Math.max(0.18, Math.min(tE, arrive - 0.2));
      const dest = near(r.planted ? lerp(S.chokes[0] ?? S.plant, S.plant, 0.4) : S.holds[i % S.holds.length] ?? S.plant, h, 2);
      w.push([go, hold], ...along(ex([hold, ...nodesPts(path(L, hd.node, target), h).slice(1, -1), dest]), go, Math.max(go + 0.08, arrive)).slice(1));
    } else w.push([0.95, hold]);
    way[id] = w;
  });
  // ---- utility
  const util: Util[] = [];
  const atkTo = (L.stage[site] ?? []).map((s) => L.nodes[s]);
  atk.forEach((id) => {
    let s = 0;
    kitOf(agents[id]).forEach((k, j) => {
      const from = posAt(way[id], tE);
      if (k === "smoke") { const spots = [...S.holds, ...S.chokes]; util.push({ kind: k, side: A, at: jit(spots[(s++ + hash(id)) % spots.length], hash(id) + j, 1), t0: tE - 0.03, t1: tE + 0.32, by: id }); }
      if (k === "flash") util.push({ kind: k, side: A, at: lerp(from, S.plant, 0.45), t0: tE + 0.01 + j * 0.02, t1: tE + 0.04 + j * 0.02, by: id });
      if (k === "recon") util.push({ kind: k, side: A, at: S.plant, t0: tE - 0.08, t1: tE - 0.02, by: id });
      if (k === "wall") util.push({ kind: k, side: A, at: S.chokes[0] ?? S.plant, to: S.holds[0] ?? S.plant, t0: tE - 0.02, t1: tE + 0.3, by: id });
      if (k === "molly" && plantT !== null) util.push({ kind: k, side: A, at: jit(S.plant, hash(id), 1.2), t0: Math.min(0.9, plantT + 0.12), t1: Math.min(0.98, plantT + 0.22), by: id });
    });
  });
  if (approach === "fake" && others.length) { const o = L.sites[others[0]]; util.push({ kind: "smoke", side: A, at: o.holds[0] ?? o.plant, t0: 0.2, t1: 0.42, by: atk[0] }, { kind: "flash", side: A, at: o.chokes[0] ?? o.plant, t0: 0.25, t1: 0.28, by: atk[0] }); }
  def.forEach((id, i) => {
    const hd = holds[i % holds.length];
    const home = Object.entries(L.sites).find(([k]) => siteNode(L, k) === hd.node)?.[1] ?? S;
    kitOf(agents[id]).forEach((k, j) => {
      if (k === "turret") util.push({ kind: k, side: D, at: jit(home.plant, hash(id), 2), t0: 0.12, t1: deathT[id] ?? 1, by: id });
      if (k === "trip") util.push({ kind: k, side: D, at: home.chokes[0] ?? home.plant, to: lerp(home.chokes[0] ?? home.plant, home.plant, 0.25), t0: 0.12, t1: 1, by: id });
      if (k === "molly") util.push({ kind: k, side: D, at: atkTo[j % Math.max(1, atkTo.length)] ?? S.chokes[0] ?? S.plant, t0: tE + 0.03, t1: tE + 0.12, by: id });
      if (k === "smoke" && plantT !== null) util.push({ kind: k, side: D, at: jit(lerp(S.plant, S.chokes[j % Math.max(1, S.chokes.length)] ?? S.plant, 0.6), hash(id), 1), t0: plantT + 0.06, t1: Math.min(1, plantT + 0.3), by: id });
      if (k === "flash" && plantT !== null) util.push({ kind: k, side: D, at: S.plant, t0: plantT + 0.12, t1: plantT + 0.15, by: id });
      if (k === "wall" && plantT === null) util.push({ kind: k, side: D, at: S.chokes[0] ?? S.plant, to: lerp(S.chokes[0] ?? S.plant, S.plant, 0.5), t0: tE, t1: tE + 0.25, by: id });
    });
  });
  const live = util.filter((u) => deathT[u.by] === undefined || deathT[u.by] > u.t0);
  return { L, site, S, way, deathT, killT, plantT, feed, atk, def, util: live, posts, tE };
}

/** Segment from a to b passes through a smoke? */
const blocked = (a: Pt, b: Pt, smokes: Pt[], rad: number) => smokes.some((c) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2));
  return dist([a[0] + u * dx, a[1] + u * dy], c) < rad;
});

const initials = (s: string) => s.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/** Small original gun silhouettes by class. */
function GunIcon({ c }: { c: HudLine["wclass"] }) {
  const d = {
    pistol: "M2 4h10v3H7l-1 4H3l1-4H2z",
    smg: "M1 4h17v3h-6l-1 2h-2l-1 3H5l1-3H4V7H1z",
    shotgun: "M1 4h22v2.5H11l-2 2.5H6l1-2.5H1z",
    rifle: "M1 4h24v2.5h-9l-1 2h-2l-1 3H9l1-3H7V7H1z",
    sniper: "M1 4.5h28v2H17l-1 2h-2l-1 3h-3l1-3H8V7H1zM10 2h6v2h-6z",
  }[c];
  return <svg viewBox="0 0 30 12" className="m2d-gun" aria-hidden="true"><path d={d} /></svg>;
}

function Portrait({ src, name, color, dead }: { src?: string; name: string; color: string; dead?: boolean }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="m2d-face" style={{ borderColor: color, opacity: dead ? 0.45 : 1 }}>
      {src && !bad ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <span style={{ background: color }}>{initials(name)}</span>}
    </span>
  );
}

export function RoundReplay({ mapId, round, rounds, lineups, teams, names, agents = {}, photos = {}, autoplay = true, duration = 2600, compact = false, follow = false, us, onEnd }: {
  mapId: string; round: RoundLog; rounds?: RoundLog[]; lineups: [string[], string[]]; teams: Team[]; names: Record<string, string>; agents?: Record<string, string>;
  photos?: Record<string, string>; autoplay?: boolean; duration?: number; compact?: boolean; follow?: boolean;
  /** Our side: turns on the "did the card work" line. */ us?: 0 | 1;
  /** Called once when the round has played to its end. */ onEnd?: () => void;
}) {
  const all = rounds && rounds.length ? rounds : [round];
  const startIdx = Math.max(0, all.findIndex((x) => x.no === round.no));
  const [idx, setIdx] = useState(startIdx);
  // live view follows the newest round; a picked round resets the viewer
  useEffect(() => { setIdx(startIdx); }, [round.no, startIdx, follow]);
  const cur = all[Math.min(idx, all.length - 1)] ?? round;
  const { geo, loading: geoLoading } = useMapGeoState(mapId);
  const L = geo?.layout ?? layoutOf(mapId);
  const rt: Router = useMemo(() => {
    if (!geo?.geo.grid) return null;
    const grid = geo.geo.grid, cache = new Map<string, Pt[]>();
    return (a: Pt, b: Pt) => { const k = `${a[0].toFixed(1)},${a[1].toFixed(1)}>${b[0].toFixed(1)},${b[1].toFixed(1)}`; let v = cache.get(k); if (!v) { v = route(grid, a, b); cache.set(k, v); } return v.slice(); };
  }, [geo]);
  const pl = useMemo(() => build(L, rt, mapId, cur, lineups, agents), [L, rt, mapId, cur, lineups, agents]);
  const hud = useMemo(() => hudAt(all, Math.min(idx, all.length - 1), lineups, agents), [all, idx, lineups, agents]);
  const score = useMemo(() => scoreBefore(all, Math.min(idx, all.length - 1)), [all, idx]);
  const [t, setT] = useState(autoplay ? 0 : 1);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  const [badPhoto, setBadPhoto] = useState<Record<string, boolean>>({});
  const [pov, setPov] = useState<-1 | 0 | 1>(-1);
  const [tilt, setTilt] = useState(() => { try { return localStorage.getItem("vm26-replay-tilt") !== "0"; } catch { return true; } });
  const toggleTilt = () => setTilt((v) => { try { localStorage.setItem("vm26-replay-tilt", v ? "0" : "1"); } catch { /* fine */ } return !v; });
  const raf = useRef<number | null>(null);
  useEffect(() => { setT(autoplay ? 0 : 1); setPlaying(autoplay); }, [cur, autoplay]);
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
  const ended = useRef<RoundLog | null>(null);
  useEffect(() => { if (t >= 1 && ended.current !== cur) { ended.current = cur; onEnd?.(); } if (t < 1 && ended.current === cur) ended.current = null; }, [t, cur, onEnd]);
  if (!cur.feed) return <div className="empty">Replay 2D tidak tersedia untuk round ini (save lama).</div>;
  const { site, S, way, deathT, killT, plantT, feed, atk, util, posts } = pl;
  const real = !!geo;
  const color = (id: string) => (lineups[0].includes(id) ? teams[0].colors[0] : teams[1].colors[0]);
  const sideOf = (id: string): 0 | 1 => (lineups[0].includes(id) ? 0 : 1);
  const ids = [...lineups[0], ...lineups[1]];
  const alive = (id: string) => deathT[id] === undefined || t < deathT[id];
  const pos = (id: string) => posAt(way[id], alive(id) ? t : deathT[id]);
  const smokesNow = util.filter((u) => u.kind === "smoke" && t >= u.t0 && t <= u.t1).map((u) => u.at);
  const SM = real ? 4 : 4.2, SEE = real ? 24 : 30;
  const facing = (id: string) => {
    const p = pos(id), q = posAt(way[id], Math.min(1, t + 0.02));
    if (dist(p, q) > 0.3) return Math.atan2(q[1] - p[1], q[0] - p[0]);
    const enemy = ids.filter((x) => sideOf(x) !== sideOf(id) && alive(x)).map(pos).sort((a, b) => dist(a, p) - dist(b, p))[0];
    const look = enemy && dist(enemy, p) < SEE ? enemy : atk.includes(id) ? S.plant : S.chokes[0] ?? L.nodes[L.atk];
    return Math.atan2(look[1] - p[1], look[0] - p[0]);
  };
  const sees = (viewer: string, target: string) => {
    const a = pos(viewer), b = pos(target), d = dist(a, b);
    if (d > SEE) return false;
    if (d < 4) return true;
    let da = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) - facing(viewer));
    if (da > Math.PI) da = 2 * Math.PI - da;
    return da < 0.75 && !blocked(a, b, smokesNow, SM);
  };
  const visible = (id: string) => pov === -1 || sideOf(id) === pov || !alive(id) || ids.some((v) => sideOf(v) === pov && alive(v) && sees(v, id));
  const doneKills = feed.filter((_, i) => killT[i] <= t);
  const shots = feed.map((f, i) => ({ f, dt: t - killT[i] })).filter((x) => x.dt >= 0 && x.dt < 0.025);
  const defused = cur.how === "defuse" && t > 0.96;
  const boom = cur.how === "detonate" && cur.planted && t > 0.97;
  const R = real ? 2.1 : 2.2;
  const cone = (id: string) => {
    const p = pos(id), f = facing(id), r = real ? 8 : 11, w = 0.6;
    const a1: Pt = [p[0] + r * Math.cos(f - w), p[1] + r * Math.sin(f - w)], a2: Pt = [p[0] + r * Math.cos(f + w), p[1] + r * Math.sin(f + w)];
    return `M${p[0]} ${p[1]} L${a1[0]} ${a1[1]} A${r} ${r} 0 0 1 ${a2[0]} ${a2[1]} Z`;
  };
  // round clock: 1:40 to the plant, then the 45 s spike timer
  const planted = plantT !== null && t >= plantT;
  const secs = planted ? 45 * (1 - (t - plantT!) / Math.max(0.05, 1 - plantT!)) * (cur.how === "defuse" ? 0.75 : 1) + (cur.how === "defuse" ? 11 : 0) : 100 - t * (plantT ? (100 * 0.85) / Math.max(0.3, plantT) * plantT / 0.85 : 100);
  const aliveN = [lineups[0].filter(alive).length, lineups[1].filter(alive).length];
  const killsNow: Record<string, number> = {};
  for (const [k] of doneKills) killsNow[k] = (killsNow[k] ?? 0) + 1;
  const utilLeft = (id: string) => kitOf(agents[id]).length - util.filter((u) => u.by === id && t >= u.t0).length;
  const hp = (id: string) => (!alive(id) ? 0 : killsNow[id] ? 100 - (hash(id + cur.no) % 65) : 100);
  const sideLabel = (s: 0 | 1) => (cur.attacker === s ? "ATK" : "DEF");
  const scoreNow: [number, number] = t >= 1 ? [score[0] + (cur.winner === 0 ? 1 : 0), score[1] + (cur.winner === 1 ? 1 : 0)] : score;

  // heart rate climbs from the last round's level to this one's, with a jump on every duel
  const before = all[Math.min(idx, all.length - 1) - 1];
  const bpm = (s: 0 | 1, i: number, id: string) => {
    const to = cur.hr?.[s][i];
    if (to === undefined) return null;
    const from = before?.hr?.[s][i] ?? 92;
    const spike = feed.reduce((m, [k, v], j) => (k === id || v === id) && t >= killT[j] ? Math.max(m, 16 * (1 - (t - killT[j]) / 0.12)) : m, 0);
    const alone = aliveN[s] === 1 && alive(id) && t < 1 ? 14 : 0;
    return Math.round(Math.min(188, from + (to - from) * t + spike + alone));
  };
  const mood = (s: 0 | 1, i: number) => { const r = t >= 1 ? cur : before ?? cur; return r.conf && r.stress ? moodOf({ conf: r.conf[s][i], stress: r.stress[s][i] }) : null; };
  // what a player shows on the map right after something happened to him
  const shout = (id: string) => {
    const j = [...feed.keys()].reverse().find((x) => feed[x][0] === id && t >= killT[x] && t - killT[x] < 0.07);
    if (j === undefined) return null;
    const k = feed.slice(0, j + 1).filter((f) => f[0] === id).length;
    return k >= 5 ? "ACE!" : k >= 2 ? `${k}K!` : null;
  };
  const atkLabel = cur.plan ? `${APPROACHES[cur.plan[0] as Approach]?.label ?? cur.plan[0]} ${site}` : `Ke ${site}`;
  const defLabel = cur.plan ? defCallLabel({ setup: cur.plan[1], stackSite: cur.stack } as DefCall) : "";
  const setupPhase = Math.max(0, Math.min(1, t < 0.3 ? t / 0.08 : 1 - (t - 0.3) / 0.12));
  const postN: Record<string, number> = {};
  for (const p of cur.posts ? posts : []) postN[p] = (postN[p] ?? 0) + 1;
  const vd = us !== undefined && t >= 1 ? verdict(cur, us) : null;
  const trail = (id: string) => way[id].filter(([w]) => w <= pl.tE + 0.02).map(([, p], i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");

  const panel = (s: 0 | 1) => (
    <div className={`m2d-team ${s ? "right" : ""}`}>
      <div className="m2d-tname" style={{ borderColor: teams[s].colors[0] }}><span>{teams[s].short}</span><span className="faint">{sideLabel(s)}</span></div>
      {lineups[s].map((id, i) => {
        const hr = bpm(s, i, id), md = mood(s, i);
        const hl = hud[id], dead = !alive(id), H = hp(id);
        return (
          <div key={id} className={`m2d-card ${dead ? "dead" : ""}`} style={{ borderColor: teams[s].colors[0] }}>
            <Portrait src={photos[id]} name={names[id] ?? "?"} color={teams[s].colors[0]} dead={dead} />
            <div className="m2d-info">
              <div className="m2d-row"><b>{names[id]}</b>{hl && <span className="m2d-wpn" title={hl.weapon}><GunIcon c={hl.wclass} /><span>{hl.weapon}</span></span>}</div>
              <div className="m2d-row faint"><span>{agents[id] ?? "?"}</span><span className="mono">{(hl?.k ?? 0) + (killsNow[id] ?? 0)} / {(hl?.d ?? 0) + (dead ? 1 : 0)}</span></div>
              <div className="m2d-row">
                <span className="m2d-hp"><i style={{ width: `${H}%`, background: H > 50 ? "var(--good)" : H > 0 ? "var(--warn)" : "transparent" }} /></span>
                <span className="mono" style={{ minWidth: 22, textAlign: "right" }}>{H}</span>
              </div>
              {hr !== null && <div className="m2d-row m2d-heart">{md && <MoodFace mood={md} size={15} />}<HeartLine hr={hr} /><Bpm hr={hr} /></div>}
              <div className="m2d-row faint" style={{ fontSize: 10.5 }}>
                <span className="mono good">${(hl?.credits ?? 0).toLocaleString("en-US")}</span>
                <span>{hl?.shield ? `perisai ${hl.shield}` : "tanpa perisai"}</span>
                <span className="m2d-pips">{Array.from({ length: kitOf(agents[id]).length }, (_, i) => <i key={i} className={i < utilLeft(id) && !dead ? "on" : ""} />)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className={`m2d ${compact ? "compact" : ""}`}>
      {panel(0)}
      <div className="m2d-center">
        <div className="m2d-score">
          <span className="m2d-crest" style={{ background: teams[0].colors[0] }}>{teams[0].short}</span>
          <span className="m2d-num">{scoreNow[0]}</span>
          <span className="m2d-mid"><span className="faint">ROUND {cur.no}</span><span className={`mono ${planted && !defused && !boom ? "bad" : ""}`}>{t >= 1 ? "0:00" : clock(secs)}</span><span className="m2d-alive"><b style={{ color: teams[0].colors[0] }}>{aliveN[0]}</b> vs <b style={{ color: teams[1].colors[0] }}>{aliveN[1]}</b></span></span>
          <span className="m2d-num">{scoreNow[1]}</span>
          <span className="m2d-crest" style={{ background: teams[1].colors[0] }}>{teams[1].short}</span>
        </div>
        {cur.plan && <div className="m2d-calls">
          <span style={{ borderColor: teams[cur.attacker].colors[0] }}><i>{teams[cur.attacker].short} attack</i><b>{atkLabel}</b></span>
          <span style={{ borderColor: teams[1 - cur.attacker].colors[0] }}><i>{teams[1 - cur.attacker].short} defense</i><b>{defLabel}</b></span>
        </div>}
        <div className={`m2d-mapwrap ${real ? "real" : ""} ${real && tilt ? "tilt" : ""}`}>
          <svg viewBox="0 0 100 100" className="m2d-map" role="img" aria-label={`Replay round ${cur.no} di ${MAP_NAMES[mapId] ?? mapId}`}>
            <defs>
              <radialGradient id="m2d-smoke" cx="38%" cy="34%" r="70%"><stop offset="0%" stopColor="#ffffff" stopOpacity={0.75} /><stop offset="55%" stopColor="#ffffff" stopOpacity={0.12} /><stop offset="100%" stopColor="#000000" stopOpacity={0.25} /></radialGradient>
              <radialGradient id="m2d-molly"><stop offset="0%" stopColor="#fff1a8" stopOpacity={0.95} /><stop offset="45%" stopColor="#ff9a3c" stopOpacity={0.85} /><stop offset="100%" stopColor="#d9381e" stopOpacity={0.15} /></radialGradient>
              <radialGradient id="m2d-flash"><stop offset="0%" stopColor="#ffffff" stopOpacity={1} /><stop offset="60%" stopColor="#fffbe0" stopOpacity={0.6} /><stop offset="100%" stopColor="#fffbe0" stopOpacity={0} /></radialGradient>
              <filter id="m2d-drop" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx={0.35} dy={0.5} stdDeviation={0.35} floodColor="#000" floodOpacity={0.55} /></filter>
            </defs>
            {real ? <image href={geo!.art} x={0} y={0} width={100} height={100} preserveAspectRatio="none" /> : (
              <g>
                <rect x={0} y={0} width={100} height={100} rx={3} className="rp-bg" />
                {L.edges.map(([a, b], i) => <line key={i} x1={L.nodes[a][0]} y1={L.nodes[a][1]} x2={L.nodes[b][0]} y2={L.nodes[b][1]} className="rp-floor" />)}
                {(L.special ?? []).map(([a, b], i) => <line key={`s${i}`} x1={L.nodes[a][0]} y1={L.nodes[a][1]} x2={L.nodes[b][0]} y2={L.nodes[b][1]} className="rp-special" />)}
                {Object.keys(L.labels).map((nn) => <rect key={`r${nn}`} x={L.nodes[nn][0] - 5.5} y={L.nodes[nn][1] - 4} width={11} height={8} rx={1.5} className="rp-room" />)}
                <rect x={L.nodes[L.atk][0] - 12} y={L.nodes[L.atk][1] - 4} width={24} height={8} rx={2} className="rp-room" />
                <rect x={L.nodes[L.def][0] - 12} y={L.nodes[L.def][1] - 4} width={24} height={8} rx={2} className="rp-room" />
              </g>
            )}
            {Object.entries(L.sites).map(([k, s]) => (
              <g key={k}>
                {real ? (
                  <g filter="url(#m2d-drop)">
                    <rect x={s.plant[0] - 2.2} y={s.plant[1] - 2.2} width={4.4} height={4.4} rx={0.6} className={`m2d-sitetag ${k === site ? "on" : ""}`} />
                    <text x={s.plant[0]} y={s.plant[1] + 1.15} textAnchor="middle" className="m2d-sitetagl">{k}</text>
                  </g>
                ) : (<>
                  <circle cx={s.plant[0]} cy={s.plant[1]} r={7} className={`m2d-site ${k === site ? "on" : ""}`} />
                  <text x={s.plant[0]} y={s.plant[1] + 1.6} textAnchor="middle" className={`m2d-sitelab ${k === site ? "on" : ""}`}>{k}</text>
                </>)}
              </g>
            ))}
            {!compact && Object.entries(L.labels).map(([nn, lab]) => <text key={nn} x={L.nodes[nn][0]} y={L.nodes[nn][1] + (real ? 3.4 : 4.6)} textAnchor="middle" className={real ? "rp-callout real" : "rp-callout"}>{lab}</text>)}
            {/* the plans: how many hold where, and the way in */}
            {setupPhase > 0 && pov !== 1 - cur.attacker && atk.map((id) => <path key={`t${id}`} d={trail(id)} className="m2d-trail" stroke={color(id)} opacity={0.55 * setupPhase} />)}
            {setupPhase > 0 && pov !== cur.attacker && Object.entries(postN).map(([p, n]) => {
              const c = postPoint(L, p), col = teams[1 - cur.attacker].colors[0];
              return <g key={`z${p}`} opacity={setupPhase}><circle cx={c[0]} cy={c[1]} r={5.5 + n * 1.5} fill={col} fillOpacity={0.22} stroke="#fff" strokeWidth={0.45} strokeDasharray="1.4 0.9" />
                <text x={c[0]} y={c[1] - 6.4 - n * 1.5} textAnchor="middle" className="m2d-count">{n} orang</text></g>;
            })}
            {/* utility */}
            {util.filter((u) => t >= u.t0 && t <= u.t1).map((u, i) => {
              const c = teams[u.side].colors[0];
              const k = (t - u.t0) / Math.max(0.001, u.t1 - u.t0);
              if (u.kind === "smoke") {
                // pops in, holds, thins out at the end
                const a = Math.min(1, k * 8) * (k > 0.85 ? (1 - k) / 0.15 : 1);
                const rr = SM * (0.6 + 0.4 * Math.min(1, k * 6)), tint = SMOKE_TINT[agents[u.by] ?? ""] ?? "#8e9bab";
                return real ? <g key={i} opacity={0.4 + 0.6 * a} filter="url(#m2d-drop)"><circle cx={u.at[0]} cy={u.at[1]} r={rr} fill={tint} fillOpacity={0.82} /><circle cx={u.at[0]} cy={u.at[1]} r={rr} fill="url(#m2d-smoke)" /><circle cx={u.at[0]} cy={u.at[1]} r={rr} fill="none" stroke={c} strokeOpacity={0.8} strokeWidth={0.3} /></g>
                  : <circle key={i} cx={u.at[0]} cy={u.at[1]} r={SM} className="rp-smoke" />;
              }
              if (u.kind === "flash") return real ? <circle key={i} cx={u.at[0]} cy={u.at[1]} r={1.5 + 6 * k} fill="url(#m2d-flash)" opacity={1 - k * 0.6} /> : <circle key={i} cx={u.at[0]} cy={u.at[1]} r={2 + 5 * k} className="rp-flash" />;
              if (u.kind === "recon") return <g key={i}><circle cx={u.at[0]} cy={u.at[1]} r={2 + 10 * k} className="rp-recon" stroke={c} /><circle cx={u.at[0]} cy={u.at[1]} r={0.6} fill={c} /></g>;
              if (u.kind === "molly") return real ? <circle key={i} cx={u.at[0]} cy={u.at[1]} r={2.1 + 0.25 * Math.sin(t * 900 + i)} fill="url(#m2d-molly)" className="rp-mollyr" /> : <circle key={i} cx={u.at[0]} cy={u.at[1]} r={3} className="rp-molly" />;
              if (u.kind === "wall") return real ? <g key={i} filter="url(#m2d-drop)"><line x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} stroke={c} strokeWidth={1.3} strokeLinecap="round" opacity={0.55} /><line x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} stroke="#fff" strokeWidth={0.35} strokeLinecap="round" opacity={0.8} /></g>
                : <line key={i} x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} className="rp-wallu" stroke={c} />;
              if (u.kind === "turret") return (pov === -1 || u.side === pov) ? <rect key={i} x={u.at[0] - 0.9} y={u.at[1] - 0.9} width={1.8} height={1.8} className="rp-turret" fill={c} /> : null;
              if (u.kind === "trip") return (pov === -1 || u.side === pov) ? <line key={i} x1={u.at[0]} y1={u.at[1]} x2={u.to![0]} y2={u.to![1]} className="rp-trip" stroke={c} /> : null;
              return null;
            })}
            {plantT !== null && t >= plantT && (
              <g>
                <circle cx={S.plant[0]} cy={S.plant[1]} r={boom ? 12 : 1.5} className={boom ? "rp-boom" : defused ? "rp-spike off" : "rp-spike"} />
                {!boom && <text x={S.plant[0]} y={S.plant[1] - 2.4} textAnchor="middle" className="rp-small">{defused ? "defused" : "spike"}</text>}
              </g>
            )}
            {ids.filter((id) => alive(id) && visible(id) && (pov === -1 || sideOf(id) === pov)).map((id) => <path key={`c${id}`} d={cone(id)} className="rp-cone" fill={color(id)} />)}
            {shots.map(({ f }, i) => { const a = pos(f[0]), b = pos(f[1]); return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="rp-shot" stroke={color(f[0])} />; })}
            <defs>{ids.map((id) => <clipPath key={id} id={`m2dc-${id}`}><circle cx={0} cy={0} r={R} /></clipPath>)}</defs>
            {ids.filter(visible).map((id) => {
              const p = pos(id);
              if (!alive(id)) return <g key={id} opacity={0.75}><path d={`M${p[0] - 1.2} ${p[1] - 1.2} L${p[0] + 1.2} ${p[1] + 1.2} M${p[0] + 1.2} ${p[1] - 1.2} L${p[0] - 1.2} ${p[1] + 1.2}`} stroke={color(id)} strokeWidth={0.6} /></g>;
              return (
                <g key={id} transform={`translate(${p[0]} ${p[1]})`} filter={real ? "url(#m2d-drop)" : undefined}>
                  <circle r={R + 0.45} fill={color(id)} className={atk.includes(id) ? "m2d-ring atk" : "m2d-ring"} />
                  {photos[id] && !badPhoto[id] ? <image onError={() => setBadPhoto((b) => ({ ...b, [id]: true }))} href={photos[id]} x={-R} y={-R} width={R * 2} height={R * 2} clipPath={`url(#m2dc-${id})`} preserveAspectRatio="xMidYMin slice" />
                    : <text y={0.7} textAnchor="middle" className="m2d-ini">{initials(names[id] ?? "?")}</text>}
                  {shout(id) && <text y={-R - 1.4} textAnchor="middle" className="m2d-shout">{shout(id)}</text>}
                  {!compact && <text y={R + 2.6} textAnchor="middle" className={real ? "m2d-name real" : "m2d-name"}>{names[id]}</text>}
                </g>
              );
            })}
          </svg>
          <div className="m2d-feed">
            {doneKills.slice(-5).map(([k, v], i) => (
              <div key={i}><b style={{ color: color(k) }}>{names[k]}</b> <span className="faint">⌖</span> <span style={{ color: color(v) }}>{names[v]}</span></div>
            ))}
            {plantT !== null && t >= plantT && <div className="faint">Spike ditanam di {site}</div>}
            {t >= 1 && <div><b style={{ color: teams[cur.winner].colors[0] }}>{teams[cur.winner].short}</b> menang round</div>}
          </div>
          {!real && <div className="m2d-note faint">{geoLoading ? "Memuat map asli… (pertama kali sekitar 5 detik, setelah itu tersimpan)" : "Layout skematis: map asli tidak bisa dimuat (offline?)"}</div>}
        </div>
        <div className="m2d-controls">
          {all.length > 1 && <button className="btn sm ghost" disabled={idx <= 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} aria-label="Round sebelumnya">⏮</button>}
          <button className="btn sm primary" onClick={() => { if (t >= 1) setT(0); setPlaying((x) => !x); }} aria-label={playing ? "Jeda" : "Putar"}>{playing ? "❚❚" : "▶"}</button>
          {all.length > 1 && <button className="btn sm ghost" disabled={idx >= all.length - 1} onClick={() => setIdx((i) => Math.min(all.length - 1, i + 1))} aria-label="Round berikutnya">⏭</button>}
          {[1, 2, 4].map((s) => <button key={s} className={`btn sm ${speed === s ? "" : "ghost"}`} onClick={() => setSpeed(s)}>x{s}</button>)}
          <div className="rp-track">
            <input type="range" min={0} max={1000} value={Math.round(t * 1000)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 1000); }} aria-label="Waktu round" />
            {killT.map((k, i) => <span key={i} className="rp-mark" style={{ left: `${k * 100}%`, background: color(feed[i][0]) }} title={`${names[feed[i][0]]} ⌖ ${names[feed[i][1]]}`} />)}
            {plantT !== null && <span className="rp-mark plant" style={{ left: `${plantT * 100}%` }} title="Plant" />}
          </div>
          {real && <button className={`btn sm ${tilt ? "" : "ghost"}`} onClick={toggleTilt} title="Miringkan map seperti miniatur">{tilt ? "3D" : "2D"}</button>}
          <select value={pov} onChange={(e) => setPov(Number(e.target.value) as -1 | 0 | 1)} aria-label="Sudut pandang">
            <option value={-1}>Semua terlihat</option>
            <option value={0}>Mata {teams[0].short}</option>
            <option value={1}>Mata {teams[1].short}</option>
          </select>
        </div>
        {vd && <div className={`verdict ${vd.tone}`}><b>{vd.title}: {cur.winner === us ? "ronde menang" : "ronde kalah"}</b><span>{vd.why}</span></div>}
      </div>
      {panel(1)}
    </div>
  );
}
