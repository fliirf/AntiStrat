// Promises to players (FM-style). A manager can calm a player now by promising something later:
// a starting place, a new contract, a new signing that strengthens the team, or minutes for a young
// player. Each promise has a deadline. Kept promises raise the player's morale and trust in the
// manager; broken ones hurt the player, can make him ask to leave, and unsettle teammates who look
// up to him. How often the manager keeps his word is his credibility, which decides how much the
// next promise is worth.
import { addDays, ageOn } from "./dates";
import { addMsg, newId } from "./inbox";
import { computeCA } from "./player";
import { clamp } from "./rng";
import type { GameState, Player } from "./types";

export type PromiseKind = "starter" | "contract" | "signing" | "minutes";
export interface PlayerPromise {
  id: string; playerId: string; kind: PromiseKind; made: string; due: string;
  status: "aktif" | "ditepati" | "dilanggar";
  /** state when made: player's maps, team maps, wage, signings count */
  base: { maps: number; teamMaps: number; wage: number; signed: string[] };
  target?: number;
}

export const PROMISE_INFO: Record<PromiseKind, { label: string; days: number; boost: number; help: string }> = {
  starter: { label: "Kamu akan jadi starter", days: 60, boost: 9, help: "Main di minimal 60% map resmi tim dalam 60 hari." },
  contract: { label: "Kontrak baru dengan gaji lebih tinggi", days: 45, boost: 7, help: "Perpanjang kontraknya dengan gaji lebih tinggi dalam 45 hari." },
  signing: { label: "Kita akan rekrut pemain yang memperkuat tim", days: 75, boost: 6, help: "Datangkan pemain dengan CA di atas rata-rata starter dalam 75 hari." },
  minutes: { label: "Kamu akan dapat menit bermain", days: 45, boost: 6, help: "Main di minimal 20% map resmi tim dalam 45 hari." },
};

const pr = (g: GameState) => (g.promises ??= []);
export const activePromises = (g: GameState, playerId?: string) => pr(g).filter((x) => x.status === "aktif" && (!playerId || x.playerId === playerId));

/** How often the manager kept his word (0-100), starting at 60. */
export function credibility(g: GameState) {
  const done = pr(g).filter((x) => x.status !== "aktif").slice(-12);
  if (!done.length) return 60;
  return Math.round(clamp(40 + 60 * (done.filter((x) => x.status === "ditepati").length / done.length), 0, 100));
}

const teamMaps = (g: GameState) => g.fixtures.filter((f) => f.result && (f.home === g.userTeamId || f.away === g.userTeamId)).reduce((s, f) => s + f.result!.maps.length, 0);
const starterAvg = (g: GameState) => { const t = g.teams[g.userTeamId]; const c = t.starters.map((id) => computeCA(g.players[id])).filter(Boolean); return c.reduce((s, x) => s + x, 0) / Math.max(1, c.length); };

/** Which promises make sense for this player right now. */
export function promiseOptions(g: GameState, p: Player): PromiseKind[] {
  if (p.teamId !== g.userTeamId || activePromises(g, p.id).length) return [];
  const t = g.teams[g.userTeamId];
  const out: PromiseKind[] = [];
  if (!t.starters.includes(p.id)) out.push(ageOn(p.birth, g.date) <= 21 ? "minutes" : "starter");
  if (p.contract && p.contract.end <= addDays(g.date, 270)) out.push("contract");
  out.push("signing");
  return out;
}

export function makePromise(g: GameState, playerId: string, kind: PromiseKind) {
  const p = g.players[playerId];
  if (!p || !promiseOptions(g, p).includes(kind)) return;
  const info = PROMISE_INFO[kind];
  const cred = credibility(g) / 60; // a manager who keeps his word is believed
  p.morale = clamp(p.morale + Math.round(info.boost * Math.min(1.3, cred)), 0, 100);
  const signed = g.teams[g.userTeamId].playerIds.slice();
  pr(g).push({ id: newId(g, "pr"), playerId, kind, made: g.date, due: addDays(g.date, info.days), status: "aktif",
    base: { maps: p.stats.maps, teamMaps: teamMaps(g), wage: p.contract?.wage ?? 0, signed }, ...(kind === "signing" ? { target: Math.round(starterAvg(g)) } : {}) });
}

/** A starting place written into a contract at signing. */
export function contractStarterPromise(g: GameState, p: Player) {
  if (p.teamId !== g.userTeamId || activePromises(g, p.id).some((x) => x.kind === "starter")) return;
  pr(g).push({ id: newId(g, "pr"), playerId: p.id, kind: "starter", made: g.date, due: addDays(g.date, 90), status: "aktif",
    base: { maps: p.stats.maps, teamMaps: teamMaps(g), wage: p.contract?.wage ?? 0, signed: [] } });
}

function kept(g: GameState, x: PlayerPromise): boolean | null {
  const p = g.players[x.playerId];
  if (!p || p.teamId !== g.userTeamId) return null;         // left the club: promise lapses
  const tm = teamMaps(g) - x.base.teamMaps, pm = Math.max(0, p.stats.maps - (p.stats.maps < x.base.maps ? 0 : x.base.maps));
  switch (x.kind) {
    case "starter": return tm >= 4 ? pm / tm >= 0.6 : null;
    case "minutes": return tm >= 4 ? pm / tm >= 0.2 : null;
    case "contract": return (p.contract?.wage ?? 0) > x.base.wage && (p.contract?.end ?? "") > addDays(x.made, 200) ? true : null;
    case "signing": return g.teams[g.userTeamId].playerIds.some((id) => !x.base.signed.includes(id) && computeCA(g.players[id]) >= (x.target ?? 0)) ? true : null;
  }
}

/** Daily: settle promises that are met or due. */
export function promisesDaily(g: GameState) {
  for (const x of activePromises(g)) {
    const p = g.players[x.playerId];
    if (!p || p.teamId !== g.userTeamId) { pr(g).splice(pr(g).indexOf(x), 1); continue; }   // he left: the promise lapses
    const k = kept(g, x);
    const early = k === true && (x.kind === "contract" || x.kind === "signing");
    if (!early && g.date < x.due) continue;
    if (k === true || (k === null && (x.kind === "starter" || x.kind === "minutes") && g.date >= x.due && teamMaps(g) - x.base.teamMaps < 4)) {
      x.status = "ditepati";
      p.morale = clamp(p.morale + 6, 0, 100);
      p.hidden.loyalitas = clamp(p.hidden.loyalitas + 1, 1, 20);
      addMsg(g, { from: p.handle, kind: "player", subject: `${p.handle}: janji ditepati`, body: `"${PROMISE_INFO[x.kind].label}." Kamu menepati janjimu, dan ${p.handle} menghargainya.`, link: `/player/${p.id}` });
    } else {
      x.status = "dilanggar";
      p.morale = clamp(p.morale - 15, 0, 100);
      p.hidden.loyalitas = clamp(p.hidden.loyalitas - 2, 1, 20);
      const leaves = p.hidden.temperamen < 12 || p.morale < 35;
      if (leaves) p.transferListed = true;
      // teammates notice when an influential player is let down
      if (p.reputation >= 50) for (const id of g.teams[g.userTeamId].playerIds) { const q = g.players[id]; if (q && q.id !== p.id) q.morale = clamp(q.morale - 2, 0, 100); }
      addMsg(g, { from: p.handle, kind: "player", important: true, subject: `${p.handle} merasa dibohongi`, body: `Kamu berjanji: "${PROMISE_INFO[x.kind].label}". Tenggatnya lewat dan janji itu tidak ditepati.` +
        (leaves ? `\n${p.handle} minta dimasukkan ke daftar transfer.` : "") + (p.reputation >= 50 ? "\nRekan setimnya ikut kecewa." : ""), link: `/player/${p.id}` });
    }
  }
}
