// Awards. Every finished VCT competition (Kickoff, Cups, Masters, Champions) names an MVP from the
// whole event and, where a single final decides the title, a Final MVP. At the end of each season
// the scene names a Season MVP, an All-Pro team (best duelist, initiator, controller, sentinel and
// one flex) and a Rookie of the Year. Names are frozen at the time, like the archive, and each award
// is written into the player's honours.
import { ageOn } from "./dates";
import { mapRating } from "./growth";
import { addMsg } from "./inbox";
import { clamp } from "./rng";
import type { BoxLine, Competition, Fixture, GameState, Player, SeriesResult } from "./types";

export interface CompLine extends BoxLine { maps: number; rounds: number; team: string }
export interface AwardPick { id: string; name: string; team: string; teamName: string; rating: number; note?: string }
export interface SeasonAwards { mvp?: AwardPick; allPro: AwardPick[]; rookie?: AwardPick }

const MAX_HONOURS = 40;

/** Rating of pooled stats, about 1.0 for an average tier-1 player. */
export function ratingOf(b: BoxLine & { maps: number; rounds: number }) {
  if (!b.rounds) return 0;
  const base = mapRating({ ...b, clutchWon: b.clutchWon / Math.max(1, b.maps) }, b.rounds);
  const acs = (b.acs ?? 0) / b.rounds, apr = (b.a ?? 0) / b.rounds;
  return clamp(base + 0.12 * (acs / 200 - 1) + 0.15 * (apr - 0.28), 0.4, 1.9);
}

const honour = (p: Player | undefined, text: string) => { if (p) p.honours = [text, ...(p.honours ?? [])].slice(0, MAX_HONOURS); };
const pick = (g: GameState, id: string, team: string, rating: number, note?: string): AwardPick =>
  ({ id, name: g.players[id]?.handle ?? id, team, teamName: g.teams[team]?.name ?? team, rating: Math.round(rating * 100) / 100, ...(note ? { note } : {}) });

const isFinal = (f: Fixture) => f.round === "Final" || f.round === "Grand Final";

/** After every VCT series: per-competition lines, VCT debut, and the MVP of a final. */
export function awardsSeries(g: GameState, f: Fixture, res: SeriesResult) {
  const cs = ((g.compStats ??= {})[f.compId] ??= {});
  const series: Record<string, CompLine> = {};
  res.lineups.forEach((lu, side) => {
    const team = side === 0 ? f.home : f.away;
    for (const id of lu) {
      const p = g.players[id];
      if (p) p.vctDebut ??= p.career?.maps ? 0 : g.season;
      for (const m of res.maps) {
        const b = m.box[id];
        if (!b) continue;
        for (const L of [cs, series]) {
          const l = (L[id] ??= { k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0, a: 0, dmg: 0, acs: 0, maps: 0, rounds: 0, team });
          l.k += b.k; l.d += b.d; l.fk += b.fk; l.fd += b.fd; l.kast += b.kast; l.clutchWon += b.clutchWon;
          l.a! += b.a ?? 0; l.dmg! += b.dmg ?? 0; l.acs! += b.acs ?? 0; l.maps++; l.rounds += m.rounds.length; l.team = team;
        }
      }
    }
  });
  if (isFinal(f) && f.result) {
    const best = Object.entries(series).filter(([, l]) => l.team === f.result!.winner).sort((a, b) => ratingOf(b[1]) - ratingOf(a[1]))[0];
    if (best) f.mvp = best[0];
  }
}

/** When a competition finishes: event MVP and Final MVP. */
export function compAwards(g: GameState, c: Competition) {
  if (c.awards || !c.placings) return;
  const lines = g.compStats?.[c.id] ?? {};
  const maxMaps = Math.max(0, ...Object.values(lines).map((l) => l.maps));
  if (!maxMaps) return;
  const order = Object.keys(c.placings);
  const bonus = (team: string) => { const i = order.indexOf(team); return i === 0 ? 0.1 : i === 1 ? 0.06 : i >= 0 && i < 4 ? 0.03 : 0; };
  const cand = Object.entries(lines).filter(([, l]) => l.maps >= Math.ceil(maxMaps * 0.5));
  const best = cand.sort((a, b) => ratingOf(b[1]) + bonus(b[1].team) - (ratingOf(a[1]) + bonus(a[1].team)))[0];
  const fin = g.fixtures.find((f) => f.compId === c.id && isFinal(f) && f.result?.winner === c.champion && f.mvp);
  c.awards = {};
  if (best) c.awards.mvp = pick(g, best[0], best[1].team, ratingOf(best[1]), `${best[1].maps} map`);
  if (fin?.mvp) { const l = lines[fin.mvp]; c.awards.finalMvp = pick(g, fin.mvp, fin.result!.winner, l ? ratingOf(l) : 0); }
  if (c.awards.mvp) honour(g.players[c.awards.mvp.id], `MVP ${c.name} (${c.awards.mvp.teamName})`);
  if (c.awards.finalMvp) honour(g.players[c.awards.finalMvp.id], `MVP Final ${c.name} (${c.awards.finalMvp.teamName})`);
  const arc = (g.archive ?? []).find((a) => a.compId === c.id && a.season === g.season);
  if (arc) arc.awards = c.awards;
  const mine = c.kind === "event" || !c.region || c.region === g.region;
  if (mine && c.awards.mvp) addMsg(g, { from: "Media", kind: "news", subject: `${c.awards.mvp.name} MVP ${c.name}`,
    body: `${c.awards.mvp.name} (${c.awards.mvp.teamName}) dinobatkan MVP ${c.name} dengan rating ${c.awards.mvp.rating.toFixed(2)}.` +
      (c.awards.finalMvp ? ` MVP final: ${c.awards.finalMvp.name} (${c.awards.finalMvp.teamName}).` : ""), link: `/player/${c.awards.mvp.id}` });
}

/** Season end (before the stats reset): Season MVP, All-Pro team and Rookie of the Year. */
export function seasonAwards(g: GameState) {
  const all = (g.seasonAwards ??= {});
  if (all[g.season]) return;
  const ps = Object.values(g.players).filter((p) => p.teamId && !g.teams[p.teamId]?.tier && p.stats.maps >= 20);
  if (!ps.length) return;
  const maxCP = Math.max(1, ...Object.values(g.teams).map((t) => t.champPoints));
  const r = (p: Player) => ratingOf(p.stats);
  const score = (p: Player) => r(p) + 0.08 * (g.teams[p.teamId!]?.champPoints ?? 0) / maxCP;
  const sorted = [...ps].sort((a, b) => score(b) - score(a));
  const mk = (p: Player, note?: string) => pick(g, p.id, p.teamId!, r(p), note);
  const out: SeasonAwards = { allPro: [] };
  out.mvp = mk(sorted[0], `${sorted[0].stats.maps} map`);
  const used = new Set<string>();
  for (const cls of ["duelist", "initiator", "controller", "sentinel"] as const) {
    const p = sorted.find((x) => x.cls === cls && !used.has(x.id));
    if (p) { used.add(p.id); out.allPro.push(mk(p, cls)); }
  }
  const flex = sorted.find((x) => !used.has(x.id));
  if (flex) out.allPro.push(mk(flex, "flex"));
  const rookies = sorted.filter((p) => p.vctDebut === g.season && (g.world === "asli" || ageOn(p.birth, g.date) <= 21));
  if (rookies[0]) out.rookie = mk(rookies[0], `${ageOn(rookies[0].birth, g.date)} tahun`);
  all[g.season] = out;
  honour(g.players[out.mvp.id], `MVP Musim ${g.season} (${out.mvp.teamName})`);
  for (const a of out.allPro) honour(g.players[a.id], `All-Pro ${g.season} (${a.teamName})`);
  if (out.rookie) honour(g.players[out.rookie.id], `Rookie of the Year ${g.season} (${out.rookie.teamName})`);
  const mine = [out.mvp, ...out.allPro, out.rookie].filter((a) => a && a.team === g.userTeamId).map((a) => a!.name);
  addMsg(g, { from: "Media", kind: "news", important: mine.length > 0, subject: `Penghargaan musim ${g.season}: ${out.mvp.name} MVP`,
    body: `MVP musim: ${out.mvp.name} (${out.mvp.teamName}, rating ${out.mvp.rating.toFixed(2)}).\nAll-Pro: ${out.allPro.map((a) => `${a.name} (${a.teamName})`).join(", ")}.` +
      (out.rookie ? `\nRookie of the Year: ${out.rookie.name} (${out.rookie.teamName}).` : "") +
      (mine.length ? `\nDari tim kamu: ${[...new Set(mine)].join(", ")}.` : ""), link: "/history/awards" });
}
