// Media and press conferences (GDD "Media & interaksi"). Questions arrive in the inbox with a few
// answers; each answer moves player morale, owner trust and fans. A bold pre-match claim is
// remembered and judged against the result.
import { trust as ownerTrust } from "./owner";
import { addMsg } from "./inbox";
import { pressAfterMatch, pressDaily } from "./press";
import { makePromise, promiseOptions } from "./promises";
import { clamp, Rng } from "./rng";
import type { GameState, Player } from "./types";

type Topic = "prematch" | "slump" | "star" | "bench";

const CHOICES: Record<Topic, string[]> = {
  prematch: ["Kami hormati lawan dan fokus ke permainan sendiri", "Kami favorit dan akan menang", "Tekanan ada di pihak mereka, bukan kami"],
  slump: ["Lindungi pemain: tanggung jawab ada di saya", "Pemain harus bangkit, standar kami lebih tinggi", "Tidak ada komentar"],
  star: ["Puji dia setinggi-tingginya", "Ini kemenangan tim, bukan individu"],
  bench: ["Dia tetap bagian penting rencana kami", "Siapa pun harus berjuang untuk tempat starter", "Kami terbuka untuk tawaran"],
};

const ms = (g: GameState) => (g.media ??= {});

function ask(g: GameState, topic: Topic, subject: string, body: string, playerId?: string, fixtureId?: string) {
  addMsg(g, { from: "Media", kind: "news", important: true, subject, body: `${body}\n\nPilih jawabanmu di konferensi pers:`,
    action: { type: "press", press: topic, choices: CHOICES[topic], playerId, fromTeamId: fixtureId } });
}

const squad = (g: GameState) => g.teams[g.userTeamId].playerIds.map((id) => g.players[id]);
const moraleAll = (g: GameState, d: number, f?: (p: Player) => number) => { for (const p of squad(g)) p.morale = clamp(p.morale + (f ? f(p) : d), 0, 100); };

export function resolvePress(g: GameState, _rng: Rng, msgId: string, choice: number) {
  const m = g.inbox.find((x) => x.id === msgId);
  const a = m?.action;
  if (!m || !a || a.type !== "press" || m.resolved) return;
  const t = g.teams[g.userTeamId];
  const p = a.playerId ? g.players[a.playerId] : undefined;
  const trust = (d: number) => ownerTrust(g, d, "Jawaban ke media");
  let out = "";
  switch (a.press as Topic) {
    case "prematch":
      if (choice === 0) { moraleAll(g, 1); out = "Jawaban aman. Ruang ganti tenang."; }
      else if (choice === 1) { moraleAll(g, 4); t.fans += 3000; ms(g).stance = { fixtureId: a.fromTeamId!, bold: true }; out = "Klaim berani. Pemain terpacu, fans antusias. Kalau kalah, media akan mengungkitnya."; }
      else { moraleAll(g, 2, (x) => (x.hidden.temperamen >= 12 ? 3 : 1)); t.fans += 1500; out = "Perang psikologis. Pemain yang tenang menyukainya."; }
      break;
    case "slump":
      if (choice === 0) { moraleAll(g, 5); trust(-2); out = "Pemain berterima kasih. Owner ingin melihat hasil, bukan pembelaan."; }
      else if (choice === 1) { moraleAll(g, 0, (x) => (x.hidden.profesionalisme >= 14 ? 3 : x.hidden.temperamen < 9 ? -6 : -2)); trust(2); out = "Owner suka ketegasanmu. Pemain yang mudah goyah merasa diserang."; }
      else { t.fans = Math.max(1000, t.fans - 2000); out = "Media menilai kamu menghindar. Sedikit fans kecewa."; }
      break;
    case "star":
      if (p && choice === 0) { moraleAll(g, -1); p.morale = clamp(p.morale + 9, 0, 100); p.reputation = clamp(p.reputation + 2, 0, 100); out = `${p.handle} senang. Rekan setim sedikit iri.`; }
      else { moraleAll(g, 2); out = "Tim merasa dihargai bersama."; }
      break;
    case "bench":
      if (!p || p.teamId !== t.id) { out = "Pemain itu sudah tidak di tim."; break; }
      if (choice === 0) { p.morale = clamp(p.morale + 3, 0, 100); const k = promiseOptions(g, p).find((x) => x === "starter" || x === "minutes"); if (k) makePromise(g, p.id, k); out = `${p.handle} lega. Ia akan menagih janji itu (tercatat di Janji pemain).`; }
      else if (choice === 1) { p.morale = clamp(p.morale - 4, 0, 100); moraleAll(g, 0, (x) => (x.id !== p.id && x.hidden.profesionalisme >= 13 ? 1 : 0)); out = "Pesan kompetisi internal diterima tim, tapi tidak oleh dia."; }
      else { p.morale = clamp(p.morale - 10, 0, 100); p.transferListed = true; out = `${p.handle} masuk daftar jual. Klub lain mulai menelepon.`; }
      break;
  }
  m.resolved = `Jawabanmu: "${a.choices![choice]}". ${out}`;
}

/** Called from applySeries for user matches; queued so the daily tick (which has the rng) can react. */
export function mediaAfterMatch(g: GameState, fixtureId: string, won: boolean) {
  const s = ms(g);
  if (s.stance?.fixtureId === fixtureId) {
    if (!won) { moraleAll(g, -4); ownerTrust(g, -3, "Klaim pra-match gagal");
      addMsg(g, { from: "Media", kind: "news", subject: "Media mengungkit klaim pra-match", body: "\"Katanya favorit?\" Kekalahan ini terasa lebih berat setelah klaim berani sebelum laga." }); }
    else { g.teams[g.userTeamId].fans += 4000; }
    s.stance = undefined;
  }
  s.pending = fixtureId;
  const f = g.fixtures.find((x) => x.id === fixtureId);
  if (f) pressAfterMatch(g, f, won);
}

export function mediaDaily(g: GameState, rng: Rng) {
  const s = ms(g);
  const u = g.userTeamId;
  // pre- and post-match press conferences (press.ts)
  const just = s.pending;
  s.pending = undefined;
  pressDaily(g, rng, just);
  // rumours about unhappy benched players, at most every few weeks
  if (rng.chance(0.03)) {
    const t = g.teams[u];
    const unhappy = t.playerIds.map((id) => g.players[id]).find((p) => !t.starters.includes(p.id) && p.morale < 45 && !p.transferListed);
    if (unhappy) ask(g, "bench", `Rumor: ${unhappy.handle} tidak bahagia`, `Kabarnya ${unhappy.handle} frustrasi jarang dimainkan. Media minta tanggapanmu.`, unhappy.id);
  }
}
