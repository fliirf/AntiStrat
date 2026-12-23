import { HOME_POOLS } from "./subregions";
// Starting a career below the VCT: take over a tier-2 club of the real database, or found a new
// organisation. The club plays its Challengers league (real fixtures), the third-party circuit and
// the Opens (circuit.ts, opens.ts); a place in the VCT has to be won through the Opens.
import { addMsg } from "./inbox";
import { fillTier3 } from "./freeagents";
import { clamp, type Rng } from "./rng";
import { defaultTactics } from "./tactics";
import { IdGen, makeStaff } from "./world";
import type { GameState, OwnerTarget, RegionId, Team } from "./types";

export interface NewOrg { name: string; short: string; colors: [string, string]; homePool?: string }

export function ownerTargetsTier2(): OwnerTarget[] {
  return [
    { key: "t2playoff", label: "Masuk Qualifier Playoffs Opens (8 besar subregion)", level: "wajib", status: "berjalan" },
    { key: "vct", label: "Lolos ke event VCT lewat Opens (Kickoff atau Cup)", level: "bonus", status: "berjalan" },
    { key: "profit", label: "Jangan rugi lebih dari $100rb", level: "wajib", status: "berjalan" },
  ];
}

/** A new organisation: no history, a small budget, a gaming house it rents. */
export function foundUserOrg(g: GameState, rng: Rng, region: RegionId, o: NewOrg, country?: string): Team {
  const id = `org-user-${Date.now().toString(36)}`;
  const t: Team = {
    id, name: o.name.trim().slice(0, 32), short: o.short.trim().toUpperCase().slice(0, 4) || "NEW", region, colors: o.colors,
    reputation: 700, partner: false, balance: 250000, fans: 1500, facilities: 1, playerIds: [], starters: [], staffIds: [],
    tactics: defaultTactics([]), aiStyle: "pengembang", champPoints: 0, tier: 2, founded: g.date,
    ...(country ? { country } : {}),
    ...(o.homePool && HOME_POOLS[region].includes(o.homePool) ? { homePool: o.homePool } : {}),
  } as Team;
  g.teams[t.id] = t;
  void rng;
  return t;
}

/** A head coach (the club's first) if the club has none. */
export function ensureCoach(g: GameState, rng: Rng, t: Team) {
  if (t.staffIds.some((id) => g.staff[id]?.role === "headCoach")) return;
  const free = Object.values(g.staff).filter((s) => s.role === "headCoach" && !s.teamId).sort((a, b) => a.reputation - b.reputation);
  let s = free[Math.floor(free.length / 3)];
  if (!s) {
    const gen = new IdGen(g.idCounter);
    s = makeStaff(rng, gen, "headCoach", clamp(rng.range(7, 10), 6, 12), t.region, g.date);
    g.idCounter = gen.n;
    g.staff[s.id] = s;
  }
  s.teamId = t.id; s.joined = g.date; s.contractEnd = `${Number(g.date.slice(0, 4)) + 1}-11-30`;
  t.staffIds.push(s.id);
}

/** Switch a new game to a tier-2 career. */
export function startTier2(g: GameState, rng: Rng, t: Team) {
  g.userTeamId = t.id;
  g.saveName = `${g.manager.name} · ${t.name}`;
  fillTier3(g, rng, t, 6, true);
  if (!t.starters.length) t.starters = t.playerIds.slice(0, 5);
  ensureCoach(g, rng, t);
  g.owner.targets = ownerTargetsTier2();
  g.owner.trust = 65;
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: "Jalan panjang ke VCT",
    body: `${t.name} main di tier 2. Jalurnya: liga Challengers (Jan-Apr dan Mei-Jul), cup pihak ketiga sepanjang tahun untuk hadiah dan nama, dan Opens: Open Qualifier di offseason untuk kursi Kickoff, Open Playoffs seminggu sebelum tiap Cup. Backer kita menutup sekitar separuh gaji; sisanya harus dari hadiah. Jaga keuangan.`, link: "/challengers" });
}
