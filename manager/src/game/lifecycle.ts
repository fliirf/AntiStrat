// Retirement and regens (design approved 2026-11-29, calibrated on the real player DB).
// Retirement: base chance by age from real tier-1/2 survival (about 30%/yr leave from 25), moved by
// situation (teamless, falling CA, low ambition, injury-prone, big wage drop vs starter on a big team,
// fresh title). The user hears in July who is thinking about it and can talk them out of it. Retired
// leaders/IGLs can join the staff market; popular players become streamers; a few take a break and
// come back. Regens: every region, topping up retirements so the world keeps its size, from several
// sources (ranked/Premier, club academies incl. AI teams, Game Changers, converts from other FPS).
import { ageOn } from "./dates";
import { COUNTRIES } from "./data/countries";
import { addMsg } from "./inbox";
import { computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import { releasePlayer } from "./transfers";
import type { GameState, Player, RegionId, StaffRole } from "./types";
import { IdGen, makePlayer, makeStaff } from "./world";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];

/** Base yearly retirement chance by age. */
export function retireBase(age: number): number {
  if (age < 24) return age >= 22 ? 0.005 : 0;
  const t: Record<number, number> = { 24: 0.02, 25: 0.05, 26: 0.1, 27: 0.17, 28: 0.25, 29: 0.33, 30: 0.42 };
  return t[age] ?? 0.5;
}

/** This season's retirement chance for a player, with the reasons that moved it. */
export function retireChance(g: GameState, p: Player): { p: number; why: string[] } {
  const age = ageOn(p.birth, g.date);
  let c = retireBase(age);
  const why: string[] = [];
  if (!c) return { p: 0, why };
  const t = p.teamId ? g.teams[p.teamId] : null;
  if (!t && !p.academyOf) { c *= 1.8; why.push("tanpa tim"); }
  const h = p.caHistory;
  if (h.length >= 6 && h[h.length - 1].ca <= h[Math.max(0, h.length - 12)].ca - 3) { c *= 1.4; why.push("kemampuan menurun"); }
  if (p.hidden.ambisi < 8) { c *= 1.3; why.push("ambisi rendah"); }
  if (p.hidden.rawanCedera > 14) { c *= 1.2; why.push("sering cedera"); }
  if (p.contract && p.contract.wage < 60000 && age >= 27) { c *= 1.2; why.push("gaji turun jauh"); }
  if (t && t.starters.includes(p.id) && t.reputation >= 6000) { c *= 0.6; why.push("starter di tim besar"); }
  if (t && g.comps.some((x) => x.champion === t.id)) { c *= 0.5; why.push("baru juara"); }
  if (p.retireTalk === "bujuk") c *= 0.5;
  if (p.retireTalk === "kontrak") c *= 0.35;
  return { p: clamp(c, 0, 0.85), why };
}

/** July: warn the user about own players who are seriously thinking about retiring. */
export function retirementWarnings(g: GameState) {
  for (const id of g.teams[g.userTeamId]?.playerIds ?? []) {
    const p = g.players[id];
    if (!p || p.retireThinking) continue;
    const r = retireChance(g, p);
    if (r.p >= 0.3) {
      p.retireThinking = true;
      addMsg(g, { from: p.handle, kind: "player", important: true, subject: `${p.handle} mempertimbangkan pensiun`,
        body: `"Aku lagi mikir ini mungkin musim terakhirku." Alasan: ${r.why.join(", ") || "umur"}. Ajak bicara atau tawarkan kontrak baru dari profilnya.`, link: `/player/${p.id}` });
    }
  }
}

/** The manager talks to a player who is thinking about retiring. */
export function persuade(_g: GameState, rng: Rng, p: Player): string {
  if (p.retireTalk) return "Kamu sudah bicara dengannya musim ini.";
  const ok = rng.chance(clamp(0.35 + (p.morale - 50) / 100 + (p.hidden.ambisi - 10) / 30 + (p.hidden.loyalitas - 10) / 40, 0.1, 0.85));
  p.retireTalk = ok ? "bujuk" : "gagal";
  if (ok) { p.morale = clamp(p.morale + 4, 0, 100); return `${p.handle}: "Oke, aku masih punya yang mau dibuktikan."`; }
  return `${p.handle} belum yakin. Kontrak baru mungkin bisa mengubah pikirannya.`;
}

/** Season end, before the calendar rolls over. Returns retirements per region. */
export function seasonRetirements(g: GameState, rng: Rng): Record<RegionId, number> {
  const out = { americas: 0, emea: 0, pacific: 0, china: 0 } as Record<RegionId, number>;
  const gen = new IdGen(g.idCounter);
  const retired: Player[] = [];
  for (const p of Object.values(g.players)) {
    if (p.academyOf) continue;
    const r = retireChance(g, p);
    if (!r.p || !rng.chance(r.p)) { p.retireThinking = undefined; p.retireTalk = undefined; continue; }
    retired.push(p);
  }
  for (const p of retired) {
    const wasOurs = p.teamId === g.userTeamId;
    const team = p.teamId ? g.teams[p.teamId] : null;
    const region = team?.region ?? p.residency;
    out[region] = (out[region] ?? 0) + 1;
    if (p.teamId) releasePlayer(g, p, false);
    const ca = computeCA(p);
    let after = "";
    // a small chance he only takes a break and stays on the market as a free agent
    if (rng.chance(0.04)) {
      p.club = "Rehat (bisa comeback)"; p.tier = "free";
      after = "Ia bilang hanya rehat; pintu comeback masih terbuka.";
    } else {
      const leader = p.primaryRole === "igl" || p.attrs.leadership >= 14 || p.attrs.gameSense >= 15;
      if (leader && rng.chance(0.5)) {
        const role: StaffRole = p.primaryRole === "igl" || p.attrs.leadership >= 15 ? rng.pick(["headCoach", "tacticalCoach"] as StaffRole[]) : "analyst";
        const s = makeStaff(rng, gen, role, clamp((p.attrs.gameSense + p.attrs.leadership) / 2 - 1, 6, 16), region, g.date);
        s.name = `${p.firstName} "${p.handle}" ${p.lastName}`;
        s.nationality = p.nationality;
        s.birth = p.birth;
        s.reputation = Math.max(s.reputation, Math.round(p.reputation * 0.8));
        g.staff[s.id] = s;
        after = `Ia beralih jadi ${role === "analyst" ? "analis" : "coach"} dan masuk pasar staf.`;
      } else if (p.reputation >= 55) after = "Ia jadi streamer penuh waktu.";
      delete g.players[p.id];
      g.shortlist = g.shortlist.filter((x) => x !== p.id);
    }
    if (wasOurs || (team?.region === g.region && ca >= 125)) addMsg(g, { from: wasOurs ? "Manajemen" : "Media", kind: wasOurs ? "player" : "news", important: wasOurs,
      subject: `${p.handle} pensiun`, body: `${p.handle} (${ageOn(p.birth, g.date)} th${team ? `, ${team.name}` : ""}) mengakhiri karier profesionalnya. ${after}`.trim() });
  }
  g.idCounter = gen.n;
  return out;
}

type Source = "premier" | "akademi" | "gc" | "convert";

/**
 * New players for every region. Calibrated to real players aged <=18 (CA 125±23, PA 147±24 on the
 * real scale, about 1 in 14 with PA >= 180), mapped onto this game's scale (tier-1 ~130, Challengers ~105)
 * and pulled down a little because regens are unsigned prospects, not already-signed pros.
 */
export function seasonRegens(g: GameState, rng: Rng, retired: Record<RegionId, number>) {
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  let made = 0;
  for (const r of REGIONS) {
    if (r !== g.region && !Object.values(g.teams).some((t) => t.region === r)) continue;
    const n = Math.max(r === g.region ? 16 : 6, (retired[r] ?? 0) + 2);
    const aiTeams = Object.values(g.teams).filter((t) => t.region === r && t.id !== g.userTeamId);
    for (let i = 0; i < n; i++) {
      const src: Source = rng.weighted([["premier", 60], ["akademi", 15], ["gc", 10], ["convert", 15]] as [Source, number][]);
      const age = src === "convert" ? rng.int(19, 23) : rng.int(16, 18);
      const ca = Math.round(clamp(rng.gauss(src === "convert" ? 104 : 100, 12), 70, 135));
      const star = rng.chance(1 / 14);
      const pa = Math.round(clamp(star ? rng.gauss(162, 10) : rng.gauss(127, 13), ca + 6, 195));
      const p = makePlayer(rng, gen, used, { region: r, ca, age, tier: "challengers", pa, date: g.date });
      const c = COUNTRIES[p.nationality]?.name ?? "";
      if (src === "convert") {
        for (const k of ["aim", "reaksi", "headshot", "spray"] as const) p.attrs[k] = clamp(p.attrs[k] + 2.5, 1, 20);
        for (const k of ["utility", "timing", "komunikasi", "gameSense"] as const) p.attrs[k] = clamp(p.attrs[k] - 2, 1, 20);
        p.story = [`Pindahan dari FPS lain; aim-nya sudah jadi, tapi pemahaman taktik VALORANT masih mentah.`];
        p.club = "Tanpa tim (pindahan FPS lain)";
      } else if (src === "akademi" && aiTeams.length) {
        const t = rng.pick(aiTeams);
        p.story = [`Lulusan akademi ${t.name}.`, "Belum dapat kontrak tim utama."];
        p.club = `Akademi ${t.name}`;
      } else if (src === "gc") {
        p.story = [`Naik dari sirkuit Game Changers ${c}.`];
        p.club = "Tanpa tim (Game Changers)";
      } else {
        p.story = [`Muncul dari ranked dan Premier ${c} musim lalu.`, "Belum pernah main di LAN besar."];
        p.club = "Tanpa tim (Premier)";
      }
      g.players[p.id] = p;
      g.knowledge[p.id] = 0;
      made++;
    }
  }
  g.idCounter = gen.n;
  return made;
}

