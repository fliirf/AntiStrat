// Hall of Fame. When a player retires his career is scored from titles, awards, peak ability,
// reputation and maps played. Enough and he is inducted, with the highlights of his career and the
// clubs he won with. Clubs keep their own legends: inductees who won something in their colours.
import { THIRD_PARTY_RE } from "./thirdparty";
import { addMsg } from "./inbox";
import { computeCA } from "./player";
import type { GameState, Player, Team } from "./types";

export interface HallEntry {
  id: string; handle: string; name: string; nationality: string; role: string;
  inducted: number; score: number; peakCA: number; maps: number;
  highlights: string[]; teams: string[]; titles: number;
}

export const HALL_THRESHOLD = 60;

function honourPoints(h: string): number {
  const l = h.toLowerCase();
  if (l.startsWith("mvp final")) return 5;
  if (l.startsWith("mvp musim")) return 14;
  if (l.startsWith("mvp")) return l.includes("champions") ? 12 : l.includes("masters") ? 8 : 4;
  if (l.startsWith("all-pro")) return 5;
  if (l.startsWith("rookie")) return 2;
  if (THIRD_PARTY_RE.test(h)) return l.startsWith("juara") ? 2 : 0;
  const intlChamp = l.includes("champions"), masters = l.includes("masters");
  if (l.startsWith("juara")) return intlChamp ? 30 : masters ? 15 : l.includes("challengers") || l.includes("ascension") ? 2 : 6;
  if (l.startsWith("runner-up") || l.startsWith("peringkat 2")) return intlChamp ? 10 : masters ? 5 : 2;
  if (l.startsWith("semifinalis") || l.startsWith("peringkat 3")) return intlChamp ? 5 : masters ? 2 : 0;
  return 0;
}

export const careerMaps = (p: Player) => (p.careerMaps ?? p.career?.maps ?? 0) + p.stats.maps;
export const peakCA = (p: Player) => Math.max(computeCA(p), p.peakCA ?? 0, ...p.caHistory.map((x) => x.ca));

export function legacyScore(p: Player) {
  const hon = (p.honours ?? []).reduce((s, h) => s + honourPoints(h), 0);
  return Math.round(hon + p.reputation * 0.35 + Math.max(0, peakCA(p) - 150) * 0.6 + careerMaps(p) / 25);
}

/** Season reset: fold this season's maps into the career count. */
export function foldCareerMaps(g: GameState) {
  for (const p of Object.values(g.players)) p.careerMaps = careerMaps(p);
}

/** Called for a player who retires for good. */
export function considerHall(g: GameState, p: Player, team: Team | null) {
  const score = legacyScore(p);
  if (score < HALL_THRESHOLD) return;
  const honours = p.honours ?? [];
  const highlights = [...honours].sort((a, b) => honourPoints(b) - honourPoints(a)).filter((h) => honourPoints(h) >= 5).slice(0, 6);
  const teams = [...new Set(honours.filter((h) => h.toLowerCase().startsWith("juara")).map((h) => h.match(/\(([^)]+)\)\s*$/)?.[1]).filter((x): x is string => !!x))];
  if (team && !teams.includes(team.name)) teams.push(team.name);
  const e: HallEntry = { id: p.id, handle: p.handle, name: `${p.firstName} ${p.lastName}`, nationality: p.nationality, role: p.primaryRole,
    inducted: g.season, score, peakCA: peakCA(p), maps: careerMaps(p), highlights, teams, titles: honours.filter((h) => h.toLowerCase().startsWith("juara")).length };
  (g.hallOfFame ??= []).unshift(e);
  const ours = team?.id === g.userTeamId || teams.includes(g.teams[g.userTeamId]?.name ?? "\u0000");
  addMsg(g, { from: "Media", kind: "news", important: ours, subject: `${p.handle} masuk Hall of Fame`,
    body: `${p.handle} pensiun dengan ${e.titles} gelar dan skor warisan ${score}. ${highlights.length ? `Sorotan: ${highlights.slice(0, 3).join("; ")}.` : ""}`, link: "/history/hall" });
}

/** Inductees who won a title with this club. */
export const clubLegends = (g: GameState, t: Team) => (g.hallOfFame ?? []).filter((e) => e.teams.includes(t.name));
