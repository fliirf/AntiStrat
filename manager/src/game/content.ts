// Streaming and content. Players have their own following and stream in their free hours; with a
// streaming clause in the contract the club takes a share of that income. Streaming costs rest:
// more hours means more fatigue and mental load, and players who want to stream more than they are
// allowed grow unhappy. The club can also run its own content team (vlogs, behind the scenes,
// a creator house), which costs money each month, earns from the fan base and grows it.
import { addMsg, ledger } from "./inbox";
import { clubFx } from "./infra";
import { clamp } from "./rng";
import type { GameState, Player, Team } from "./types";

export type StreamHours = 0 | 5 | 10 | 20;
export const STREAM_OPTIONS: StreamHours[] = [0, 5, 10, 20];
export type House = "none" | "standar" | "besar";
export const HOUSES: Record<House, { label: string; cost: number; perFan: number; growth: number; help: string }> = {
  none: { label: "Tanpa tim konten", cost: 0, perFan: 0, growth: 0, help: "Tidak ada biaya, tidak ada konten." },
  standar: { label: "Tim konten kecil", cost: 6000, perFan: 0.03, growth: 0.005, help: "Vlog mingguan dan highlight. Untung kecil, fans tumbuh pelan." },
  besar: { label: "Creator house", cost: 15000, perFan: 0.06, growth: 0.012, help: "Produksi penuh dan kolaborasi kreator. Butuh fanbase besar agar untung." },
};
export const CLUB_SHARE = 0.3;

export interface ContentState { hours: Record<string, StreamHours>; house: House; last?: { month: string; club: number; share: number; house: number } }
const cs = (g: GameState): ContentState => (g.content ??= { hours: {}, house: "none" });
export const contentState = cs;

export const followers = (p: Player) => p.followers ?? Math.round(800 + Math.pow(clamp(p.reputation, 0, 100) / 100, 2) * 400_000);

/** Hours a player wants to stream each week, from his personality and following. */
export function wantedHours(p: Player): StreamHours {
  const f = followers(p);
  if (p.hidden.profesionalisme >= 16) return f > 150_000 ? 5 : 0;
  if (f > 200_000) return 20;
  if (f > 50_000 || p.hidden.ambisi >= 15) return 10;
  return 5;
}

export const hoursOf = (g: GameState, p: Player): StreamHours => cs(g).hours[p.id] ?? (p.contract?.streaming ? 5 : wantedHours(p) >= 10 ? 5 : 0);

export function setHours(g: GameState, id: string, h: StreamHours) { cs(g).hours[id] = h; }
export function setHouse(g: GameState, h: House) { cs(g).house = h; }

function hype(g: GameState, t: Team) {
  const mood = g.board?.fanMood ?? 55;
  const intl = g.comps.some((c) => c.kind === "event" && !c.tier2 && c.status === "running" && g.fixtures.some((f) => f.compId === c.id && (f.home === t.id || f.away === t.id)));
  return 1 + (mood - 50) / 100 + (intl ? 0.5 : 0);
}

/** Monthly income of one player's streams (before the club's share). */
export function streamIncome(g: GameState, p: Player, h = hoursOf(g, p)) {
  const t = p.teamId ? g.teams[p.teamId] : null;
  const viewers = followers(p) * 0.004 * (t ? hype(g, t) : 1);
  return Math.round(viewers * h * 4.3 * 0.06 * (t ? clubFx(g, t).content : 1));
}

/** Weekly fatigue and stress cost of streaming, applied to the user's players. */
export function contentWeekly(g: GameState) {
  if (g.unemployed) return;
  const t = g.teams[g.userTeamId];
  for (const id of t.playerIds) {
    const p = g.players[id];
    if (!p) continue;
    const h = hoursOf(g, p);
    p.fatigue = clamp(p.fatigue + h * 0.3, 0, 100);
    if (h >= 10) p.stress = clamp((p.stress ?? 20) + (h - 5) * 0.1, 0, 100);
    const want = wantedHours(p);
    if (want > h + 5) p.morale = clamp(p.morale - 1, 0, 100);
  }
}

/** Monthly: followers grow, the club books its share and the content team's result. */
export function contentMonthly(g: GameState) {
  const month = g.date.slice(0, 7);
  for (const p of Object.values(g.players)) {
    if (!p.teamId) continue;
    const f = followers(p);
    const form = p.form?.length ? p.form.reduce((s, x) => s + x, 0) / p.form.length : 1;
    const h = p.teamId === g.userTeamId ? hoursOf(g, p) : wantedHours(p) >= 10 ? 10 : 5;
    p.followers = Math.round(f * clamp(1 + h / 1500 + (form - 1) * 0.08 + (p.reputation - 40) / 6000, 0.97, 1.06));
  }
  if (g.unemployed) return;
  const t = g.teams[g.userTeamId], s = cs(g);
  let share = 0;
  for (const id of t.playerIds) {
    const p = g.players[id];
    if (p?.contract?.streaming) share += Math.round(streamIncome(g, p) * CLUB_SHARE);
  }
  const H = HOUSES[s.house];
  const house = s.house === "none" ? 0 : Math.round(t.fans * H.perFan * hype(g, t) * clubFx(g, t).content) - H.cost;
  if (s.house !== "none") t.fans = Math.round(t.fans * (1 + H.growth));
  t.balance += share + house;
  if (share) ledger(g, "Streaming & konten", share, `Bagi hasil streaming ${Math.round(CLUB_SHARE * 100)}%`);
  if (s.house !== "none") ledger(g, "Streaming & konten", house, HOUSES[s.house].label);
  s.last = { month, club: share + house, share, house };
  // a star who is held back from streaming says so
  const starved = t.playerIds.map((id) => g.players[id]).find((p) => p && wantedHours(p) >= hoursOf(g, p) + 10 && p.morale < 50);
  if (starved) addMsg(g, { from: starved.handle, kind: "player", subject: `${starved.handle} ingin lebih banyak stream`, body: `${starved.handle} merasa jatah streamingnya terlalu kecil untuk following-nya (${followers(starved).toLocaleString("id-ID")} pengikut).`, link: "/finances" });
}
