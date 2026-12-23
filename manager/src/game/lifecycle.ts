// Retirement and regens (design approved 2026-11-29, calibrated on the real player DB).
// Retirement: base chance by age from real tier-1/2 survival (about 30%/yr leave from 25), moved by
// situation (teamless, falling CA, low ambition, injury-prone, big wage drop vs starter on a big team,
// fresh title). The user hears in July who is thinking about it and can talk them out of it. Retired
// leaders/IGLs can join the staff market; popular players become streamers; a few take a break and
// come back. Regens: every region, topping up retirements so the world keeps its size, from several
// sources (ranked/Premier, club academies incl. AI teams, Game Changers, converts from other FPS).
import { considerHall } from "./legends";
import { ageOn } from "./dates";
import { COUNTRIES } from "./data/countries";
import { addXp, LEVEL } from "./growth";
import { addMsg } from "./inbox";
import { computeCA, designCA } from "./player";
import { clamp, type Rng } from "./rng";
import { releasePlayer } from "./transfers";
import type { GameState, Player, RegionId, StaffRole } from "./types";
import { IdGen, makePlayer, makeStaff } from "./world";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];

/** An unsigned prospect still chasing a pro contract (not a released pro, not in an academy, not on a break). */
export const isProspect = (p: Player) => !p.teamId && !p.academyOf && p.tier === "challengers" && !p.inactiveUntil;

/** Base yearly retirement chance by age. */
export function retireBase(age: number): number {
  if (age < 24) return age >= 22 ? 0.005 : 0;
  const t: Record<number, number> = { 24: 0.06, 25: 0.12, 26: 0.19, 27: 0.27, 28: 0.34, 29: 0.4, 30: 0.46 };
  return t[age] ?? 0.55;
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
      considerHall(g, p, team);
      delete g.players[p.id];
      g.shortlist = g.shortlist.filter((x) => x !== p.id);
    }
    if (wasOurs || (team?.region === g.region && !team.tier && ca >= 145)) addMsg(g, { from: wasOurs ? "Manajemen" : "Media", kind: wasOurs ? "player" : "news", important: wasOurs,
      subject: `${p.handle} pensiun`, body: `${p.handle} (${ageOn(p.birth, g.date)} th${team ? `, ${team.name}` : ""}) mengakhiri karier profesionalnya. ${after}`.trim() });
  }
  g.idCounter = gen.n;
  prospectDropouts(g, rng);
  return out;
}

/**
 * Not every prospect makes it. At season end unsigned prospects who stopped improving, or who are
 * getting old for a first contract, quit (school, work, content) or step away for a season or two.
 * Inactive prospects can return; most who return come back a little rusty.
 */
export function prospectDropouts(g: GameState, rng: Rng) {
  let quit = 0, paused = 0;
  // the scene only supports so many hopefuls: a crowded region pushes more of them out
  const crowd = {} as Record<RegionId, number>;
  for (const r of REGIONS) {
    const n = Object.values(g.players).filter((p) => p.residency === r && isProspect(p)).length;
    const cap = r === g.region ? 100 : 55;
    crowd[r] = n > cap ? (n - cap) / n : 0;
  }
  for (const p of Object.values(g.players)) {
    if (p.teamId || p.academyOf || p.tier !== "challengers") continue;
    if (p.inactiveUntil) {
      if (p.inactiveUntil > g.season) continue;
      if (rng.chance(0.5)) {
        p.inactiveUntil = undefined; p.regenSeason = g.season + 1; p.club = "Tanpa tim (comeback ke Premier)";
        for (const k of ["aim", "reaksi", "timing"] as const) p.attrs[k] = clamp(p.attrs[k] - rng.range(0.3, 1.2), 1, 20);
        p.story = [...(p.story ?? []), "Kembali ke ranked dan Premier setelah rehat."];
      } else drop(g, p, "berhenti total");
      continue;
    }
    p.regenSeason ??= g.season - 1;
    const age = ageOn(p.birth, g.date);
    const ca = computeCA(p);
    const seasons = g.season - p.regenSeason;
    const h = p.caHistory;
    const gain = h.length >= 10 ? ca - h[Math.max(0, h.length - 12)].ca : 99;
    let c = age >= 23 ? 0.35 : age >= 21 ? 0.22 : age >= 19 ? 0.12 : 0.04;
    if (seasons >= 1 && gain < 4) c += 0.2 + 0.15 * (seasons - 1);
    if (seasons >= 3) c += 0.1;
    if (age >= 24 && designCA(ca) < 115) c += 0.35;
    if (age >= 26) c += 0.3;
    if (p.pa - ca < 5 && designCA(ca) < 110) c += 0.15;
    if (!p.oqTeam) c += 0.05;
    c += (crowd[p.residency] ?? 0) * (age >= 19 ? 1.2 : 0.6);
    c *= 1.25 - p.hidden.ambisi / 40;
    if (!rng.chance(clamp(c, 0, 0.9))) continue;
    if (age <= 22 && rng.chance(0.3)) {
      p.inactiveUntil = g.season + rng.int(1, 2); p.oqTeam = undefined; p.club = "Nonaktif (kuliah/kerja)";
      paused++;
      if (g.shortlist.includes(p.id)) addMsg(g, { from: "Scout", kind: "news", subject: `${p.handle} rehat dari kompetitif`, body: `${p.handle} memilih fokus kuliah/kerja dulu. Mungkin kembali dalam satu-dua musim.`, link: `/player/${p.id}` });
    } else { drop(g, p, age >= 23 ? "pensiun dini" : "berhenti mengejar karier pro"); quit++; }
  }
  return { quit, paused };
}

function drop(g: GameState, p: Player, why: string) {
  if (g.shortlist.includes(p.id)) addMsg(g, { from: "Scout", kind: "news", subject: `${p.handle} ${why}`, body: `${p.handle} (${ageOn(p.birth, g.date)} th) tidak dapat kontrak pro dan memutuskan ${why}.` });
  delete g.players[p.id];
  delete g.knowledge[p.id];
  g.shortlist = g.shortlist.filter((x) => x !== p.id);
}

const SQ_A = ["Nusa", "Garuda", "Neon", "Midnight", "Rogue", "Static", "Crimson", "Kilat", "Phantom", "Vortex", "Lunar", "Iron", "Echo", "Zenith", "Ember", "Rift", "Nova", "Hollow", "Tempest", "Onyx", "Sakura", "Jade", "Aurora", "Frost"];
const SQ_B = ["Five", "Esports", "Gaming", "Squad", "Collective", "Wolves", "Ronin", "Raiders", "Club", "Union", "Pulse", "Unit", "Kings", "Syndicate"];

function squadsOf(players: Player[]) {
  const m = new Map<string, Player[]>();
  for (const p of players) if (p.oqTeam) { const a = m.get(p.oqTeam) ?? []; a.push(p); m.set(p.oqTeam, a); }
  return m;
}

/**
 * Monthly: unsigned prospects in every region team up for open qualifiers and Premier. Squads form,
 * fill, and break up; a squad's players get competitive maps each week. In the user's region the
 * month's open qualifier is reported, and its winners get noticed by scouts.
 */
export function openCircuitMonthly(g: GameState, rng: Rng) {
  for (const p of Object.values(g.players)) if (p.oqTeam && !isProspect(p)) p.oqTeam = undefined;
  for (const r of REGIONS) {
    const pool = Object.values(g.players).filter((p) => p.residency === r && isProspect(p) && ageOn(p.birth, g.date) <= 25);
    const squads = squadsOf(pool);
    for (const [, ms] of squads) if (ms.length < 3 || rng.chance(0.07)) for (const p of ms) { p.oqTeam = undefined; p.club = "Tanpa tim (Premier)"; }
    const live = squadsOf(pool);
    const looking = rng.shuffle(pool.filter((p) => !p.oqTeam && rng.chance(0.7)));
    const join = (p: Player, name: string) => { p.oqTeam = name; p.club = `${name} (open qualifier)`; };
    for (const [name, ms] of live) while (ms.length < 5 && looking.length) { const p = looking.pop()!; join(p, name); ms.push(p); }
    const taken = new Set([...live.keys(), ...Object.values(g.teams).map((t) => t.name)]);
    while (looking.length >= 3) {
      let name = "";
      for (let k = 0; k < 20 && (!name || taken.has(name)); k++) name = `${rng.pick(SQ_A)} ${rng.pick(SQ_B)}`;
      if (taken.has(name)) name = `${name} ${rng.int(2, 99)}`;
      taken.add(name);
      for (const p of looking.splice(0, 5)) join(p, name);
    }
    if (r !== g.region) continue;
    // this month's open qualifier in the user's region
    const field = [...squadsOf(pool)].filter(([, ms]) => ms.length >= 5);
    if (field.length < 4) continue;
    const score = (ms: Player[]) => ms.reduce((s, p) => s + computeCA(p), 0) / ms.length + rng.gauss(0, 6);
    const [win, ms] = field.map(([n, m]) => [n, m, score(m)] as const).sort((a, b) => b[2] - a[2])[0];
    for (const p of ms) {
      addXp(p, 4, LEVEL.challengers);
      g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 8, 0, 95);
      p.story = [...(p.story ?? []).slice(-3), `Juara open qualifier ${g.date.slice(0, 7)} bersama ${win}.`];
    }
    const best = [...ms].sort((a, b) => computeCA(b) - computeCA(a))[0];
    addMsg(g, { from: "Media", kind: "news", subject: `${win} juara open qualifier`, body: `${win} menang open qualifier bulan ini dari ${field.length} tim. Sorotan: ${best.handle}. Semua pemainnya belum punya kontrak pro.`, link: `/player/${best.id}` });
  }
}

/** Weekly: prospects on an open qualifier squad play some competitive maps. */
export function openCircuitWeekly(g: GameState) {
  for (const p of Object.values(g.players)) if (p.oqTeam && isProspect(p)) addXp(p, 2, LEVEL.challengers);
}

type Source = "premier" | "akademi" | "gc" | "convert";

/** Regen talent on the calibrated CA scale. STAR: share who can become VCT starters. Fitted so the world
 * keeps the age pyramid of the real database (about 35-45 players a year who can reach CA 150+; the old
 * intake had about 10, so VCT clubs kept the same people until they were 27). Prospects arrive GAP below
 * their ceiling: a star is around CA 138 at 17, clearly short of a VCT starter (~151). */
export const REGEN = { STAR: 0.24, STAR_PA: [163, 10], PA: [139, 9], GAP: [23, 7] } as const;

/**
 * New players for every region, on the scale of the calibrated database: real players aged 17-18 there
 * average CA 132, PA 151, but they are already signed; regens are unsigned, so they start lower.
 */
export function seasonRegens(g: GameState, rng: Rng, retired: Record<RegionId, number>) {
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  let made = 0;
  for (const r of REGIONS) {
    if (r !== g.region && !Object.values(g.teams).some((t) => t.region === r)) continue;
    // a steady yearly intake plus one for every pro who retired, so the world keeps its size
    const n = (r === g.region ? 34 : 24) + (retired[r] ?? 0);
    const aiTeams = Object.values(g.teams).filter((t) => !t.tier && t.region === r && t.id !== g.userTeamId);
    for (let i = 0; i < n; i++) {
      const src: Source = rng.weighted([["premier", 60], ["akademi", 15], ["gc", 10], ["convert", 15]] as [Source, number][]);
      const age = src === "convert" ? rng.int(19, 23) : rng.int(16, 18);
      const star = rng.chance(REGEN.STAR);
      const pa = Math.round(clamp(star ? rng.gauss(...REGEN.STAR_PA) : rng.gauss(...REGEN.PA), 118, 192));
      const ca = Math.round(clamp(pa - Math.max(6, rng.gauss(...REGEN.GAP)) - (18 - Math.min(age, 18)) * 2, 105, 148));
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
      p.regenSeason = g.season;
      g.players[p.id] = p;
      g.knowledge[p.id] = 0;
      made++;
    }
  }
  g.idCounter = gen.n;
  return made;
}

