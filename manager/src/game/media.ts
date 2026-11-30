// Media and press conferences (GDD "Media & interaksi"). Questions arrive in the inbox with a few
// answers; each answer moves player morale, owner trust and fans. A bold pre-match claim is
// remembered and judged against the result.
import { addDays } from "./dates";
import { addMsg } from "./inbox";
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
  const trust = (d: number) => { g.owner.trust = clamp(g.owner.trust + d, 0, 100); };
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
      else { t.fans -= 2000; out = "Media menilai kamu menghindar. Sedikit fans kecewa."; }
      break;
    case "star":
      if (p && choice === 0) { moraleAll(g, -1); p.morale = clamp(p.morale + 9, 0, 100); p.reputation = clamp(p.reputation + 2, 0, 100); out = `${p.handle} senang. Rekan setim sedikit iri.`; }
      else { moraleAll(g, 2); out = "Tim merasa dihargai bersama."; }
      break;
    case "bench":
      if (!p || p.teamId !== t.id) { out = "Pemain itu sudah tidak di tim."; break; }
      if (choice === 0) { p.morale = clamp(p.morale + 7, 0, 100); out = `${p.handle} lega. Ia akan menagih janji itu.`; }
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
    if (!won) { moraleAll(g, -4); g.owner.trust = clamp(g.owner.trust - 3, 0, 100);
      addMsg(g, { from: "Media", kind: "news", subject: "Media mengungkit klaim pra-match", body: "\"Katanya favorit?\" Kekalahan ini terasa lebih berat setelah klaim berani sebelum laga." }); }
    else { g.teams[g.userTeamId].fans += 4000; }
    s.stance = undefined;
  }
  s.pending = fixtureId;
}

export function mediaDaily(g: GameState, rng: Rng) {
  const s = ms(g);
  const u = g.userTeamId;
  // pre-match questions two days before a playoff or international match
  const soon = g.fixtures.find((f) => !f.result && !f.group && f.date === addDays(g.date, 2) && (f.home === u || f.away === u));
  if (soon && rng.chance(0.85)) {
    const opp = g.teams[soon.home === u ? soon.away : soon.home];
    ask(g, "prematch", `Konferensi pers jelang ${soon.round} melawan ${opp.name}`, `Wartawan bertanya bagaimana peluang timmu menghadapi ${opp.name}.`, undefined, soon.id);
  }
  if (s.pending) {
    const id = s.pending;
    s.pending = undefined;
    const mine = g.fixtures.filter((f) => f.result && (f.home === u || f.away === u)).sort((a, b) => a.date.localeCompare(b.date));
    const last3 = mine.slice(-3);
    const res = g.reports[id];
    if (last3.length === 3 && last3.every((f) => f.result!.winner !== u) && rng.chance(0.8)) {
      ask(g, "slump", "Media mempertanyakan performa tim", "Tiga kekalahan beruntun. Wartawan bertanya apa yang salah.");
    } else if (res && mine.at(-1)?.result?.winner === u && rng.chance(0.4)) {
      const us = res.teams[0] === u ? 0 : 1;
      const best = res.lineups[us].map((pid) => ({ pid, k: res.maps.reduce((sum, m) => sum + (m.box[pid]?.k ?? 0), 0) })).sort((a, b) => b.k - a.k)[0];
      if (best) ask(g, "star", `${g.players[best.pid].handle} jadi sorotan`, `${g.players[best.pid].handle} mencetak ${best.k} kill. Media ingin komentarmu.`, best.pid);
    }
  }
  // rumours about unhappy benched players, at most every few weeks
  if (rng.chance(0.03)) {
    const t = g.teams[u];
    const unhappy = t.playerIds.map((id) => g.players[id]).find((p) => !t.starters.includes(p.id) && p.morale < 45 && !p.transferListed);
    if (unhappy) ask(g, "bench", `Rumor: ${unhappy.handle} tidak bahagia`, `Kabarnya ${unhappy.handle} frustrasi jarang dimainkan. Media minta tanggapanmu.`, unhappy.id);
  }
}
