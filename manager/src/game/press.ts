// Press conferences, FM-style. Before a match and after it the manager faces a short conference:
// three questions from named journalists, picked from what is actually going on (opponent and
// their star, the team's form, a player in a slump or on fire, a rumour, job pressure, a bold claim
// made last time). Every answer carries a tone; the tone and the words move the squad's morale, a
// player's morale, the fans, the owner and the manager's reputation, and remarks about the opponent
// can rattle or fire up their players. Big lines become headlines. Bold claims are remembered and
// thrown back after a loss. Skipping sends the assistant instead, which the media and owner notice.
// The mix of tones a manager uses becomes their media style.
import { socialQuote } from "./social";
import { addDays } from "./dates";
import { gprPoints } from "./gpr";
import { addMsg, newId } from "./inbox";
import { clamp, type Rng } from "./rng";
import type { Fixture, GameState, Player, Team } from "./types";

export type PressTone = "tenang" | "tegas" | "agresif" | "santai" | "emosional" | "tertutup";
export const PRESS_TONES: Record<PressTone, { label: string; style: string }> = {
  tenang: { label: "Tenang", style: "Diplomatis" },
  tegas: { label: "Tegas", style: "Percaya diri" },
  agresif: { label: "Agresif", style: "Meledak-ledak" },
  santai: { label: "Santai", style: "Santai dan jenaka" },
  emosional: { label: "Emosional", style: "Penuh gairah" },
  tertutup: { label: "Tertutup", style: "Irit bicara" },
};

interface Fx {
  team?: number;             // squad morale
  player?: number;           // the player the question is about
  pro?: number;              // extra for professional players, minus for fragile ones (demanding answers)
  fans?: number; trust?: number; rep?: number;
  mind?: number;             // mind games on the opponent (their temperament decides rattled or fired up)
  claim?: boolean;           // a bold claim judged by the result
  headline?: string;
}
export interface PressAnswer { text: string; tone: PressTone; fx: Fx }
export interface PressQ {
  journalist: string; outlet: string; topic: string; text: string;
  playerId?: string; oppId?: string; answers: PressAnswer[];
  picked?: number; reaction?: string;
}
export interface PressConf {
  id: string; kind: "pre" | "post"; fixtureId?: string; date: string; deadline: string; title: string;
  questions: PressQ[]; status: "open" | "done" | "skipped"; headline?: string;
}
export interface PressState {
  open?: PressConf;
  log: PressConf[];
  tones: Partial<Record<PressTone, number>>;
  claim?: { fixtureId: string; oppId: string; text: string };
  broken?: { oppId: string; text: string };   // a claim that the result made look bad
}

const OUTLETS = ["Spike Line", "Round Report", "Plant Point", "Eco Round", "Clutch Weekly", "Ult Orb", "Site Retake", "Defuse Daily"];
const FIRST = ["Rina", "Dimas", "Sarah", "Kevin", "Laura", "Bima", "Mei", "Tomás", "Hana", "Jonas", "Aiko", "Farid", "Nadia", "Leo"];
const LAST = ["Putri", "Santoso", "Kim", "Moreau", "Silva", "Novak", "Tanaka", "Hakim", "Larsen", "Wijaya", "Chen", "Costa"];

export const ps = (g: GameState): PressState => (g.press ??= { log: [], tones: {} });
const squad = (g: GameState) => g.teams[g.userTeamId].playerIds.map((id) => g.players[id]).filter(Boolean);
const recentForm = (p: Player) => { const f = (p.form ?? []).slice(-5); return f.length >= 3 ? f.reduce((s, x) => s + x, 0) / f.length : 1; };

function journalist(rng: Rng) { return { journalist: `${rng.pick(FIRST)} ${rng.pick(LAST)}`, outlet: rng.pick(OUTLETS) }; }

interface Ctx { g: GameState; f: Fixture; me: Team; opp: Team; fav: boolean; dog: boolean; big: boolean; won?: boolean; upset?: boolean }

function ctxOf(g: GameState, f: Fixture): Ctx {
  const me = g.teams[g.userTeamId], opp = g.teams[f.home === me.id ? f.away : f.home];
  const diff = gprPoints(g, me.id) - gprPoints(g, opp.id);
  const big = !f.group || /^(masters|champions)/.test(f.compId);
  const won = f.result ? f.result.winner === me.id : undefined;
  return { g, f, me, opp, fav: diff > 25, dog: diff < -25, big, won, upset: won !== undefined && ((won && diff < -25) || (!won && diff > 25)) };
}

const stage = (c: Ctx) => (/^champions/.test(c.f.compId) ? "Champions" : /^masters/.test(c.f.compId) ? "Masters" : c.f.round.replace(/ \d$/, ""));

// ---------------------------------------------------------------- question bank

type Gen = (c: Ctx) => Omit<PressQ, "journalist" | "outlet"> | null;

const PRE: Gen[] = [
  (c) => ({ topic: "target", oppId: c.opp.id,
    text: c.fav ? `${c.me.name} diunggulkan melawan ${c.opp.name}. Apa target kalian?` : c.dog ? `Banyak yang menganggap ${c.me.name} underdog melawan ${c.opp.name}. Setuju?` : `Laga ${stage(c)} melawan ${c.opp.name} diprediksi ketat. Apa ekspektasimu?`,
    answers: [
      { tone: "tenang", text: `Kami hormati ${c.opp.short} dan fokus ke permainan kami sendiri.`, fx: { team: 1 } },
      { tone: "tegas", text: "Kami datang untuk menang. Tidak ada target lain.", fx: { team: 3, fans: 1500, claim: true, headline: `${c.me.short} pasang target menang lawan ${c.opp.short}` } },
      { tone: "agresif", text: `${c.opp.short} belum pernah menghadapi tim seperti kami.`, fx: { team: 2, fans: 2500, mind: 1, claim: true, headline: `Manajer ${c.me.short} sindir ${c.opp.short} jelang ${stage(c)}` } },
      { tone: "tertutup", text: "Kita lihat saja di server.", fx: {} },
    ] }),
  (c) => {
    const star = c.opp.starters.map((id) => c.g.players[id]).filter(Boolean).sort((a, b) => recentForm(b) - recentForm(a))[0];
    if (!star) return null;
    return { topic: "oppStar", oppId: c.opp.id, playerId: star.id,
      text: `${star.handle} sedang bagus untuk ${c.opp.short}. Bagaimana cara menghentikannya?`,
      answers: [
        { tone: "tenang", text: "Pemain hebat, tapi VALORANT lima lawan lima.", fx: { team: 1 } },
        { tone: "agresif", text: `${star.handle} belum pernah dihadapi duelist kami. Dia akan merasakannya.`, fx: { team: 2, fans: 1500, mind: 2, headline: `"${star.handle} akan merasakannya": manajer ${c.me.short} panaskan laga` } },
        { tone: "santai", text: "Kami sudah siapkan kejutan kecil untuknya.", fx: { team: 1, fans: 800 } },
        { tone: "tertutup", text: "Saya tidak bicara soal pemain lawan.", fx: {} },
      ] };
  },
  (c) => (c.big ? { topic: "pressure",
    text: c.f.compId.startsWith("champions") || c.f.compId.startsWith("masters") ? `Ini panggung internasional. Pemainmu siap menghadapi tekanan ${stage(c)}?` : `Satu kekalahan dan kalian tersingkir. Bagaimana menghadapi tekanan ${c.f.round}?`,
    answers: [
      { tone: "tenang", text: "Tekanan itu privilese. Kami sudah latihan untuk momen seperti ini.", fx: { team: 2, pro: 1 } },
      { tone: "emosional", text: "Ini mimpi kami sejak awal. Kami akan main dengan hati.", fx: { team: 3, fans: 2000, pro: -1 } },
      { tone: "santai", text: "Tekanan? Kami cuma main game yang kami cintai.", fx: { team: 1, pro: -1, fans: 500 } },
      { tone: "tegas", text: "Tim besar menang di laga besar. Kami tim besar.", fx: { team: 2, fans: 1000, claim: true } },
    ] } : null),
  (c) => {
    const p = c.me.starters.map((id) => c.g.players[id]).filter(Boolean).sort((a, b) => recentForm(a) - recentForm(b))[0];
    if (!p || recentForm(p) > 0.92) return null;
    return { topic: "slump", playerId: p.id, text: `${p.handle} sedang menurun. Apakah dia tetap starter?`,
      answers: [
        { tone: "tenang", text: `${p.handle} punya kepercayaan penuh dari saya.`, fx: { player: 7, trust: -1 } },
        { tone: "tegas", text: "Semua pemain harus membuktikan diri, termasuk dia.", fx: { player: -3, pro: 2, trust: 1 } },
        { tone: "agresif", text: "Standarnya lebih tinggi dari itu, dan dia tahu.", fx: { player: -8, pro: 1, trust: 1, headline: `Manajer ${c.me.short} kritik keras ${p.handle}` } },
        { tone: "tertutup", text: "Susunan pemain akan kalian lihat besok.", fx: {} },
      ] };
  },
  (c) => {
    const p = c.me.starters.map((id) => c.g.players[id]).filter(Boolean).sort((a, b) => recentForm(b) - recentForm(a))[0];
    if (!p || recentForm(p) < 1.1) return null;
    return { topic: "star", playerId: p.id, text: `${p.handle} sedang luar biasa. Apa rahasianya?`,
      answers: [
        { tone: "emosional", text: `${p.handle} salah satu pemain terbaik di dunia saat ini.`, fx: { player: 7, team: -1, headline: `"Salah satu yang terbaik di dunia": pujian untuk ${p.handle}` } },
        { tone: "tenang", text: "Kerja keras dan tim yang membuat ruang untuknya.", fx: { team: 2, player: 2 } },
        { tone: "santai", text: "Mungkin dia akhirnya tidur cukup.", fx: { team: 1, player: 1, fans: 500 } },
      ] };
  },
  (c) => {
    const last = c.g.fixtures.filter((x) => x.result && x.id !== c.f.id && ((x.home === c.me.id && x.away === c.opp.id) || (x.away === c.me.id && x.home === c.opp.id))).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last || last.result!.winner === c.me.id) return null;
    return { topic: "revenge", oppId: c.opp.id, text: `Terakhir kali kalian kalah dari ${c.opp.name}. Ada yang ingin dibalas?`,
      answers: [
        { tone: "tenang", text: "Itu masa lalu. Kami sudah belajar dari laga itu.", fx: { team: 1, pro: 1 } },
        { tone: "emosional", text: "Kekalahan itu masih terasa. Pemain lapar.", fx: { team: 3, fans: 1000 } },
        { tone: "agresif", text: "Mereka beruntung waktu itu. Tidak akan terulang.", fx: { team: 2, mind: 1, claim: true, fans: 1500, headline: `${c.me.short}: "${c.opp.short} cuma beruntung"` } },
      ] };
  },
  (c) => (c.g.owner.trust < 35 ? { topic: "job", text: "Ada kabar owner mulai kehilangan kesabaran. Apakah posisimu aman?",
    answers: [
      { tone: "tenang", text: "Saya fokus ke pekerjaan. Hasil akan bicara.", fx: { trust: 1 } },
      { tone: "tegas", text: "Saya yakin dengan proyek ini dan owner tahu itu.", fx: { trust: 2, rep: -1 } },
      { tone: "agresif", text: "Pertanyaan seperti itu tidak membantu siapa pun.", fx: { rep: -1, fans: -1000, headline: `Manajer ${c.me.short} emosi ditanya soal masa depannya` } },
      { tone: "tertutup", text: "Tidak ada komentar.", fx: { trust: -1 } },
    ] } : null),
  (c) => {
    const p = c.me.playerIds.map((id) => c.g.players[id]).filter((x) => x && x.contract && x.contract.end <= addDays(c.g.date, 200)).sort((a, b) => b.reputation - a.reputation)[0];
    if (!p) return null;
    return { topic: "rumour", playerId: p.id, text: `Kontrak ${p.handle} segera habis dan beberapa klub dikabarkan tertarik. Apakah dia akan bertahan?`,
      answers: [
        { tone: "tegas", text: `${p.handle} tidak dijual. Dia bagian dari masa depan kami.`, fx: { player: 6, fans: 1000 } },
        { tone: "tenang", text: "Kami sedang bicara dengannya. Semua positif.", fx: { player: 2 } },
        { tone: "santai", text: "Semua pemain punya harga, tapi harganya sangat tinggi.", fx: { player: -5, headline: `${c.me.short} buka pintu untuk ${p.handle}?` } },
        { tone: "tertutup", text: "Saya tidak membahas kontrak di depan media.", fx: {} },
      ] };
  },
];

const POST: Gen[] = [
  (c) => (c.won ? { topic: "win", text: c.upset ? `Kemenangan mengejutkan atas ${c.opp.name}! Apa kuncinya?` : `Menang atas ${c.opp.name}. Apa kunci kemenangan hari ini?`,
    answers: [
      { tone: "tenang", text: "Kami menjalankan rencana dengan disiplin. Kredit untuk pemain.", fx: { team: 3 } },
      { tone: "emosional", text: "Saya bangga sekali dengan anak-anak ini!", fx: { team: 4, fans: 2000, pro: -1 } },
      { tone: "agresif", text: "Sekarang semua orang tahu siapa kami.", fx: { team: 2, fans: 2500, rep: 1, headline: `${c.me.short}: "Sekarang semua orang tahu siapa kami"` } },
      { tone: "santai", text: "Belum sempurna, tapi kami ambil kemenangannya.", fx: { team: 1, pro: 1 } },
    ] } : { topic: "loss", text: c.upset ? `Kalah dari ${c.opp.name} di atas kertas mengejutkan. Apa yang terjadi?` : `Kalah dari ${c.opp.name}. Apa yang salah?`,
    answers: [
      { tone: "tenang", text: "Tanggung jawab ada di saya. Kami akan perbaiki.", fx: { team: 4, trust: -1 } },
      { tone: "tegas", text: "Standar kami lebih tinggi dari ini. Pemain tahu itu.", fx: { team: -1, pro: 3, trust: 1 } },
      { tone: "agresif", text: "Penampilan memalukan. Tidak bisa diterima.", fx: { team: -5, pro: 2, trust: 1, fans: 500, headline: `Manajer ${c.me.short} murka setelah kalah dari ${c.opp.short}` } },
      { tone: "santai", text: `${c.opp.short} main bagus. Kadang memang begitu.`, fx: { team: 1, fans: -1000, trust: -1 } },
    ] }),
  (c) => {
    const res = c.g.reports[c.f.id];
    if (!res) return null;
    const us = res.lineups[0].some((id) => c.me.playerIds.includes(id)) ? 0 : 1;
    const line = (id: string) => res.maps.reduce((s, m) => s + (m.box[id]?.acs ?? 0), 0) / Math.max(1, res.maps.reduce((s, m) => s + m.rounds.length, 0));
    const sorted = [...res.lineups[us]].sort((a, b) => line(b) - line(a));
    const best = c.g.players[sorted[0]], worst = c.g.players[sorted[sorted.length - 1]];
    if (c.won && best) return { topic: "star", playerId: best.id, text: `${best.handle} tampil dominan hari ini. Komentarmu?`,
      answers: [
        { tone: "emosional", text: `Itu penampilan kelas dunia dari ${best.handle}.`, fx: { player: 7, team: -1, headline: `${best.handle} disebut kelas dunia oleh manajernya` } },
        { tone: "tenang", text: "Dia bagus, tapi ini kemenangan tim.", fx: { team: 2, player: 2 } },
        { tone: "tegas", text: "Itu standar yang saya harapkan darinya setiap laga.", fx: { player: 1, pro: 1 } },
      ] };
    if (!c.won && worst) return { topic: "blame", playerId: worst.id, text: `${worst.handle} terlihat kesulitan hari ini. Apakah dia mengecewakan?`,
      answers: [
        { tone: "tenang", text: "Kami menang dan kalah sebagai tim. Saya tidak akan menunjuk satu orang.", fx: { player: 6, team: 1 } },
        { tone: "tegas", text: `${worst.handle} tahu dia bisa lebih baik.`, fx: { player: -3, pro: 1 } },
        { tone: "agresif", text: "Ya. Itu bukan level yang bisa diterima.", fx: { player: -10, team: -2, trust: 1, headline: `Manajer ${c.me.short} salahkan ${worst.handle}` } },
        { tone: "tertutup", text: "Itu akan dibahas di ruang tim, bukan di sini.", fx: { player: 1 } },
      ] };
    return null;
  },
  (c) => {
    const nx = c.g.fixtures.filter((x) => !x.result && x.id !== c.f.id && (x.home === c.me.id || x.away === c.me.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!nx) return null;
    const o = c.g.teams[nx.home === c.me.id ? nx.away : nx.home];
    return { topic: "next", oppId: o.id, text: `Berikutnya ${o.name}. Bagaimana persiapannya?`,
      answers: [
        { tone: "tenang", text: "Satu laga dalam satu waktu. Kami mulai analisis besok.", fx: { team: 1 } },
        { tone: "tegas", text: `Kami akan siap. ${o.short} harus khawatir soal kami.`, fx: { team: 2, fans: 1000 } },
        { tone: "santai", text: "Pertama, istirahat dulu. Setelah itu baru mikir.", fx: { team: 2, pro: -1 } },
      ] };
  },
  (c) => {
    const st = ps(c.g).broken;
    if (!st || st.oppId !== c.opp.id) return null;
    return { topic: "claim", oppId: c.opp.id, text: `Sebelum laga kamu bilang "${st.text}". Masih berdiri dengan kata-kata itu?`,
      answers: [
        { tone: "tenang", text: "Saya terlalu jauh. Kredit untuk lawan.", fx: { rep: 1, trust: 1 } },
        { tone: "tegas", text: "Saya percaya pada tim ini. Itu tidak berubah.", fx: { team: 2, rep: -1 } },
        { tone: "agresif", text: "Kalian hanya menunggu saya salah.", fx: { rep: -2, fans: -1500, headline: `Manajer ${c.me.short} serang balik media` } },
      ] };
  },
];

// ---------------------------------------------------------------- conference life cycle

function build(g: GameState, rng: Rng, kind: "pre" | "post", f: Fixture): PressConf | null {
  const c = ctxOf(g, f);
  const gens = rng.shuffle(kind === "pre" ? PRE.slice(1) : POST.slice(1));
  const first = (kind === "pre" ? PRE[0] : POST[0])(c);
  const qs = [first, ...gens.map((x) => x(c))].filter((q): q is NonNullable<typeof q> => !!q);
  // a broken claim is always asked
  const claimQ = kind === "post" ? POST[3](c) : null;
  const picked = (claimQ ? [qs[0], claimQ, ...qs.slice(1).filter((q) => q.topic !== "claim")] : qs).slice(0, 3);
  if (!picked.length) return null;
  const when = kind === "pre" ? `jelang ${stage(c)} vs ${c.opp.name}` : `setelah ${c.won ? "menang" : "kalah"} dari ${c.opp.name}`;
  return { id: newId(g, "pc"), kind, fixtureId: f.id, date: g.date, deadline: kind === "pre" ? f.date : addDays(g.date, 2),
    title: `Konferensi pers ${when}`, questions: picked.map((q) => ({ ...journalist(rng), ...q })), status: "open" };
}

function open(g: GameState, conf: PressConf) {
  const s = ps(g);
  if (s.open) skip(g, "replaced");
  s.open = conf;
  addMsg(g, { from: "Media", kind: "news", important: true, subject: conf.title, body: `${conf.questions.length} wartawan menunggu. Jawab sendiri atau kirim asisten (media dan owner akan memperhatikannya).`, link: "/press" });
}

function close(g: GameState, conf: PressConf) {
  const s = ps(g);
  s.log = [conf, ...s.log].slice(0, 20);
  if (s.open?.id === conf.id) s.open = undefined;
}

/** The assistant goes instead. */
export function skip(g: GameState, why: "deadline" | "replaced" | "user" = "deadline") {
  const s = ps(g);
  const conf = s.open;
  if (!conf) return;
  const answered = conf.questions.filter((q) => q.picked !== undefined).length;
  conf.status = answered ? "done" : "skipped";
  const left = conf.questions.length - answered;
  if (left) {
    g.manager.reputation = clamp(g.manager.reputation - (answered ? 0 : 1), 0, 100);
    { const u = g.teams[g.userTeamId]; u.fans = Math.max(1000, u.fans - 600 * left); }
    g.owner.trust = clamp(g.owner.trust - (answered ? 0 : 1), 0, 100);
    if (!answered) conf.headline = `Manajer ${g.teams[g.userTeamId].short} absen dari konferensi pers`;
  }
  if (why !== "replaced" && !answered) addMsg(g, { from: "Media", kind: "news", subject: conf.headline!, body: "Asisten menggantikanmu menjawab pertanyaan wartawan. Beberapa media menilai kamu menghindar." });
  close(g, conf);
}

function applyFx(g: GameState, q: PressQ, a: PressAnswer): string {
  const fx = a.fx, me = g.teams[g.userTeamId];
  const out: string[] = [];
  const team = squad(g);
  if (fx.team || fx.pro) {
    for (const p of team) {
      let d = fx.team ?? 0;
      if (fx.pro) d += p.hidden.profesionalisme >= 14 ? Math.abs(fx.pro) * (fx.pro > 0 ? 1 : 0.5) : p.hidden.temperamen < 9 ? -Math.abs(fx.pro) * 2 : 0;
      p.morale = clamp(p.morale + d, 0, 100);
    }
    const avg = (fx.team ?? 0);
    out.push(avg > 1 ? "Ruang ganti menyukai jawabanmu." : avg < 0 ? "Beberapa pemain tidak senang dengan nadamu." : fx.pro && fx.pro > 0 ? "Pemain profesional terpacu, yang mudah goyah merasa tertekan." : "Pemain mencatat jawabanmu.");
  }
  const p = q.playerId ? g.players[q.playerId] : undefined;
  if (p && fx.player && p.teamId === me.id) {
    p.morale = clamp(p.morale + fx.player, 0, 100);
    out.push(fx.player > 0 ? `${p.handle} senang dengan dukunganmu.` : `${p.handle} tersinggung.`);
  }
  if (fx.mind && q.oppId) {
    const opp = g.teams[q.oppId];
    const target = p && p.teamId === q.oppId ? [p] : opp.starters.map((id) => g.players[id]).filter(Boolean);
    const avgTemp = target.reduce((s, x) => s + x.hidden.temperamen, 0) / Math.max(1, target.length);
    const rattled = avgTemp < 11;
    for (const x of target) x.morale = clamp(x.morale + (rattled ? -3 : 3) * fx.mind, 0, 100);
    out.push(rattled ? `Kubu ${opp.short} terlihat terganggu.` : `Kubu ${opp.short} justru makin termotivasi.`);
  }
  if (fx.fans) { me.fans = Math.max(0, me.fans + fx.fans); out.push(fx.fans > 0 ? "Fans antusias." : "Sebagian fans kecewa."); }
  if (fx.trust) { g.owner.trust = clamp(g.owner.trust + fx.trust, 0, 100); out.push(fx.trust > 0 ? "Owner suka ketegasanmu." : "Owner ingin melihat hasil, bukan pembelaan."); }
  if (fx.rep) { g.manager.reputation = clamp(g.manager.reputation + fx.rep, 0, 100); out.push(fx.rep > 0 ? "Reputasimu di media naik." : "Media mulai menyorot sikapmu."); }
  if (fx.claim && q.oppId) {
    const conf = ps(g).open;
    if (conf?.fixtureId) ps(g).claim = { fixtureId: conf.fixtureId, oppId: q.oppId, text: a.text };
    out.push("Media akan mengingat klaim ini.");
  }
  return out.join(" ") || "Jawaban aman, tidak banyak reaksi.";
}

/** The user answers the current question of the open conference. */
export function answerPress(g: GameState, qi: number, ai: number) {
  const s = ps(g), conf = s.open;
  const q = conf?.questions[qi];
  if (!conf || !q || q.picked !== undefined || !q.answers[ai]) return;
  const a = q.answers[ai];
  q.picked = ai;
  q.reaction = applyFx(g, q, a);
  s.tones[a.tone] = (s.tones[a.tone] ?? 0) + 1;
  if (conf.questions.every((x) => x.picked !== undefined)) {
    conf.status = "done";
    const hl = conf.questions.map((x) => x.answers[x.picked!].fx.headline).find(Boolean);
    conf.headline = hl ?? `${g.teams[g.userTeamId].short}: ${q.answers[ai].text}`;
    if (hl) socialQuote(g, hl);
    if (hl) addMsg(g, { from: "Media", kind: "news", subject: hl, body: conf.questions.filter((x) => x.answers[x.picked!].fx.headline === hl).map((x) => `${x.outlet} bertanya: "${x.text}"\nJawabanmu: "${x.answers[x.picked!].text}"`).join("\n"), link: "/press" });
    close(g, conf);
  }
}

/** The manager's media style from the tones used most. */
export function mediaStyle(g: GameState) {
  const t = ps(g).tones;
  const total = Object.values(t).reduce((s, x) => s + (x ?? 0), 0);
  if (total < 6) return { label: "Belum terbentuk", total };
  const [top, n] = (Object.entries(t) as [PressTone, number][]).sort((a, b) => b[1] - a[1])[0];
  return { label: n / total >= 0.35 ? PRESS_TONES[top].style : "Fleksibel", total };
}

/** After a user match: judge a claim, queue the post-match conference. */
export function pressAfterMatch(g: GameState, f: Fixture, won: boolean) {
  const s = ps(g);
  if (s.claim?.fixtureId === f.id) {
    if (won) { g.teams[g.userTeamId].fans += 4000; g.manager.reputation = clamp(g.manager.reputation + 1, 0, 100); s.broken = undefined; }
    else {
      for (const p of squad(g)) p.morale = clamp(p.morale - 3, 0, 100);
      g.owner.trust = clamp(g.owner.trust - 2, 0, 100);
      s.broken = { oppId: s.claim.oppId, text: s.claim.text };
      addMsg(g, { from: "Media", kind: "news", subject: "Media mengungkit klaim pra-match", body: `"${s.claim.text}" Kekalahan ini terasa lebih berat setelah kata-kata itu.` });
    }
    s.claim = undefined;
  }
}

/** Daily: deadlines, and new conferences before and after the user's matches. */
export function pressDaily(g: GameState, rng: Rng, justPlayed?: string) {
  const s = ps(g);
  if (s.open && g.date >= s.open.deadline) skip(g);
  const u = g.userTeamId;
  if (justPlayed) {
    const f = g.fixtures.find((x) => x.id === justPlayed);
    if (f?.result && (!f.group || rng.chance(0.7))) { const c = build(g, rng, "post", f); if (c) open(g, c); }
    s.broken = undefined;
  }
  const tomorrow = g.fixtures.find((f) => !f.result && f.date === addDays(g.date, 1) && (f.home === u || f.away === u));
  if (tomorrow && (!tomorrow.group || rng.chance(0.5)) && !(s.open?.fixtureId === tomorrow.id && s.open.kind === "pre")) {
    const c = build(g, rng, "pre", tomorrow);
    if (c) open(g, c);
  }
}
