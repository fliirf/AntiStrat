// Social feed. Fans, pundits, rivals and players post about results, signings and quotes. What they
// say follows expectation (power ranking gap), the scoreline and recent form: an upset win sets the
// timeline alight, a run of losses brings out the hashtags against the manager. The mood of the feed
// feeds the club's fan mood (board.ts). A benched player with a short fuse may post something cryptic.
// The club account can post too, once a week.
import { trust } from "./owner";
import { addDays, daysBetween } from "./dates";
import { fansEvent, board } from "./board";
import { gprPoints } from "./gpr";
import { addMsg } from "./inbox";
import { clamp, Rng } from "./rng";
import { saltOf } from "./hosts";
import type { Fixture, GameState, Player, SeriesResult } from "./types";

export type PostKind = "fan" | "pundit" | "player" | "club" | "rival" | "media";
export interface Post {
  id: string; date: string; kind: PostKind; author: string; handle: string; text: string;
  mood: -1 | 0 | 1; likes: number; tags?: string[]; link?: string; about?: string;
}
export interface SocialState { posts: Post[]; seq: number; lastClub?: string; hype?: string; cryptic?: Record<string, string> }

const ss = (g: GameState): SocialState => (g.social ??= { posts: [], seq: 0 });
export const posts = (g: GameState) => ss(g).posts;

const FAN_HANDLES = ["ecoround_enjoyer", "rotasi.telat", "spikeplanted", "kopi_dan_ranked", "smoke_ga_rata", "lurk.dari.rumah", "flashbang_mata", "op_diff_fr", "clutch_or_kick", "nonton_tiap_minggu",
  "vlr_tab_kebuka", "tim_hore_hore", "aim_dulu_baru_ngomong", "anak_bootcamp", "defuse_pas_0_1", "comp_meta_ngeri", "headshot_pagi", "replay_lagi", "jet_lag_fan", "save_round_king"];
const PUNDITS = [
  { author: "Rara Wicaksana", handle: "rara.analis" }, { author: "Daniel Ko", handle: "dko_casts" }, { author: "Marta Silva", handle: "martasilva_gg" },
  { author: "Kenji Mori", handle: "mori_reads" }, { author: "Oskar Lind", handle: "oskar_breakdown" }, { author: "Nadia Haris", handle: "nadia.desk" },
];
const MEDIA = [{ author: "Spike Report", handle: "spikereport" }, { author: "Ronde 13", handle: "ronde13" }, { author: "Map Pool Weekly", handle: "mappoolweekly" }];

type Ctx = { team: string; opp: string; score: string; mvp: string; mgr: string; tag: string };
const fill = (s: string, c: Ctx) => s.replace(/\{(\w+)\}/g, (_m, k: keyof Ctx) => c[k] ?? "");

const T = {
  upsetWin: ["GILA. {team} ngalahin {opp} {score}. Ga ada yang prediksi ini.", "Siapa yang bilang {team} cuma pelengkap? {score} lawan {opp} 🔥", "{mvp} main kayak orang kesurupan hari ini. {team} {score}!", "Tiket semifinal mulai dicari. {team} beneran kebangun."],
  win: ["Kerja bagus {team}. {score}, bersih.", "{mvp} MVP, ga perlu diskusi.", "Menang ya menang. Next.", "Jadi rajin nonton lagi gara-gara {team} main gini."],
  winClose: ["Jantung gue ga kuat. {team} menang {score} tapi kenapa harus deciding map sih", "Menang tipis tetep menang. Tapi midround call-nya masih bikin deg-degan.", "{mvp} nyelamatin kita di map terakhir."],
  loss: ["Kalah {score} dari {opp}. Ya udah, evaluasi.", "Hari yang jelek. Veto-nya aneh menurutku.", "Masih percaya sama tim ini. Bangkit minggu depan.", "Kenapa {mvp} terus yang harus carry?"],
  shockLoss: ["Kalah dari {opp}?? Serius?", "Ini memalukan. {score} dari tim yang harusnya kita libas.", "{mgr} harus jelasin ini. Ga bisa terus begini.", "Mending gue tidur daripada nonton tadi."],
  streak: ["Kalah lagi. {tag}", "Udah {n} kali berturut-turut. {tag}", "Sabar ada batasnya. {tag}"],
  punditWin: ["{team} kelihatan jauh lebih rapi di eksekusi. {mvp} pantas jadi sorotan.", "Kemenangan {team} atas {opp} bukan kebetulan: kontrol mid mereka jauh lebih baik.", "Catat: {team} mulai menemukan identitas di bawah {mgr}."],
  punditLoss: ["{opp} membaca default {team} dari awal. Perlu variasi lebih banyak.", "Masalah {team} bukan aim, tapi koordinasi retake.", "Hasil {score} ini menimbulkan pertanyaan soal pilihan veto {team}."],
  rival: ["GG {team}, tapi lain kali bawa rencana yang lebih bagus 😂", "{opp} on top. Kalian cuma numpang lewat.", "Fans {team} sepi banget hari ini ya"],
  hype: ["Besok {team} vs {opp}. Prediksi gue {score}.", "Siapa yang siap begadang buat {team}?", "Laga besok penentuan. Ayo {team}!", "Feeling gue besok {mvp} bakal gila."],
};

function push(g: GameState, p: Omit<Post, "id" | "date">) {
  const s = ss(g);
  s.posts.unshift({ id: `ps${++s.seq}`, date: g.date, ...p });
  if (s.posts.length > 160) s.posts.length = 160;
}

const fan = (r: Rng) => { const h = r.pick(FAN_HANDLES); return { author: h, handle: h }; };
const fanLikes = (g: GameState, r: Rng, mul = 1) => Math.round(Math.max(20, g.teams[g.userTeamId].fans / 400) * r.range(0.3, 2.5) * mul);

/** User's results, newest first (true = won). */
function recent(g: GameState, n = 6) {
  const u = g.userTeamId;
  return g.fixtures.filter((f) => f.result && (f.home === u || f.away === u)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, n).map((f) => f.result!.winner === u);
}

function topPlayer(g: GameState, res: SeriesResult, side: 0 | 1): Player | undefined {
  const score: Record<string, number> = {};
  for (const m of res.maps) for (const [id, b] of Object.entries(m.box)) score[id] = (score[id] ?? 0) + (b.acs ?? b.k * 15) + (b.k - b.d) * 4;
  const best = res.lineups[side].slice().sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0))[0];
  return best ? g.players[best] : undefined;
}

export const mgrTag = (g: GameState) => `#${g.manager.name.split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, "")}Out`;

/** After a user series: fans, a pundit, maybe a rival fan and the best player react. */
export function socialAfterMatch(g: GameState, f: Fixture, res: SeriesResult) {
  const u = g.userTeamId, side: 0 | 1 = f.home === u ? 0 : 1;
  const me = g.teams[u], opp = g.teams[side === 0 ? f.away : f.home];
  if (!me || !opp) return;
  const r = new Rng(saltOf(f.id + g.saveId));
  const won = res.winner === side;
  const mine = res.score[side], theirs = res.score[1 - side];
  const gap = gprPoints(g, u) - gprPoints(g, opp.id);    // > 0: we were favourites
  const upset = won && gap < -120, shock = !won && gap > 120;
  const close = won && theirs > 0 && mine - theirs === 1;
  const star = topPlayer(g, res, side);
  const c: Ctx = { team: me.short, opp: opp.short, score: `${mine}-${theirs}`, mvp: star?.handle ?? me.short, mgr: g.manager.name, tag: mgrTag(g) };
  const pool = won ? (upset ? T.upsetWin : close ? T.winClose : T.win) : shock ? T.shockLoss : T.loss;
  const n = 2 + (upset || shock ? 2 : 0) + (f.group ? 0 : 1);
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    let text = r.pick(pool);
    if (used.has(text)) continue;
    used.add(text);
    push(g, { kind: "fan", ...fan(r), text: fill(text, c), mood: won ? 1 : -1, likes: fanLikes(g, r, upset || shock ? 2 : 1), tags: [`#${me.short}`], about: u, link: `/match/${f.id}` });
  }
  const pundit = r.pick(PUNDITS);
  push(g, { kind: "pundit", ...pundit, text: fill(r.pick(won ? T.punditWin : T.punditLoss), c), mood: 0, likes: fanLikes(g, r, 0.8), about: u, link: `/match/${f.id}` });
  if (won && star) push(g, { kind: "player", author: star.handle, handle: star.handle.toLowerCase(), text: r.pick(["GG. Lanjut.", "Terima kasih yang udah dukung 🙏", "Satu langkah lagi.", "Tim ini belum selesai."]), mood: 1, likes: fanLikes(g, r, 1.5), about: u, link: `/player/${star.id}` });
  if (!won && r.chance(0.6)) {
    const cc = { ...c, team: me.short, opp: opp.short };
    push(g, { kind: "rival", author: `fans ${opp.short}`, handle: `${opp.short.toLowerCase()}_army`, text: fill(r.pick(T.rival), cc), mood: -1, likes: fanLikes(g, r, 0.7), about: u });
  }
  // the losing streak hashtag
  const rec = recent(g);
  let streak = 0; for (const w of rec) { if (w) break; streak++; }
  if (streak >= 3) {
    push(g, { kind: "fan", ...fan(r), text: fill(r.pick(T.streak), c).replace("{n}", String(streak)), mood: -1, likes: fanLikes(g, r, 3), tags: [c.tag], about: u });
    if (streak === 3) trust(g, -2, `Tagar ${c.tag} ramai`);
    if (streak === 3) addMsg(g, { from: "Media sosial", kind: "news", subject: `${c.tag} mulai ramai`, body: `Tiga kekalahan beruntun memancing tagar ${c.tag}. Owner ikut membaca timeline.`, link: "/social" });
  }
  if (ss(g).hype === f.id) { ss(g).hype = undefined; board(g).fanMood = clamp(board(g).fanMood + (won ? 2 : -4), 0, 100); }
  if (upset) fansEvent(g, 4, `Kemenangan mengejutkan atas ${opp.name} ramai di media sosial.`);
  if (shock) fansEvent(g, -4, `Kekalahan dari ${opp.name} jadi bahan ejekan di media sosial.`);
}

/** A finished event's final, as the wider scene sees it. */
export function socialFinal(g: GameState, f: Fixture, compName: string) {
  const w = g.teams[f.result!.winner];
  if (!w) return;
  const r = new Rng(saltOf(f.id + "final"));
  push(g, { kind: "media", ...r.pick(MEDIA), text: `${w.name} juara ${compName}!`, mood: 0, likes: r.int(2000, 20000), tags: [`#${w.short}`], about: w.id });
  push(g, { kind: "pundit", ...r.pick(PUNDITS), text: r.pick([`${w.short} pantas juara. Paling konsisten sepanjang event.`, `Final yang luar biasa. ${w.short} menutup ${compName} dengan gaya.`, `Era ${w.short}? Terlalu dini, tapi mereka layak dibicarakan.`]), mood: 0, likes: r.int(800, 6000), about: w.id });
}

/** The user signs (or sells) a player: fans weigh in. */
export function socialTransfer(g: GameState, p: Player, joined: boolean, fee: number) {
  const r = new Rng(saltOf(p.id + g.date + (joined ? "in" : "out")));
  const t = g.teams[g.userTeamId];
  const big = p.reputation >= 60;
  if (joined) {
    push(g, { kind: "club", author: t.name, handle: t.short.toLowerCase(), text: `Selamat datang, ${p.handle}! ${fee > 0 ? "" : "Free agent, full semangat. "}#${t.short}`, mood: 1, likes: fanLikes(g, r, big ? 3 : 1), link: `/player/${p.id}`, about: t.id });
    push(g, { kind: "fan", ...fan(r), text: big ? r.pick([`${p.handle}?? Manajemen serius kali ini.`, `Rekrutan musim ini. ${p.handle} di ${t.short}, ga nyangka.`]) : r.pick([`${p.handle} siapa? Semoga bagus deh.`, `Oke, kasih waktu buat ${p.handle}.`]), mood: big ? 1 : 0, likes: fanLikes(g, r), about: t.id });
    if (big) fansEvent(g, 5, `Rekrutan ${p.handle} disambut meriah.`);
  } else {
    push(g, { kind: "fan", ...fan(r), text: big ? r.pick([`Jual ${p.handle}?! Ini klub atau toko?`, `Terima kasih ${p.handle}. Masih ga terima.`]) : `Selamat jalan ${p.handle}, sukses di tempat baru.`, mood: big ? -1 : 0, likes: fanLikes(g, r, big ? 2 : 0.6), about: t.id });
    if (big) fansEvent(g, -5, `Kepergian ${p.handle} membuat fans kecewa.`);
  }
}

/** A press headline does the rounds. */
export function socialQuote(g: GameState, headline: string) {
  const r = new Rng(saltOf(headline + g.date));
  push(g, { kind: "media", ...r.pick(MEDIA), text: headline, mood: 0, likes: r.int(300, 4000), about: g.userTeamId, link: "/press" });
  push(g, { kind: "fan", ...fan(r), text: r.pick(["Berani juga ngomong gitu 👀", "Clip ini bakal diputer ulang kalau kalah", "Ini manajer yang kita butuh", "Kebanyakan ngomong, buktiin aja"]), mood: 0, likes: fanLikes(g, r), about: g.userTeamId });
}

/** Daily: match-eve hype and the odd cryptic post from an unhappy player. */
export function socialDaily(g: GameState, rng: Rng) {
  const u = g.userTeamId, me = g.teams[u];
  const next = g.fixtures.find((f) => !f.result && (f.home === u || f.away === u) && f.date === addDays(g.date, 1));
  if (next && rng.chance(0.7)) {
    const opp = g.teams[next.home === u ? next.away : next.home];
    const star = me.starters.map((id) => g.players[id]).filter(Boolean).sort((a, b) => b.reputation - a.reputation)[0];
    const w = Math.ceil(next.bestOf / 2);
    const c: Ctx = { team: me.short, opp: opp?.short ?? "?", score: `${w}-${rng.int(0, w - 1)}`, mvp: star?.handle ?? me.short, mgr: g.manager.name, tag: "" };
    push(g, { kind: "fan", ...fan(rng), text: fill(rng.pick(T.hype), c), mood: 1, likes: fanLikes(g, rng, 0.6), about: u });
  }
  const s = ss(g);
  if (rng.chance(0.02)) {
    const p = me.playerIds.map((id) => g.players[id]).find((x) => x && !me.starters.includes(x.id) && x.morale < 45 && x.hidden.temperamen < 11 && (!s.cryptic?.[x.id] || daysBetween(s.cryptic[x.id], g.date) > 45));
    if (p) {
      (s.cryptic ??= {})[p.id] = g.date;
      push(g, { kind: "player", author: p.handle, handle: p.handle.toLowerCase(), text: rng.pick(["Kadang kerja keras aja ga cukup.", "...", "Siap kapan pun dibutuhkan. Kalau dibutuhkan.", "Lagi mikirin banyak hal."]), mood: -1, likes: fanLikes(g, rng, 2), about: u, link: `/player/${p.id}` });
      for (const id of me.playerIds) { const q = g.players[id]; if (q && q.id !== p.id) q.morale = clamp(q.morale - 1, 0, 100); }
      addMsg(g, { from: "Media sosial", kind: "news", subject: `${p.handle} unggah postingan misterius`, body: `${p.handle} mengunggah sesuatu yang dibaca fans sebagai sindiran soal menit bermain. Ruang ganti ikut membicarakannya. Bicara dengannya atau beri janji bisa meredakan.`, link: `/player/${p.id}` });
    }
  }
}

export type ClubPost = "terimakasih" | "hype" | "behind";
export const CLUB_POSTS: Record<ClubPost, { label: string; help: string }> = {
  terimakasih: { label: "Terima kasih untuk fans", help: "Meredakan amarah setelah hasil buruk. Efeknya kecil saat fans sudah senang." },
  hype: { label: "Panaskan laga berikutnya", help: "Fans makin semangat, tapi kalau kalah kecewanya lebih besar." },
  behind: { label: "Video di balik layar", help: "Fans dan sponsor suka konten. Pemain sedikit terganggu." },
};
export function canClubPost(g: GameState) {
  const l = ss(g).lastClub;
  return !l || daysBetween(l, g.date) >= 7;
}
export function clubPost(g: GameState, kind: ClubPost) {
  if (!canClubPost(g)) return;
  const s = ss(g), t = g.teams[g.userTeamId], b = board(g);
  s.lastClub = g.date;
  const r = new Rng(saltOf(g.date + kind));
  if (kind === "terimakasih") {
    b.fanMood = clamp(b.fanMood + (b.fanMood < 45 ? 4 : 1), 0, 100);
    push(g, { kind: "club", author: t.name, handle: t.short.toLowerCase(), text: "Terima kasih sudah tetap di belakang kami. Kami kerja lebih keras.", mood: 1, likes: fanLikes(g, r), about: t.id });
  } else if (kind === "hype") {
    b.fanMood = clamp(b.fanMood + 2, 0, 100);
    push(g, { kind: "club", author: t.name, handle: t.short.toLowerCase(), text: `Siap untuk laga berikutnya? Kami siap. #${t.short}`, mood: 1, likes: fanLikes(g, r, 1.3), about: t.id });
    s.hype = g.fixtures.filter((x) => !x.result && (x.home === t.id || x.away === t.id)).sort((a, b) => (a.date < b.date ? -1 : 1))[0]?.id;
  } else {
    b.fanMood = clamp(b.fanMood + 2, 0, 100);
    t.fans += Math.round(t.fans * 0.004);
    for (const id of t.starters) { const p = g.players[id]; if (p) p.fatigue = clamp(p.fatigue + 2, 0, 100); }
    push(g, { kind: "club", author: t.name, handle: t.short.toLowerCase(), text: "Seminggu di gaming house: scrim, review, dan siapa yang lupa cuci piring. 🎥", mood: 1, likes: fanLikes(g, r, 1.5), about: t.id });
  }
}

/** Share of positive posts about the user team in the last 30 days (0-100). */
export function sentiment(g: GameState) {
  const from = addDays(g.date, -30);
  const ps = posts(g).filter((p) => p.date >= from && p.about === g.userTeamId && p.kind !== "club");
  if (!ps.length) return 50;
  const sc = ps.reduce((s, p) => s + p.mood * Math.log10(10 + p.likes), 0) / ps.reduce((s, p) => s + Math.log10(10 + p.likes), 0);
  return Math.round(50 + 50 * sc);
}

export function trending(g: GameState) {
  const from = addDays(g.date, -14), n: Record<string, number> = {};
  for (const p of posts(g)) if (p.date >= from) for (const t of p.tags ?? []) n[t] = (n[t] ?? 0) + p.likes;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5);
}

/** The manager walks out for another club. */
export function socialTransferManager(g: GameState, from: { id: string; name: string; short: string }, to: { name: string; short: string }) {
  const r = new Rng(saltOf(from.id + g.date + "mgr"));
  push(g, { kind: "media", ...r.pick(MEDIA), text: `RESMI: ${g.manager.name} meninggalkan ${from.name} untuk melatih ${to.name}.`, mood: 0, likes: r.int(1500, 9000), tags: [`#${to.short}`], about: from.id });
  push(g, { kind: "fan", ...fan(r), text: r.pick([`Ditinggal pas lagi butuh-butuhnya. Makasih buat semuanya, ${g.manager.name}.`, `${to.short} dapet manajer bagus. Kita? Mulai dari nol lagi.`, "Loyalitas itu cuma mitos di esports."]), mood: -1, likes: fanLikes(g, r, 2), about: from.id });
}
