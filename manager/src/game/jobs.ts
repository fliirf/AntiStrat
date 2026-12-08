// Manager job market. AI clubs lose patience with their head coach after bad runs, which opens a
// vacancy. The user can apply to any vacancy his reputation reaches, in any region, and is invited
// to an interview with the club's board: three questions about ambition, money and the roster,
// scored against what the club wants. A strong manager may be approached mid-season by a bigger
// club with a vacancy. A job in another region starts when the new season does, since the
// season's leagues are already running.
import { daysBetween, addDays, weekday } from "./dates";
import { addMsg } from "./inbox";
import { computeCA } from "./player";
import { clamp, Rng } from "./rng";
import { REGION_NAMES } from "./data/countries";
import { IdGen, makeStaff, vctTeams } from "./world";
import type { GameState, RegionId, Team } from "./types";

export interface Vacancy { teamId: string; since: string; was?: string; why: string }
export interface Application { teamId: string; applied: string; interviewOn: string; status: "menunggu" | "wawancara" | "ditolak" | "ditawari"; answers?: number[]; note?: string }
export interface JobsState { vacancies: Vacancy[]; apps: Application[]; pendingMove?: string; log: { date: string; text: string }[] }

const js = (g: GameState): JobsState => (g.jobs ??= { vacancies: [], apps: [], log: [] });
export const vacancies = (g: GameState) => js(g).vacancies;
export const applications = (g: GameState) => js(g).apps;

/** Highest club reputation that would consider this manager. */
export const repCeiling = (g: GameState) => 3000 + g.manager.reputation * 60;

const headCoach = (g: GameState, t: Team) => t.staffIds.map((id) => g.staff[id]).find((s) => s?.role === "headCoach");

function form(g: GameState, teamId: string, n = 6) {
  return g.fixtures.filter((f) => f.result && (f.home === teamId || f.away === teamId)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, n).map((f) => f.result!.winner === teamId);
}

function log(g: GameState, text: string) { const s = js(g); s.log.unshift({ date: g.date, text }); if (s.log.length > 40) s.log.length = 40; }

/** Weekly (Monday): AI clubs on a bad run may sack their head coach; vacancies get filled. */
export function jobsWeekly(g: GameState, rng: Rng) {
  if (weekday(g.date) !== 1) return;
  const s = js(g);
  for (const t of vctTeams(g)) {
    if (t.id === g.userTeamId || s.vacancies.some((v) => v.teamId === t.id)) continue;
    const f = form(g, t.id);
    const losses = f.filter((w) => !w).length;
    if (f.length < 5 || losses < 4) continue;
    const hc = headCoach(g, t);
    if (!hc || (hc.joined && daysBetween(hc.joined, g.date) < 120)) continue;
    if (!rng.chance(losses >= 5 ? 0.2 : 0.06)) continue;
    t.staffIds = t.staffIds.filter((id) => id !== hc.id);
    hc.teamId = null;
    s.vacancies.push({ teamId: t.id, since: g.date, was: hc.name, why: `${losses} kekalahan dari ${f.length} laga terakhir` });
    log(g, `${t.name} memecat ${hc.name}`);
    if (t.region === g.region || t.reputation >= 6000) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} memecat ${hc.name}`,
      body: `Setelah ${losses} kekalahan dari ${f.length} laga terakhir, ${t.name} berpisah dengan head coach ${hc.name}. Posisinya kini lowong.`, link: "/career" });
    approach(g, rng, t);
  }
  // a club that lost its head coach some other way (or never had one) opens a vacancy too
  for (const t of vctTeams(g)) if (t.id !== g.userTeamId && !headCoach(g, t) && !s.vacancies.some((v) => v.teamId === t.id))
    s.vacancies.push({ teamId: t.id, since: g.date, was: "", why: "posisi kosong" });
  // fill vacancies nobody (or not the user) is in line for
  for (const v of [...s.vacancies]) {
    const app = s.apps.find((a) => a.teamId === v.teamId && (a.status === "menunggu" || a.status === "wawancara" || a.status === "ditawari"));
    const wait = app ? 21 : 12;
    if (s.pendingMove === v.teamId || daysBetween(v.since, g.date) < wait || !rng.chance(0.5)) continue;
    fill(g, rng, v);
  }
}

function fill(g: GameState, rng: Rng, v: Vacancy) {
  const s = js(g), t = g.teams[v.teamId];
  s.vacancies = s.vacancies.filter((x) => x !== v);
  for (const a of s.apps) if (a.teamId === v.teamId && a.status !== "ditolak") { a.status = "ditolak"; a.note = "Klub menunjuk orang lain."; }
  for (const m of g.inbox) if (m.action?.type === "jobOffer" && m.action.fromTeamId === v.teamId && !m.resolved) m.resolved = "Tawaran ini sudah ditarik.";
  if (!t || t.id === g.userTeamId) return;
  const free = Object.values(g.staff).filter((x) => x.role === "headCoach" && !x.teamId && x.name !== v.was).sort((a, b) => b.reputation - a.reputation);
  let hc = free.find((x) => x.reputation <= t.reputation / 100 + 25) ?? free[free.length - 1];
  if (!hc || rng.chance(0.3)) {
    const gen = new IdGen(g.idCounter);
    hc = makeStaff(rng, gen, "headCoach", clamp(Math.round(8 + t.reputation / 1200 + rng.int(-1, 2)), 7, 17), t.region, g.date);
    g.idCounter = gen.n;
    g.staff[hc.id] = hc;
  }
  hc.teamId = t.id;
  hc.joined = g.date;
  t.staffIds.push(hc.id);
  log(g, `${t.name} menunjuk ${hc.name}`);
  if (t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} menunjuk ${hc.name}`, body: `${hc.name} resmi jadi head coach baru ${t.name}.`, link: `/team/${t.id}` });
}

/** A bigger club with a vacancy may approach the user directly. */
function approach(g: GameState, rng: Rng, t: Team) {
  if (g.unemployed) return;
  const me = g.teams[g.userTeamId];
  if (t.reputation < me.reputation + 300 || t.reputation > repCeiling(g)) return;
  if (!rng.chance(0.25 + g.manager.reputation / 300)) return;
  const s = js(g);
  s.apps.push({ teamId: t.id, applied: g.date, interviewOn: addDays(g.date, 2), status: "wawancara", note: "Mereka mendekatimu lebih dulu." });
  addMsg(g, { from: t.name, kind: "board", important: true, subject: `${t.name} ingin bicara denganmu`,
    body: `Board ${t.name} mengundangmu wawancara untuk posisi manajer. Kalau berjalan lancar, mereka akan mengajukan tawaran. Menerima berarti meninggalkan ${me.name}.`, link: "/career" });
}

export function canApply(g: GameState, teamId: string): string | null {
  const t = g.teams[teamId];
  if (!t || !js(g).vacancies.some((v) => v.teamId === teamId)) return "Tidak ada lowongan.";
  if (t.reputation > repCeiling(g)) return "Reputasimu belum cukup untuk klub ini.";
  if (js(g).apps.some((a) => a.teamId === teamId && a.status !== "ditolak")) return "Lamaran sudah dikirim.";
  return null;
}

export function apply(g: GameState, teamId: string) {
  if (canApply(g, teamId)) return;
  js(g).apps.push({ teamId, applied: g.date, interviewOn: addDays(g.date, 3), status: "menunggu" });
}

/** Daily: applications turn into interview invitations. */
export function jobsDaily(g: GameState, rng: Rng) {
  for (const a of js(g).apps) {
    if (a.status !== "menunggu" || g.date < a.interviewOn) continue;
    const t = g.teams[a.teamId];
    const fit = (g.manager.reputation * 60 + 3000 - t.reputation) / 3000;
    if (rng.chance(clamp(0.45 + fit, 0.15, 0.95))) {
      a.status = "wawancara";
      addMsg(g, { from: t.name, kind: "board", subject: `Undangan wawancara dari ${t.name}`, body: "Board ingin mendengar rencanamu. Wawancara bisa dilakukan dari halaman Karier.", link: "/career" });
    } else {
      a.status = "ditolak"; a.note = "Board memilih kandidat lain untuk tahap wawancara.";
      addMsg(g, { from: t.name, kind: "board", subject: `Lamaran ke ${t.name} ditolak`, body: "Terima kasih atas minatmu. Kami melanjutkan dengan kandidat lain." });
    }
  }
}

export interface InterviewQ { text: string; answers: string[] }
/** The board's questions; the "right" answer depends on the club. */
export function interviewQuestions(g: GameState, teamId: string): InterviewQ[] {
  const t = g.teams[teamId];
  return [
    { text: `Target apa yang realistis untuk ${t.name} musim ini?`, answers: ["Bersaing untuk gelar dan tiket internasional.", "Konsisten lolos playoff, lalu naik bertahap.", "Stabilkan tim dulu, hasil menyusul."] },
    { text: "Bagaimana kamu akan memakai anggaran transfer?", answers: ["Belanja pemain jadi yang langsung meningkatkan tim.", "Seimbang: beli seperlunya, jaga keuangan.", "Kembangkan talenta muda dan akademi."] },
    { text: "Apa pendapatmu tentang roster sekarang?", answers: ["Intinya bagus. Saya akan bekerja dengan mereka.", "Perlu dua atau tiga perubahan.", "Perlu dibangun ulang."] },
  ];
}

function wanted(g: GameState, t: Team): number[] {
  const rank = vctTeams(g).filter((x) => x.region === t.region).sort((a, b) => b.reputation - a.reputation).findIndex((x) => x.id === t.id);
  const amb = rank < 4 ? 0 : rank < 8 ? 1 : 2;
  const money = t.aiStyle === "agresif" ? 0 : t.aiStyle === "hemat" ? 1 : 2;
  const cas = t.starters.map((id) => computeCA(g.players[id])).filter(Boolean);
  const avg = cas.reduce((a, b) => a + b, 0) / Math.max(1, cas.length);
  const all = vctTeams(g).filter((x) => x.region === t.region).map((x) => x.starters.map((id) => computeCA(g.players[id])).reduce((a, b) => a + b, 0) / 5).sort((a, b) => b - a);
  const pos = all.findIndex((x) => avg >= x);
  const roster = pos < 0 || pos > 8 ? 2 : pos > 4 ? 1 : 0;
  return [amb, money, roster];
}

/** The user answers the interview; the board decides at once. */
export function interview(g: GameState, teamId: string, answers: number[]) {
  const a = js(g).apps.find((x) => x.teamId === teamId && x.status === "wawancara");
  const t = g.teams[teamId];
  if (!a || !t) return;
  a.answers = answers;
  const w = wanted(g, t);
  const match = answers.reduce((s, x, i) => s + (x === w[i] ? 1 : Math.abs(x - w[i]) === 1 ? 0.4 : 0), 0);
  const repFit = (repCeiling(g) - t.reputation) / 3000;
  const score = 0.15 + match * 0.22 + repFit * 0.4 + (a.note ? 0.15 : 0);
  const r = new Rng(g.idCounter + t.reputation);
  const hint = ["ambisi", "anggaran", "roster"].filter((_k, i) => answers[i] !== w[i]);
  if (r.next() < clamp(score, 0.05, 0.95)) {
    a.status = "ditawari";
    const cross = t.region !== g.region;
    addMsg(g, { from: t.name, kind: "board", important: true, subject: `${t.name} menawarimu posisi manajer`,
      body: `Wawancaramu meyakinkan board.` + (cross ? ` Karena liga ${REGION_NAMES[t.region]} sedang berjalan, kamu mulai bertugas saat musim baru dimulai. Sampai itu kamu tetap memimpin tim sekarang.` : "") +
        `\nReputasi klub ${t.reputation}, saldo $${Math.round(t.balance / 1000)}rb.`,
      action: { type: "jobOffer", fromTeamId: t.id } });
  } else {
    a.status = "ditolak";
    a.note = hint.length ? `Board kurang sreg dengan jawabanmu soal ${hint.join(" dan ")}.` : "Board memilih kandidat yang lebih berpengalaman.";
    addMsg(g, { from: t.name, kind: "board", subject: `${t.name} tidak melanjutkan`, body: a.note });
  }
}

/** Accepting a job in another region mid-season: queue it for the new season. Returns true when queued. */
export function queueMove(g: GameState, teamId: string): boolean {
  const t = g.teams[teamId];
  if (!t || t.region === g.region) return false;
  js(g).pendingMove = teamId;
  return true;
}

/** Called in newSeason before the leagues are built: the user moves region and club. */
export function takePendingMove(g: GameState): string | undefined {
  const s = js(g), id = s.pendingMove;
  s.pendingMove = undefined;
  if (!id || !g.teams[id] || g.teams[id].tier) return undefined;
  g.region = g.teams[id].region as RegionId;
  s.vacancies = s.vacancies.filter((v) => v.teamId !== id);
  return id;
}

/** The user left a club: it now has a vacancy too. */
export function userLeft(g: GameState, teamId: string) {
  js(g).vacancies.push({ teamId, since: g.date, why: "Manajernya pindah klub" });
  js(g).vacancies = js(g).vacancies.filter((v) => v.teamId !== g.userTeamId);
}
