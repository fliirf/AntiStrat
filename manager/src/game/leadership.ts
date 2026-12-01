// Leadership: the in-game leader (IGL) calls the rounds, the captain holds the dressing room, and
// senior players can mentor young ones. A strong IGL lifts the whole five; a player forced to call
// without being a natural leader pays for it in his own play. A captain in good spirits steadies
// teammates whose morale dips, a sulking one drags them down. Mentors pass on habits (professional
// or not), a little of their game knowledge and, now and then, a trait.
import { ageOn, daysBetween, weekday } from "./dates";
import { addMsg } from "./inbox";
import { clamp, type Rng } from "./rng";
import { pairKey } from "./world";
import type { AttrKey, GameState, HiddenKey, Player, Team } from "./types";

export interface Mentorship { mentor: string; mentee: string; since: string }

export const iglScore = (p: Player) => p.attrs.leadership * 0.45 + p.attrs.gameSense * 0.3 + p.attrs.komunikasi * 0.25 + (p.primaryRole === "igl" ? 1.5 : 0);
export const captainScore = (p: Player) => p.attrs.leadership * 0.5 + p.hidden.profesionalisme * 0.25 + p.hidden.temperamen * 0.25;

/** Influence in the dressing room (reputation, age, leadership). */
export const influence = (g: GameState, p: Player) => p.reputation + ageOn(p.birth, g.date) * 2 + p.attrs.leadership * 2 + (p.primaryRole === "igl" ? 15 : 0);

export function iglOf(g: GameState, t: Team): Player | undefined {
  const st = t.starters.map((id) => g.players[id]).filter(Boolean);
  const set = t.igl && t.starters.includes(t.igl) ? g.players[t.igl] : undefined;
  return set ?? [...st].sort((a, b) => iglScore(b) - iglScore(a))[0];
}

export function captainOf(g: GameState, t: Team): Player | undefined {
  const set = t.captain && t.playerIds.includes(t.captain) ? g.players[t.captain] : undefined;
  return set ?? t.playerIds.map((id) => g.players[id]).filter(Boolean).sort((a, b) => captainScore(b) - captainScore(a))[0];
}

/** Modifier from shot-calling: the team term for everyone, plus the burden on a reluctant caller. */
export function iglMod(g: GameState, t: Team, p: Player): number {
  const igl = iglOf(g, t);
  if (!igl) return -0.2;
  let m = ((iglScore(igl) - 12) / 8) * 0.3;
  if (igl.id === p.id && p.primaryRole !== "igl" && p.attrs.leadership < 15) m -= 0.25;
  return m;
}

const ms = (g: GameState) => (g.mentors ??= []);
export const mentorships = (g: GameState) => ms(g).filter((m) => g.players[m.mentor]?.teamId === g.userTeamId && g.players[m.mentee]?.teamId === g.userTeamId);

export function canMentor(g: GameState, mentorId: string, menteeId: string): string | null {
  const a = g.players[mentorId], b = g.players[menteeId];
  if (!a || !b || a.id === b.id) return "Pilih dua pemain berbeda.";
  if (a.teamId !== g.userTeamId || b.teamId !== g.userTeamId) return "Keduanya harus pemain tim.";
  if (ageOn(b.birth, g.date) > 23) return `${b.handle} sudah terlalu senior untuk dibimbing.`;
  if (ageOn(a.birth, g.date) <= ageOn(b.birth, g.date)) return "Mentor harus lebih senior.";
  if (a.reputation < b.reputation) return `${b.handle} tidak menganggap ${a.handle} panutan.`;
  if (mentorships(g).some((m) => m.mentee === b.id)) return `${b.handle} sudah punya mentor.`;
  if (mentorships(g).filter((m) => m.mentor === a.id).length >= 2) return `${a.handle} sudah membimbing dua pemain.`;
  return null;
}

export function addMentor(g: GameState, mentorId: string, menteeId: string) {
  if (canMentor(g, mentorId, menteeId)) return;
  ms(g).push({ mentor: mentorId, mentee: menteeId, since: g.date });
}
export function endMentor(g: GameState, menteeId: string) { g.mentors = ms(g).filter((m) => m.mentee !== menteeId); }

export function setIgl(g: GameState, id: string | undefined) { g.teams[g.userTeamId].igl = id; }

/** Naming a captain over the dressing room's most influential player can sting. */
export function setCaptain(g: GameState, id: string | undefined) {
  const t = g.teams[g.userTeamId];
  t.captain = id;
  if (!id) return;
  const top = t.playerIds.map((x) => g.players[x]).filter(Boolean).sort((a, b) => influence(g, b) - influence(g, a))[0];
  if (top && top.id !== id && top.hidden.temperamen < 11) {
    top.morale = clamp(top.morale - 6, 0, 100);
    addMsg(g, { from: top.handle, kind: "player", subject: `${top.handle} kecewa tidak jadi kapten`, body: `${top.handle} merasa ia yang paling pantas memimpin ruang ganti.`, link: `/player/${top.id}` });
  }
}

const MENTOR_ATTRS: AttrKey[] = ["gameSense", "positioning", "utility", "timing", "mapAwareness", "composure", "clutch", "teamwork", "komunikasi", "leadership"];
const HABITS: HiddenKey[] = ["profesionalisme", "temperamen"];

/** Weekly (Monday): captain's influence and mentoring. */
export function leadershipWeekly(g: GameState, rng: Rng) {
  if (weekday(g.date) !== 1 || g.unemployed) return;
  const t = g.teams[g.userTeamId];
  const cap = captainOf(g, t);
  if (cap) {
    const q = captainScore(cap);
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p || p.id === cap.id) continue;
      if (cap.morale >= 55 && q >= 12 && p.morale < 55) p.morale = clamp(p.morale + (q - 10) * 0.25, 0, 100);
      if (cap.morale < 35) p.morale = clamp(p.morale - 1, 0, 100);
    }
  }
  for (const m of [...mentorships(g)]) {
    const a = g.players[m.mentor], b = g.players[m.mentee];
    if (ageOn(b.birth, g.date) > 23) {
      endMentor(g, b.id);
      addMsg(g, { from: "Staf pelatih", kind: "staff", subject: `Mentoring ${b.handle} selesai`, body: `${b.handle} kini cukup senior. Bimbingan ${a.handle} resmi selesai.`, link: `/player/${b.id}` });
      continue;
    }
    // habits rub off, good or bad
    for (const k of HABITS) {
      const d = a.hidden[k] - b.hidden[k];
      if (Math.abs(d) >= 2 && rng.chance(0.12)) b.hidden[k] = clamp(b.hidden[k] + Math.sign(d), 1, 20);
    }
    // game knowledge where the mentor is clearly better
    for (const k of MENTOR_ATTRS) if (a.attrs[k] - b.attrs[k] >= 3) b.attrs[k] = clamp(b.attrs[k] + 0.04, 1, 20);
    // a trait, rarely
    const learn = (a.traits ?? []).filter((x) => !(b.traits ?? []).some((y) => y.id === x.id));
    if (learn.length && daysBetween(m.since, g.date) >= 56 && rng.chance(0.02)) {
      const tr = learn[0];
      (b.traits ??= []).push({ ...tr });
      addMsg(g, { from: "Staf pelatih", kind: "staff", subject: `${b.handle} belajar dari ${a.handle}`, body: `Di bawah bimbingan ${a.handle}, ${b.handle} mengambil trait "${tr.name}".`, link: `/player/${b.id}` });
    }
    const k = pairKey(a.id, b.id);
    g.chemistry[k] = clamp((g.chemistry[k] ?? 30) + 0.4, 0, 100);
    b.morale = clamp(b.morale + (a.morale >= 50 ? 0.5 : -0.5), 0, 100);
  }
}
