// Manager career (GDD "Karier manajer"): reputation from results, being sacked without ending the
// save, job offers while unemployed, and approaches from bigger clubs after a good season.
import { addDays } from "./dates";
import { academyPlayers, releaseFromAcademy } from "./academy";
import { addMsg } from "./inbox";
import { computeCA } from "./player";
import { clamp, Rng } from "./rng";
import { activeDeals } from "./sponsors";
import type { GameState, Team } from "./types";
import { leagueTeams, ownerTargets } from "./world";
import { queueMove, userLeft } from "./jobs";
import { socialTransferManager } from "./social";

export const managerRep = (g: GameState, d: number) => { g.manager.reputation = clamp(g.manager.reputation + d, 0, 100); };

function offer(g: GameState, t: Team, why: string) {
  addMsg(g, { from: t.name, kind: "board", important: true, subject: `${t.name} menawarimu posisi manajer`,
    body: `${why}\nReputasi klub ${t.reputation}, saldo $${Math.round(t.balance / 1000)}rb, CA starter rata-rata ${Math.round(t.starters.reduce((s, id) => s + computeCA(g.players[id]), 0) / 5)}.\nMenerima berarti meninggalkan klub sekarang (kalau masih ada).`,
    action: { type: "jobOffer", fromTeamId: t.id } });
}

/** The user founded this organisation (New game > Organisasi baru): an owner cannot sack himself. */
export const isFounder = (g: GameState) => g.userTeamId.startsWith("org-user-") && !g.unemployed;

/** Season end at a founded org when the backers have lost faith: no sacking, but money gets tighter. */
export function founderCrisis(g: GameState) {
  const t = g.teams[g.userTeamId];
  g.owner.trust = 35;
  managerRep(g, -5);
  g.board = { ...(g.board ?? { asked: {}, fanMood: 55 }), fanMood: Math.max(20, (g.board?.fanMood ?? 55) - 10) };
  addMsg(g, { from: "Investor", kind: "board", important: true, subject: "Investor kehilangan kepercayaan",
    body: `${t.name} organisasimu sendiri, jadi kamu tidak bisa dipecat. Tapi musim ini jauh dari target dan investor mulai ragu: reputasimu sebagai manajer turun dan fans kecewa. Kejar target musim depan supaya dana tetap mengalir.`, link: "/club" });
}

/** Called at season end when the owner has lost faith. */
export function sack(g: GameState, rng: Rng) {
  const old = g.teams[g.userTeamId];
  g.unemployed = { since: g.date, from: old.id };
  userLeft(g, old.id);
  managerRep(g, -10);
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Kamu diberhentikan",
    body: `Kepercayaan owner ${old.name} habis (${Math.round(g.owner.trust)}/100). Kariermu belum selesai: klub lain bisa menawarimu pekerjaan.` });
  jobOffers(g, rng, 2);
}

/** Clubs in the league that would hire this manager now. */
export function jobOffers(g: GameState, rng: Rng, n: number) {
  const cur = g.unemployed ? null : g.userTeamId;
  const ceiling = 3000 + g.manager.reputation * 60;
  const pool = leagueTeams(g).filter((t) => t.id !== cur && t.id !== g.unemployed?.from && t.reputation <= ceiling)
    .sort((a, b) => b.reputation - a.reputation);
  const open = new Set(g.inbox.filter((m) => m.action?.type === "jobOffer" && !m.resolved).map((m) => m.action!.fromTeamId));
  const picks = rng.shuffle(pool.filter((t) => !open.has(t.id)).slice(0, Math.max(n + 2, 4))).slice(0, n);
  for (const t of picks) offer(g, t, g.unemployed ? "Mereka butuh manajer baru dan tertarik dengan pengalamanmu." : "Mereka terkesan dengan musimmu dan ingin kamu memimpin proyek mereka.");
}

export function acceptJob(g: GameState, msgId: string, accept: boolean) {
  const m = g.inbox.find((x) => x.id === msgId);
  if (!m?.action?.fromTeamId || m.resolved) return;
  if (!accept) { m.resolved = "Kamu menolak tawaran ini."; return; }
  const t = g.teams[m.action.fromTeamId];
  for (const x of g.inbox) if (x.action?.type === "jobOffer" && !x.resolved && x.id !== m.id) x.resolved = "Kamu sudah menerima pekerjaan lain.";
  if (queueMove(g, t.id)) {
    m.resolved = `Kamu menerima tawaran ${t.name}. Kamu mulai bertugas saat musim baru dimulai.`;
    addMsg(g, { from: t.name, kind: "board", important: true, subject: "Sampai jumpa musim depan", body: `Kontrakmu dengan ${t.name} mulai berlaku saat musim ${g.season + 1} dimulai.` + (g.unemployed ? "" : ` Sampai itu kamu tetap memimpin ${g.teams[g.userTeamId].name}.`) });
    return;
  }
  switchTo(g, t);
  m.resolved = `Kamu resmi jadi manajer ${t.name}.`;
}

/** The user takes over another club now. */
export function switchTo(g: GameState, t: Team) {
  const prev = g.teams[g.userTeamId];
  const wasEmployed = !g.unemployed;
  for (const d of activeDeals(g)) d.status = "selesai";
  for (const p of academyPlayers(g)) releaseFromAcademy(g, p);
  if (wasEmployed) { userLeft(g, prev.id); socialTransferManager(g, prev, t); }
  if (g.jobs) g.jobs.vacancies = g.jobs.vacancies.filter((v) => v.teamId !== t.id);
  for (const a of g.jobs?.apps ?? []) if (a.status !== "ditolak") a.status = a.teamId === t.id ? "ditawari" : "ditolak";
  g.userTeamId = t.id;
  g.unemployed = undefined;
  g.manager.joined = g.date;
  g.shortlist = [];
  g.board = { asked: {}, fanMood: 55 };
  const rank = leagueTeams(g).sort((a, b) => b.reputation - a.reputation).findIndex((x) => x.id === t.id);
  g.owner = { trust: 55, targets: ownerTargets(Math.max(0, rank)), personality: g.owner.personality };
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: `Selamat datang di ${t.name}`,
    body: (wasEmployed ? `Kamu meninggalkan ${prev.name}. ` : "") + `Target owner:\n` + g.owner.targets.map((x) => `• [${x.level}] ${x.label}`).join("\n"), link: "/club" });
}

/** Daily while unemployed: more offers if nobody bit. */
export function careerDaily(g: GameState, rng: Rng) {
  if (!g.unemployed) return;
  const open = g.inbox.some((m) => m.action?.type === "jobOffer" && !m.resolved);
  if (!open && g.date >= addDays(g.unemployed.since, 14) && rng.chance(0.15)) jobOffers(g, rng, 1);
}

/** Season end while employed: a successful manager may be approached by a bigger club. */
export function careerSeasonEnd(g: GameState, rng: Rng) {
  if (g.unemployed) return;
  const t = g.teams[g.userTeamId];
  const bigger = leagueTeams(g).filter((x) => x.reputation > t.reputation + 500 && x.reputation <= 3000 + g.manager.reputation * 60);
  if (bigger.length && rng.chance(0.25 + g.manager.reputation / 250)) offer(g, rng.pick(bigger), "Mereka terkesan dengan musimmu dan ingin kamu memimpin proyek mereka.");
}
