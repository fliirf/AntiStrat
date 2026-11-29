// Board requests and fan mood (GDD "Keuangan, sponsor, dan owner", "Fans").
// The manager can ask the owner for money or better facilities. The answer depends on trust, the
// owner's personality and recent results, and asking costs some trust either way. Fans have a mood
// that follows results and big transfers; it moves merch income and, slowly, the owner's trust.
import { addDays } from "./dates";
import { addMsg, ledger } from "./inbox";
import { clamp, type Rng } from "./rng";
import type { GameState } from "./types";

export type BoardAsk = "budget" | "facilities" | "patience";

export const BOARD_ASKS: { key: BoardAsk; label: string; help: string; cooldown: number }[] = [
  { key: "budget", label: "Minta tambahan anggaran transfer", help: "Owner menyuntik dana. Ekspektasi naik: kepercayaan turun sedikit walau disetujui.", cooldown: 90 },
  { key: "facilities", label: "Minta upgrade fasilitas", help: "Gaming house dan PC lebih baik: pemulihan fatigue dan perkembangan pemain lebih cepat, biaya bulanan naik.", cooldown: 180 },
  { key: "patience", label: "Minta target yang lebih realistis", help: "Satu target wajib diturunkan jadi diharapkan. Owner akan mengingatnya.", cooldown: 365 },
];

export const board = (g: GameState) => (g.board ??= { asked: {}, fanMood: 60 });
export const fanMood = (g: GameState) => board(g).fanMood;

export function boardCooldown(g: GameState, k: BoardAsk): string | null {
  const last = board(g).asked[k];
  const cd = BOARD_ASKS.find((x) => x.key === k)!.cooldown;
  return last && addDays(last, cd) > g.date ? addDays(last, cd) : null;
}

/** Recent form of the user's team: share of series won in the last eight. */
function form(g: GameState) {
  const u = g.userTeamId;
  const fx = g.fixtures.filter((f) => f.result && (f.home === u || f.away === u)).sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
  return fx.length ? fx.filter((f) => f.result!.winner === u).length / fx.length : 0.5;
}

export function askBoard(g: GameState, rng: Rng, k: BoardAsk): { ok: boolean; text: string } {
  const b = board(g);
  if (boardCooldown(g, k)) return { ok: false, text: "Owner belum mau membahas ini lagi." };
  b.asked[k] = g.date;
  const t = g.teams[g.userTeamId];
  const o = g.owner;
  const pers = o.personality;
  let p = (o.trust - 35) / 60 + (form(g) - 0.5) * 0.5 + (fanMood(g) - 50) / 250;
  if (k === "budget") p += pers === "Mengejar gelar" ? 0.15 : pers === "Mengejar untung" ? -0.2 : 0;
  if (k === "facilities") p += pers === "Sabar" ? 0.1 : pers === "Ingin hasil instan" ? -0.1 : 0;
  if (k === "patience") p += pers === "Sabar" ? 0.2 : pers === "Ingin hasil instan" ? -0.25 : 0;
  const ok = rng.chance(clamp(p, 0.05, 0.9));
  if (!ok) {
    o.trust = clamp(o.trust - 3, 0, 100);
    const text = k === "budget" ? "Owner menolak: \"Buktikan dulu dengan hasil.\"" : k === "facilities" ? "Owner menolak: \"Fasilitas sekarang sudah cukup.\"" : "Owner menolak: \"Targetnya tetap.\"";
    addMsg(g, { from: "Owner", kind: "board", subject: "Permintaan ditolak", body: `${text} Kepercayaan turun sedikit.`, link: "/club" });
    return { ok, text };
  }
  let text = "";
  if (k === "budget") {
    const amt = Math.round(t.reputation * 40 / 50000) * 50000 + 100000;
    t.balance += amt;
    ledger(g, "Suntikan dana owner", amt, "Anggaran transfer tambahan");
    o.trust = clamp(o.trust - 2, 0, 100);
    text = `Owner menyetujui tambahan $${amt.toLocaleString("id-ID")}. Ia menunggu hasilnya.`;
  } else if (k === "facilities") {
    if (t.facilities >= 5) { text = "Fasilitas sudah level tertinggi."; b.asked[k] = undefined; return { ok: false, text }; }
    t.facilities += 1;
    const cost = 150000 * t.facilities;
    const clubPart = Math.round(cost * 0.3);
    t.balance -= clubPart;
    ledger(g, "Upgrade fasilitas", -clubPart, `Level ${t.facilities} (owner menanggung 70%)`);
    text = `Owner setuju: fasilitas naik ke level ${t.facilities}. Klub membayar 30% ($${clubPart.toLocaleString("id-ID")}).`;
  } else {
    const tg = o.targets.find((x) => x.level === "wajib" && x.status === "berjalan" && x.key !== "profit") ?? o.targets.find((x) => x.level === "wajib" && x.status === "berjalan");
    if (!tg) { text = "Tidak ada target wajib yang bisa diturunkan."; return { ok: false, text }; }
    tg.level = "diharapkan";
    o.trust = clamp(o.trust - 6, 0, 100);
    text = `Owner setuju: "${tg.label}" sekarang target diharapkan, bukan wajib. Kepercayaan turun.`;
  }
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Permintaan disetujui", body: text, link: "/club" });
  return { ok, text };
}

/** Fans react to results, titles and big moves. */
export function fansAfterMatch(g: GameState, won: boolean, bigGame: boolean) {
  const b = board(g);
  b.fanMood = clamp(b.fanMood + (won ? 2 : -2.5) * (bigGame ? 1.8 : 1), 0, 100);
}

export function fansEvent(g: GameState, d: number, why: string) {
  const b = board(g);
  const before = b.fanMood;
  b.fanMood = clamp(b.fanMood + d, 0, 100);
  if (Math.abs(d) >= 6) addMsg(g, { from: "Media sosial", kind: "news", subject: d > 0 ? "Fans bersorak" : "Fans marah", body: `${why} Mood fans ${Math.round(before)} → ${Math.round(b.fanMood)}.`, link: "/club" });
}

export const fanLabel = (m: number) => (m >= 80 ? "Euforia" : m >= 62 ? "Senang" : m >= 42 ? "Tenang" : m >= 25 ? "Kecewa" : "Marah");
/** Merch and content income multiplier from fan mood. */
export const fanMerchMul = (m: number) => 0.75 + m / 200;

/** Monthly: mood drifts to neutral, moves fan count and, when extreme, the owner's trust. */
export function fansMonthly(g: GameState) {
  const b = board(g);
  const t = g.teams[g.userTeamId];
  t.fans = Math.max(1000, Math.round(t.fans * (1 + (b.fanMood - 50) / 2500)));
  if (b.fanMood >= 75) g.owner.trust = clamp(g.owner.trust + 1, 0, 100);
  if (b.fanMood <= 25) {
    g.owner.trust = clamp(g.owner.trust - 2, 0, 100);
    addMsg(g, { from: "Media sosial", kind: "news", subject: "Fans menuntut perubahan", body: "Tagar protes soal hasil tim ramai. Owner mulai gelisah.", link: "/club" });
  }
  b.fanMood += (55 - b.fanMood) * 0.1;
}
