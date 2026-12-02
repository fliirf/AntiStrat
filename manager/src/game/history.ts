// Competition archive, honours and team history. Every finished competition (VCT leagues of all
// regions, Masters, Champions, Challengers splits and Ascension) leaves an archive entry with team
// names frozen at the time, a line in each placed team's history and an honour for its players, so
// past winners and careers survive season rollovers (FM-style "past winners" and trophy cabinet).
import { compAwards } from "./awards";
import { ensureHosts } from "./hosts";
import type { ArchiveEntry, Competition, GameState, RegionId } from "./types";

const MAX_TEAM_HISTORY = 16;
const MAX_HONOURS = 40;

/** "Juara", "Runner-up", "Semifinal", "3", "5-6", "Juara Upper" -> honour wording. */
export function placingText(label: string): string {
  if (label.startsWith("Juara")) return label;
  if (label === "Runner-up") return "Runner-up";
  if (label === "Semifinal") return "Semifinalis";
  return `Peringkat ${label}`;
}

const isTitle = (label: string) => label.startsWith("Juara");

export const archiveOf = (g: GameState) => (g.archive ??= []);

/**
 * Record a finished competition. `order` is the final ranking (champion first) and `labels` the
 * placing text per team. Idempotent per season and competition id.
 */
export function recordResult(g: GameState, e: { season: number; compId: string; name: string; short: string; kind: ArchiveEntry["kind"]; region?: RegionId; host?: string },
  order: string[], labelOf: (id: string, i: number) => string) {
  const arc = archiveOf(g);
  if (arc.some((a) => a.season === e.season && a.compId === e.compId)) return;
  const top = order.filter((id) => g.teams[id]).map((id, i) => [id, labelOf(id, i)] as [string, string]);
  if (!top.length) return;
  const names = Object.fromEntries(top.map(([id]) => [id, g.teams[id].name]));
  arc.unshift({ ...e, champion: top[0][0], runnerUp: top[1]?.[0], top, names });
  // the archive grows by ~40 entries a season; keep twenty seasons
  if (arc.length > 900) arc.length = 900;
  for (const [id, lab] of top) {
    const t = g.teams[id];
    const line = `${isTitle(lab) ? lab : lab === "Runner-up" ? "#2" : `#${lab.replace("Semifinal", "3-4")}`} ${e.name}`;
    t.history = [line, ...(t.history ?? [])].slice(0, MAX_TEAM_HISTORY);
    for (const pid of t.starters.length ? t.starters : t.playerIds) {
      const p = g.players[pid];
      if (!p) continue;
      p.honours = [`${placingText(lab)} ${e.name} (${t.name})`, ...(p.honours ?? [])].slice(0, MAX_HONOURS);
    }
  }
}

/** Archive a VCT competition from its placings (leagues, Kickoff, Masters, Champions). */
export function recordComp(g: GameState, c: Competition) {
  if (!c.placings) return;
  const order = Object.keys(c.placings);
  recordResult(g, { season: g.season, compId: c.id, name: c.name, short: c.short, kind: c.kind === "event" ? "event" : "league", region: c.region ?? (c.kind === "league" ? g.region : undefined), host: c.host?.city },
    order, (id) => c.placings![id]);
  compAwards(g, c);
}

const COMP_ID = /^(?:(americas|emea|pacific|china)-)?(kickoff|stage1|stage2|masters1|masters2|champions)-(\d{4})$/;
const DEFAULT_EVENT_NAME = /^(Masters( Santiago| London)?|VCT Champions) \d{4}$/;

/** Give the season's competitions their host city, and the international events their host name. */
export function applyHosts(g: GameState) {
  const h = ensureHosts(g, g.season);
  for (const c of g.comps) {
    const m = COMP_ID.exec(c.id);
    if (!m || Number(m[3]) !== g.season) continue;
    const kind = m[2] as "kickoff" | "stage1" | "stage2" | "masters1" | "masters2" | "champions";
    const region = (m[1] as RegionId | undefined) ?? g.region;
    if (kind === "masters1" || kind === "masters2" || kind === "champions") {
      c.host = h[kind];
      if (DEFAULT_EVENT_NAME.test(c.name)) c.name = kind === "champions" ? `VCT Champions ${h.champions.city} ${g.season}` : `Masters ${h[kind].city} ${g.season}`;
    } else c.host = h[kind][region];
  }
}
