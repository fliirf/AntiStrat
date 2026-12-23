// The review after a match: what really decided it, read from the round log and the box score, and
// what the team can work on because of it.
import { MAP_NAMES } from "./data/agents";
import { expectedRating, mapRating } from "./growth";
import { computeCA } from "./player";
import type { AttrKey, Fixture, GameState, SeriesResult } from "./types";

export interface Finding { key: string; severity: number; title: string; fact: string; fix: string; help: string; attrs?: AttrKey[]; map?: string; player?: string }

const ratio = (a: number, b: number) => (b ? a / b : 0.5);
const pc = (x: number) => `${Math.round(x * 100)}%`;

export function findings(g: GameState, f: Fixture, r: SeriesResult): Finding[] {
  const us = (f.home === g.userTeamId ? 0 : 1) as 0 | 1;
  const mine = r.lineups[us];
  const out: Finding[] = [];
  let fk = 0, fd = 0, atkW = 0, atk = 0, defW = 0, def = 0, plant = 0, plantW = 0, their = 0, theirW = 0, pis = 0, pisW = 0, clu = 0, cluW = 0;
  for (const m of r.maps) {
    for (const id of mine) { const b = m.box[id]; if (b) { fk += b.fk; fd += b.fd; } }
    for (const x of m.rounds) {
      const won = x.winner === us;
      if (x.attacker === us) { atk++; if (won) atkW++; if (x.planted) { plant++; if (won) plantW++; } }
      else { def++; if (won) defW++; if (x.planted) { their++; if (won) theirW++; } }
      if (x.buys[us] === "pistol") { pis++; if (won) pisW++; }
      for (const c of x.clutches) if (c.team === us) { clu++; if (c.won) cluW++; }
    }
  }
  const add = (x: Finding) => { if (x.severity > 0) out.push(x); };
  const o = ratio(fk, fk + fd);
  add({ key: "opening", severity: (0.5 - o) * 6, title: "Kalah duel pembuka", fact: `Kita cuma ambil kill pertama di ${pc(o)} round.`, fix: "Latih duel pembuka", help: "Seminggu ini aim, reaksi, dan timing lebih cepat berkembang.", attrs: ["aim", "reaksi", "timing", "movement"] });
  add({ key: "attack", severity: (0.47 - ratio(atkW, atk)) * 5, title: "Attack mandek", fact: `Menang ${atkW} dari ${atk} round attack.`, fix: "Rapikan eksekusi attack", help: "Seminggu ini utility, timing, dan trading lebih cepat berkembang.", attrs: ["utility", "timing", "trading"] });
  add({ key: "defense", severity: (0.5 - ratio(defW, def)) * 5, title: "Defense gampang ditembus", fact: `Menang ${defW} dari ${def} round defense.`, fix: "Perbaiki posisi defense", help: "Seminggu ini positioning, map awareness, dan komunikasi lebih cepat berkembang.", attrs: ["positioning", "mapAwareness", "komunikasi"] });
  if (plant >= 4) add({ key: "post", severity: (0.62 - ratio(plantW, plant)) * 4.5, title: "Post-plant sering lepas", fact: `Dari ${plant} plant, cuma ${plantW} jadi round menang.`, fix: "Latih post-plant", help: "Seminggu ini positioning, composure, dan utility lebih cepat berkembang.", attrs: ["positioning", "composure", "utility"] });
  if (their >= 4) add({ key: "retake", severity: (0.3 - ratio(theirW, their)) * 4.5, title: "Retake lemah", fact: `Cuma ${theirW} dari ${their} retake berhasil.`, fix: "Latih retake", help: "Seminggu ini trading, teamwork, dan utility lebih cepat berkembang.", attrs: ["trading", "teamwork", "utility"] });
  if (clu >= 3) add({ key: "clutch", severity: (0.3 - ratio(cluW, clu)) * 3, title: "Clutch gagal terus", fact: `Menang ${cluW} dari ${clu} situasi clutch.`, fix: "Simulasi clutch", help: "Seminggu ini clutch dan composure lebih cepat berkembang.", attrs: ["clutch", "composure", "gameSense"] });
  if (pis >= 2) add({ key: "pistol", severity: (0.45 - ratio(pisW, pis)) * 1.6, title: "Pistol round lepas", fact: `Menang ${pisW} dari ${pis} pistol round.`, fix: "Latih pistol round", help: "Seminggu ini headshot, movement, dan aim lebih cepat berkembang.", attrs: ["headshot", "movement", "aim"] });
  const lost = r.maps.filter((m) => m.score[us] < m.score[1 - us]).sort((a, b) => (a.score[us] - a.score[1 - us]) - (b.score[us] - b.score[1 - us]))[0];
  if (lost) {
    const gap = lost.score[1 - us] - lost.score[us];
    add({ key: "map", severity: gap * 0.12, title: `Kalah di ${MAP_NAMES[lost.map]}`, fact: `Skor ${lost.score[us]}-${lost.score[1 - us]}, familiaritas kita ${Math.round(g.teams[g.userTeamId].tactics.familiarity[lost.map] ?? 50)}.`, fix: `Bedah ulang ${MAP_NAMES[lost.map]}`, help: `Familiaritas ${MAP_NAMES[lost.map]} naik 5 dan latihan playbook fokus ke sana.`, map: lost.map });
  }
  const form = mine.map((id) => {
    const p = g.players[id], xs = r.maps.filter((m) => m.box[id]);
    const avg = xs.reduce((s, m) => s + mapRating(m.box[id], m.rounds.length), 0) / Math.max(1, xs.length);
    return { p, avg, gap: p ? avg - expectedRating(computeCA(p)) : 0 };
  }).filter((x) => x.p).sort((a, b) => a.gap - b.gap);
  const low = form[0];
  if (low && low.gap < -0.12) add({ key: "pemain", severity: -low.gap * 3.2, title: `${low.p.handle} jauh di bawah level biasanya`, fact: `Rating ${low.avg.toFixed(2)}, biasanya sekitar ${expectedRating(computeCA(low.p)).toFixed(2)}.`, fix: `Dampingi ${low.p.handle}`, help: "Review pribadi: morale +7, beban mental -8.", player: low.p.id });
  return out.sort((a, b) => b.severity - a.severity);
}

/** The best performer, for the headline of the review. */
export function standout(g: GameState, f: Fixture, r: SeriesResult) {
  const us = f.home === g.userTeamId ? 0 : 1;
  return r.lineups[us].map((id) => ({ p: g.players[id], v: r.maps.filter((m) => m.box[id]).reduce((s, m, _i, a) => s + mapRating(m.box[id], m.rounds.length) / a.length, 0) })).filter((x) => x.p).sort((a, b) => b.v - a.v)[0];
}
