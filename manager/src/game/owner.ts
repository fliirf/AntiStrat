// Owner trust (GDD "Keuangan, sponsor, dan owner"). Trust is the owner's running verdict on the
// manager. It moves on results measured against expectation (a loss to a much stronger side costs
// almost nothing, an upset win counts double), on targets the moment they are met or missed, on
// trophies, and on the manager's conduct (board requests, bold claims). Every month it also drifts
// toward where the season so far says it should be (targets, recent form, fans, money), so a
// manager who delivers wins it back over a few months instead of being stuck at the bottom.
import { addMsg } from "./inbox";
import { computeCA } from "./player";
import { clamp } from "./rng";
import type { GameState, OwnerTarget, Team } from "./types";

export interface TrustEntry { date: string; d: number; why: string }

type OwnerState = GameState["owner"] & { log?: TrustEntry[]; titles?: string[]; v?: number };
const o = (g: GameState) => g.owner as OwnerState;

const PERS: Record<string, { match: number; drift: number; title: number; money: number }> = {
  "Sabar": { match: 0.7, drift: 0.16, title: 1, money: 1 },
  "Ingin hasil instan": { match: 1.4, drift: 0.24, title: 1.2, money: 1 },
  "Mengejar untung": { match: 0.9, drift: 0.2, title: 0.8, money: 1.8 },
  "Mengejar gelar": { match: 1, drift: 0.2, title: 1.6, money: 0.7 },
};
const pers = (g: GameState) => PERS[g.owner.personality] ?? PERS["Sabar"];

/** Move trust; small changes add up (trust is kept with one decimal, shown rounded). */
export function trust(g: GameState, d: number, why: string) {
  if (!d) return;
  const s = o(g);
  const before = s.trust;
  s.trust = Math.round(clamp(s.trust + d, 0, 100) * 10) / 10;
  const real = Math.round((s.trust - before) * 10) / 10;
  if (!real) return;
  const log = (s.log ??= []);
  const last = log[0];
  if (last && last.date === g.date && last.why === why) last.d = Math.round((last.d + real) * 10) / 10;
  else log.unshift({ date: g.date, d: real, why });
  if (log.length > 40) log.length = 40;
}

export const trustShown = (g: GameState) => Math.round(g.owner.trust);
export const trustLog = (g: GameState) => o(g).log ?? [];

const starCA = (g: GameState, t: Team) => {
  const ids = t.starters.length >= 5 ? t.starters : t.playerIds;
  const c = ids.map((id) => g.players[id]).filter(Boolean).map((p) => computeCA(p)).sort((a, b) => b - a).slice(0, 5);
  return c.reduce((s, x) => s + x, 0) / Math.max(1, c.length);
};

/** Chance the user's side was expected to win, from the starting fives' ability. */
export function expectedWin(g: GameState, me: Team, opp: Team) {
  return 1 / (1 + Math.exp(-(starCA(g, me) - starCA(g, opp)) / 5));
}

/** After a user series: judged against what the owner expected from this opponent. */
export function ownerAfterMatch(g: GameState, opp: Team, won: boolean, big: boolean) {
  const me = g.teams[g.userTeamId];
  if (!me || !opp) return;
  const p = expectedWin(g, me, opp);
  const d = 2 * ((won ? 1 : 0) - p) * pers(g).match * (big ? 1.25 : 1);
  trust(g, d, won ? (p < 0.35 ? `Menang atas ${opp.short} (tak diunggulkan)` : "Hasil pertandingan") : p > 0.65 ? `Kalah dari ${opp.short} (diunggulkan)` : "Hasil pertandingan");
}

const HIT: Record<OwnerTarget["level"], number> = { wajib: 6, diharapkan: 5, bonus: 8 };
const MISS: Record<OwnerTarget["level"], number> = { wajib: -12, diharapkan: -6, bonus: 0 };

/** A target is met or missed: the owner reacts now, not only at season end. */
export function setTarget(g: GameState, tg: OwnerTarget, status: "tercapai" | "gagal") {
  if (tg.status === status) return;
  tg.status = status;
  const d = status === "tercapai" ? HIT[tg.level] : MISS[tg.level];
  if (tg.key === "profit") trust(g, d * pers(g).money, `Target: ${tg.label}`);
  else trust(g, d, `Target: ${tg.label}`);
  if (d && status === "tercapai") addMsg(g, { from: "Owner", kind: "board", subject: `Target tercapai: ${tg.label}`, body: `Owner puas. Kepercayaan naik ke ${trustShown(g)}/100.`, link: "/club" });
}

/** Where trust should sit given the season so far. */
export function trustBaseline(g: GameState) {
  let b = 52;
  for (const t of g.owner.targets) {
    if (t.status === "tercapai") b += t.level === "bonus" ? 9 : 7;
    if (t.status === "gagal") b -= t.level === "wajib" ? 18 : t.level === "diharapkan" ? 8 : 0;
  }
  const u = g.userTeamId;
  const fx = g.fixtures.filter((f) => f.result && (f.home === u || f.away === u)).sort((a, b) => a.date.localeCompare(b.date)).slice(-10);
  if (fx.length >= 3) {
    // form against expectation: winning the games you should win is what an owner sees
    let over = 0;
    for (const f of fx) {
      const opp = g.teams[f.home === u ? f.away : f.home];
      if (opp) over += (f.result!.winner === u ? 1 : 0) - expectedWin(g, g.teams[u], opp);
    }
    b += clamp(over / fx.length * 40, -12, 12);
  }
  b += ((g.board?.fanMood ?? 55) - 55) / 4;
  const t = g.teams[u];
  if (t && t.balance < 0) b -= 8 * pers(g).money;
  b += o(g).titles?.filter((id) => g.comps.some((c) => c.id === id)).length ? 6 : 0;
  return clamp(b, 10, 95);
}

/** Monthly: trust drifts toward the baseline. */
export function ownerMonthly(g: GameState) {
  if (g.unemployed || !g.teams[g.userTeamId]) return;
  const base = trustBaseline(g);
  const gap = base - g.owner.trust;
  trust(g, gap * pers(g).drift, gap >= 0 ? "Penilaian bulanan owner" : "Penilaian bulanan owner");
}

/** Daily: trophies won by the user's club. */
export function ownerDaily(g: GameState) {
  if (g.unemployed) return;
  const s = o(g);
  for (const c of g.comps) {
    if (c.placings?.[g.userTeamId] !== "Juara" || s.titles?.includes(c.id)) continue;
    s.titles = [...(s.titles ?? []), c.id].slice(-30);
    const id = c.id;
    const base = id.startsWith("t2-cc") || id.startsWith("t2-yc") ? 3 : id.startsWith("t2-") || id.startsWith("tp-") ? 5
      : id.startsWith("masters") || id.startsWith("champions") ? 12 : 8;
    const d = base * pers(g).title;
    trust(g, d, `Juara ${c.name}`);
  }
}

/** Saves from before trust drift: one catch-up halfway to the baseline, so a stuck save recovers. */
export function ownerMigrate(g: GameState) {
  if (!g.owner) return false;
  const s = o(g);
  if (s.v === 2) return false;
  s.v = 2;
  s.titles = g.comps.filter((c) => c.placings?.[g.userTeamId] === "Juara").map((c) => c.id);
  if (g.unemployed || !g.teams[g.userTeamId]) return false;
  const base = trustBaseline(g);
  if (base <= g.owner.trust) return false;
  const before = Math.round(g.owner.trust);
  trust(g, (base - g.owner.trust) / 2, "Penilaian ulang owner");
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Owner menilai ulang kinerjamu",
    body: `Owner melihat lagi musim ini secara utuh: target, hasil melawan tim yang lebih kuat dan lebih lemah, fans, dan keuangan. Kepercayaan ${before} → ${trustShown(g)}/100. Mulai sekarang kepercayaan bergerak tiap bulan menuju penilaian itu.`, link: "/club" });
  return true;
}
