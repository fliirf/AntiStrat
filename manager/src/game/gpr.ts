// Global Power Ranking, modelled on Riot's VALORANT GPR: a hybrid Elo where a team's points are
// 80% its own Elo and 20% its region's Elo. Region Elo only moves on international matches, so a
// region that wins abroad lifts all of its teams. Each result is weighted by the stage (Masters and
// Champions playoffs count most), the map margin, and the strength of the opponent; ratings decay a
// little toward the mean every week so recent form matters more than last year's. The ranking is
// informational, as in real VCT: it does not decide qualification.
import { addMsg } from "./inbox";
import type { Fixture, GameState, RegionId, Team } from "./types";

export interface GprState {
  team: Record<string, number>;
  region: Record<RegionId, number>;
  /** weekly snapshots of everyone's points, oldest first (movement and history) */
  snaps: { date: string; pts: Record<string, number> }[];
  /** last result per team: points gained or lost */
  last?: Record<string, { delta: number; vs: string; date: string }>;
}

const BASE = 1500;
const TEAM_W = 0.8, REGION_W = 0.2;
const SNAPS = 60;
const START_REGION: Record<RegionId, number> = { americas: 1500, emea: 1510, pacific: 1505, china: 1480 };

const seedTeam = (t: Team) => Math.round(BASE + Math.max(-100, Math.min(80, (t.reputation - 6000) / 50)));

export function ensureGpr(g: GameState): GprState {
  if (!g.gpr) g.gpr = { team: {}, region: { ...START_REGION }, snaps: [] };
  for (const t of Object.values(g.teams)) if (!t.tier && g.gpr.team[t.id] === undefined) g.gpr.team[t.id] = seedTeam(t);
  return g.gpr;
}

export const gprPoints = (g: GameState, id: string) => {
  const s = ensureGpr(g);
  const t = g.teams[id];
  return TEAM_W * (s.team[id] ?? (t ? seedTeam(t) : BASE)) + REGION_W * (t ? s.region[t.region] : BASE);
};

/** K by stage: regional groups < regional playoffs < international groups < international playoffs. */
export function stageK(f: Fixture) {
  const intl = /^(masters|champions)/.test(f.compId);
  const champs = f.compId.startsWith("champions");
  const groupish = !!f.group || /^(Swiss|Grup)/.test(f.round);
  if (!intl) return groupish ? 16 : 22;
  if (groupish) return champs ? 26 : 22;
  return champs ? 40 : 32;
}

const marginMult = (score: [number, number]) => {
  const [a, b] = score, diff = Math.abs(a - b), bo = Math.max(a, b) * 2 - 1;
  return 1 + 0.18 * (diff - 1) + (bo >= 5 ? 0.1 : 0);
};

/** After a VCT series (league or international). */
export function gprSeries(g: GameState, f: Fixture) {
  const r = f.result;
  if (!r) return;
  const H = g.teams[f.home], A = g.teams[f.away];
  if (!H || !A) return;
  const s = ensureGpr(g);
  s.team[H.id] ??= seedTeam(H); s.team[A.id] ??= seedTeam(A);
  const eh = 1 / (1 + 10 ** ((gprPoints(g, A.id) - gprPoints(g, H.id)) / 400));
  const sh = r.winner === H.id ? 1 : 0;
  const k = stageK(f) * marginMult(r.score);
  const d = k * (sh - eh);
  s.team[H.id] += d; s.team[A.id] -= d;
  if (H.region !== A.region) {
    const er = 1 / (1 + 10 ** ((s.region[A.region] - s.region[H.region]) / 400));
    const dr = 8 * marginMult(r.score) * (sh - er) * (stageK(f) / 26);
    s.region[H.region] += dr; s.region[A.region] -= dr;
  }
  s.last ??= {};
  s.last[H.id] = { delta: Math.round(d * TEAM_W * 10) / 10, vs: A.id, date: f.date };
  s.last[A.id] = { delta: Math.round(-d * TEAM_W * 10) / 10, vs: H.id, date: f.date };
}

/** Weekly: recency decay toward the mean and a snapshot for movement arrows. */
export function gprWeekly(g: GameState) {
  const s = ensureGpr(g);
  for (const id of Object.keys(s.team)) {
    const t = g.teams[id];
    if (!t || t.tier === 3) { delete s.team[id]; continue; }
    s.team[id] = BASE + (s.team[id] - BASE) * 0.995;
  }
  for (const r of Object.keys(s.region) as RegionId[]) s.region[r] = BASE + (s.region[r] - BASE) * 0.998;
  const pts: Record<string, number> = {};
  for (const t of Object.values(g.teams)) if (!t.tier) pts[t.id] = Math.round(gprPoints(g, t.id));
  s.snaps.push({ date: g.date, pts });
  if (s.snaps.length > SNAPS) s.snaps.splice(0, s.snaps.length - SNAPS);
  // first Monday of the month: the published update
  if (Number(g.date.slice(8, 10)) <= 7 && s.snaps.length > 4) {
    const now = snapRanks(s.snaps[s.snaps.length - 1]), before = snapRanks(s.snaps[s.snaps.length - 5]);
    const top = Object.entries(now).sort((a, b) => a[1] - b[1]).slice(0, 5);
    const mv = (id: string) => { const d = (before[id] ?? now[id]) - now[id]; return d > 0 ? ` (▲${d})` : d < 0 ? ` (▼${-d})` : ""; };
    const me = now[g.userTeamId];
    addMsg(g, { from: "Riot Games", kind: "news", subject: `Global Power Ranking ${g.date.slice(0, 7)}`,
      body: top.map(([id, r]) => `${r}. ${g.teams[id]?.name}${mv(id)}`).join("\n") + (me ? `\n\nTim kamu: #${me}${mv(g.userTeamId)}.` : ""), link: "/rankings" });
  }
}

/** Current ranking of VCT teams, best first. */
export function gprRanking(g: GameState) {
  ensureGpr(g);
  return Object.values(g.teams).filter((t) => !t.tier).map((t) => ({ team: t, pts: gprPoints(g, t.id) })).sort((a, b) => b.pts - a.pts);
}

/** Rank of every team in a snapshot (for movement). */
export function snapRanks(snap?: { pts: Record<string, number> }) {
  const out: Record<string, number> = {};
  if (!snap) return out;
  Object.entries(snap.pts).sort((a, b) => b[1] - a[1]).forEach(([id], i) => { out[id] = i + 1; });
  return out;
}
