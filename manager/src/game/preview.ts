// Season preview. Before every season the media rank the user's league from squad strength and
// last season's form, each pundit with his own take, name the favourites for Champions and young
// players to watch. At season end the user's finish is held up against the prediction: beating it
// lifts the manager's reputation and the owner's trust, falling short costs some.
import { trust } from "./owner";
import { addMsg } from "./inbox";
import { gprPoints } from "./gpr";
import { saltOf } from "./hosts";
import { computeCA } from "./player";
import { clamp, Rng } from "./rng";
import { ageOn } from "./dates";
import { leagueTeams, vctTeams } from "./world";
import type { GameState, Team } from "./types";

export interface Preview {
  season: number;
  ranks: string[];                         // consensus order, user's league
  pundits: { name: string; outlet: string; ranks: string[]; quote: string }[];
  favourites: string[];                    // Champions favourites, all regions
  watch: string[];                         // young players to watch
  result?: { predicted: number; actual: number; note: string };
}

const PUNDITS = [{ name: "Rara Wicaksana", outlet: "Ronde 13" }, { name: "Daniel Ko", outlet: "Spike Report" }, { name: "Marta Silva", outlet: "Map Pool Weekly" }];

const squadCA = (g: GameState, t: Team) => {
  const c = t.playerIds.map((id) => computeCA(g.players[id])).filter(Boolean).sort((a, b) => b - a).slice(0, 5);
  return c.reduce((s, x) => s + x, 0) / Math.max(1, c.length);
};
const strength = (g: GameState, t: Team) => squadCA(g, t) * 10 + gprPoints(g, t.id) * 0.35;

export function makePreview(g: GameState): Preview {
  const rng = new Rng(saltOf(`${g.saveId}-${g.season}-preview`));
  const teams = leagueTeams(g);
  const base = new Map(teams.map((t) => [t.id, strength(g, t)]));
  const spread = Math.max(1, Math.max(...base.values()) - Math.min(...base.values()));
  const pundits = PUNDITS.map((pd) => {
    const ranks = [...teams].sort((a, b) => base.get(b.id)! + rng.gauss(0, spread * 0.08) - (base.get(a.id)! + rng.gauss(0, spread * 0.08))).map((t) => t.id);
    const pick = g.teams[ranks[0]], dark = g.teams[ranks[Math.min(ranks.length - 1, rng.int(4, 7))]];
    const quote = rng.pick([`${pick.short} juara. Skuad mereka paling dalam.`, `Kuda hitam saya: ${dark.short}. Jangan remehkan mereka.`, `${pick.short} favorit, tapi jarak ke peringkat 4 tipis sekali.`, `Musim ini soal konsistensi. ${pick.short} punya itu.`]);
    return { ...pd, ranks, quote };
  });
  const pos = (id: string) => pundits.reduce((s, p) => s + p.ranks.indexOf(id), 0) / pundits.length;
  const ranks = teams.map((t) => t.id).sort((a, b) => pos(a) - pos(b) || base.get(b)! - base.get(a)!);
  const favourites = vctTeams(g).sort((a, b) => strength(g, b) - strength(g, a)).slice(0, 4).map((t) => t.id);
  const watch = teams.flatMap((t) => t.playerIds).map((id) => g.players[id]).filter((p) => p && ageOn(p.birth, g.date) <= 21)
    .sort((a, b) => computeCA(b) + (b.pa - computeCA(b)) * 0.4 - computeCA(a) - (a.pa - computeCA(a)) * 0.4).slice(0, 3).map((p) => p.id);
  return { season: g.season, ranks, pundits, favourites, watch };
}

/** Daily: publish the preview once per season. */
export function previewDaily(g: GameState) {
  if (g.unemployed || g.preview?.season === g.season) return;
  g.preview = makePreview(g);
  const p = g.preview;
  const me = p.ranks.indexOf(g.userTeamId) + 1;
  addMsg(g, { from: "Media", kind: "news", subject: `Prediksi musim ${g.season}: ${g.teams[g.userTeamId].short} di posisi ${me}`,
    body: `Konsensus analis menempatkan ${g.teams[p.ranks[0]].name} sebagai favorit juara liga dan timmu di posisi ${me} dari ${p.ranks.length}.\n` + p.pundits.map((x) => `${x.name} (${x.outlet}): "${x.quote}"`).join("\n"),
    link: "/rankings" });
}

/** Season end: compare the user's regional power-ranking finish with the prediction. */
export function previewSeasonEnd(g: GameState) {
  const p = g.preview;
  if (!p || p.season !== g.season || g.unemployed || p.result) return;
  const predicted = p.ranks.indexOf(g.userTeamId) + 1;
  if (predicted <= 0) return;
  const actual = leagueTeams(g).sort((a, b) => gprPoints(g, b.id) - gprPoints(g, a.id)).findIndex((t) => t.id === g.userTeamId) + 1;
  const diff = predicted - actual;
  g.manager.reputation = clamp(g.manager.reputation + clamp(diff, -5, 5), 0, 100);
  trust(g, clamp(Math.round(diff * 1.5), -8, 8), diff >= 0 ? "Melampaui prediksi media" : "Di bawah prediksi media");
  const note = diff >= 2 ? "Melampaui prediksi media" : diff <= -2 ? "Di bawah ekspektasi" : "Sesuai prediksi";
  p.result = { predicted, actual, note };
  addMsg(g, { from: "Media", kind: "news", subject: `${note}: ${g.teams[g.userTeamId].short} finis #${actual} (diprediksi #${predicted})`,
    body: diff >= 2 ? "Analis mengakui mereka meremehkan timmu. Reputasimu naik." : diff <= -2 ? "Musim yang mengecewakan dibanding harapan awal. Owner mencatatnya." : "Musim berjalan kurang lebih seperti yang diperkirakan.", link: "/rankings" });
}
