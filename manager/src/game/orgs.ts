// Organisations come and go. Tier 2 clubs run on thin money: wages against sponsors and prize money,
// and every offseason some of them fold (debt, no roster, bad results) while new organisations pick
// up the best open-qualifier squads or a group of free agents. VCT clubs deep in debt get an owner
// restructure instead of disappearing (partners are bound to their Riot contract).
import { isAcademyTeam } from "./challengers";
import { REGION_NAMES } from "./data/countries";
import { ageOn } from "./dates";
import { addMsg, newId } from "./inbox";
import { computeCA, marketValue } from "./player";
import { clamp, type Rng } from "./rng";
import { defaultTactics } from "./tactics";
import { releasePlayer, signPlayer } from "./transfers";
import type { GameState, Player, RegionId, Team } from "./types";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
/** Real tier 2 is much bigger than the database; a region tops up toward this many clubs. */
const MIN_CLUBS: Record<RegionId, number> = { americas: 50, emea: 70, pacific: 95, china: 24 };

const wageBill = (g: GameState, t: Team) => t.playerIds.reduce((s, id) => s + (g.players[id]?.contract?.wage ?? 0), 0);
const isUserSide = (g: GameState, t: Team) => t.id === g.userTeamId || t.academyOf === g.userTeamId;
export const activeTier2 = (g: GameState) => Object.values(g.teams).filter((t) => t.tier === 2);

/** Monthly money for tier-2 clubs: wages out; local sponsors, streaming and the org's backers in. */
export function tier2Monthly(g: GameState, rng: Rng) {
  for (const t of activeTier2(g)) {
    if (isUserSide(g, t)) continue;
    const wages = wageBill(g, t) / 12;
    // sponsors and backers cover most of the wages, not all: a top brand about breaks even, a small
    // one needs prize money from the official path and the third-party circuit (circuit.ts)
    const cover = 0.64 + clamp((t.reputation - 800) / 1500, 0, 1) * 0.4 + rng.gauss(0, 0.05);
    // +3.2k: streaming/content and small LAN appearance fees replace the old Challengers league prizes
    t.balance += Math.round(wages * cover - wages + 3200);
  }
}

function disband(g: GameState, t: Team, why: string) {
  for (const id of [...t.playerIds]) { const p = g.players[id]; if (p) releasePlayer(g, p, false); }
  t.tier = 3;
  t.defunct = g.date;
  t.starters = [];
  const line = `${g.season}: ${t.name} (${REGION_NAMES[t.region]}) bubar: ${why}.`;
  if (g.challengers) g.challengers.history = [line, ...(g.challengers.history ?? [])].slice(0, 30);
  if (t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} bubar`, body: `${t.name} menghentikan divisi VALORANT: ${why}. Para pemainnya kini berstatus bebas transfer.`, link: `/team/${t.id}` });
}

/** VCT 2027: Riot ended academy rosters (one active roster per organisation). Existing academy sides
 * fold and their players become free agents; the user's academy carries on as a youth programme. */
export function endAcademyRosters(g: GameState): number {
  if (g.world !== "asli" || g.ruleset !== "2027") return 0;
  let n = 0;
  for (const t of Object.values(g.teams)) {
    if (t.defunct || !isAcademyTeam(t) || t.academyOf === g.userTeamId || t.id === g.userTeamId) continue;
    disband(g, t, "Riot menghapus roster akademi mulai VCT 2027");
    n++;
  }
  return n;
}

const initials = (name: string) => {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w.map((x) => x[0]).join("") : name.slice(0, 3)).toUpperCase().slice(0, 4);
};

const ORG_A = ["Vanta", "Kairos", "Solace", "Ardent", "Helix", "Monolith", "Cinder", "Arcadia", "Halcyon", "Sable", "Verve", "Obsidian", "Tidal", "Quartz", "Paragon", "Nimbus", "Atlas", "Orbit"];
const ORG_B = ["Esports", "Gaming", "Club", "Collective", "Esports Club", "GG", "Project"];
const PALETTE: [string, string][] = [["#e63946", "#1d3557"], ["#2a9d8f", "#264653"], ["#f4a261", "#2b2d42"], ["#8338ec", "#ffbe0b"], ["#06d6a0", "#073b4c"], ["#ef476f", "#118ab2"], ["#fb8500", "#023047"], ["#3a86ff", "#ff006e"]];

/** A new tier-2 club from a squad of players. */
function foundOrg(g: GameState, rng: Rng, region: RegionId, squad: Player[], name: string) {
  const taken = new Set(Object.values(g.teams).map((t) => t.name));
  if (taken.has(name)) name = `${name} ${rng.pick(["Esports", "GC", "Club"])}`;
  const nat = new Map<string, number>();
  for (const p of squad) nat.set(p.nationality, (nat.get(p.nationality) ?? 0) + 1);
  const country = [...nat.entries()].sort((a, b) => b[1] - a[1])[0][0];
  // join the subregional league its compatriots play in
  const peers = activeTier2(g).filter((t) => t.region === region && t.country === country && t.subregion);
  const subregion = peers.length ? peers[0].subregion : undefined;
  const avg = squad.reduce((s, p) => s + computeCA(p), 0) / squad.length;
  const t: Team = {
    id: newId(g, "t_new"), name, short: initials(name), region, colors: rng.pick(PALETTE), reputation: Math.round(clamp(700 + (avg - 90) * 12, 700, 1400)),
    partner: false, balance: rng.int(80, 260) * 1000, fans: rng.int(3, 25) * 1000, facilities: 1, playerIds: [], starters: [], staffIds: [],
    tactics: defaultTactics([]), aiStyle: rng.pick(["agresif", "hemat", "pengembang"] as const), champPoints: 0, country, tier: 2, founded: g.date,
    ...(subregion ? { subregion } : {}),
  } as Team;
  g.teams[t.id] = t;
  for (const p of squad) {
    p.oqTeam = undefined;
    const mv = marketValue(p, g.date);
    signPlayer(g, rng, p, t, 0, { wage: Math.max(12000, Math.round(mv * 0.12 / 1000) * 1000), years: rng.int(1, 2), signingBonus: 0, buyout: mv * 2, starter: false, streaming: false });
  }
  t.tactics = defaultTactics(t.starters.map((id) => g.players[id]));
  return t;
}

/**
 * Offseason (after promotion and relegation, before the new Challengers season is drawn):
 * tier-2 clubs fold, VCT clubs in deep debt are restructured, new organisations are founded.
 */
export function seasonChurn(g: GameState, rng: Rng) {
  const folded: Record<RegionId, number> = { americas: 0, emea: 0, pacific: 0, china: 0 };
  const lastTables = new Map<string, number>();
  for (const lg of g.challengers?.leagues ?? []) {
    const n = lg.teams.length;
    const wins = (id: string) => (lg.tables[0][id]?.w ?? 0) + (lg.tables[1][id]?.w ?? 0);
    [...lg.teams].sort((a, b) => wins(a) - wins(b)).forEach((id, i) => lastTables.set(id, i / Math.max(1, n - 1))); // 0 = bottom
  }
  for (const t of activeTier2(g)) {
    if (isUserSide(g, t)) continue;
    const wb = wageBill(g, t);
    let risk = 0.02;
    const why: string[] = [];
    if (t.balance < -0.35 * Math.max(wb, 100000)) { risk += 0.45; why.push("kehabisan dana"); }
    if (t.playerIds.length < 3) { risk += 0.35; why.push("roster bubar"); }
    const rank = lastTables.get(t.id);
    if (rank !== undefined && rank < 0.2) { risk += 0.06; why.push("hasil buruk"); }
    if (t.reputation < 900) risk += 0.03;
    if (t.academyOf) risk *= 0.3; // parent clubs keep their academies alive
    if (rng.chance(clamp(risk, 0, 0.85))) { disband(g, t, why[0] ?? "sponsor utama mundur"); folded[t.region]++; }
  }
  for (const t of Object.values(g.teams)) {
    if (t.tier || t.id === g.userTeamId || t.balance > -600000) continue;
    t.balance = rng.int(50, 200) * 1000;
    t.reputation = clamp(t.reputation - 400, 500, 10000);
    if (t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} direstrukturisasi`, body: `Utang ${t.name} menumpuk. Pemilik menyuntik dana baru dengan syarat pemotongan biaya besar-besaran.`, link: `/team/${t.id}` });
  }
  for (const r of REGIONS) {
    const have = activeTier2(g).filter((t) => t.region === r).length;
    const want = Math.max(folded[r] + rng.int(0, 2), MIN_CLUBS[r] - have > 0 ? Math.min(6, MIN_CLUBS[r] - have) : 0);
    const free = Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && !p.inactiveUntil && !p.loan && p.residency === r && ageOn(p.birth, g.date) >= 17);
    // the open-qualifier squads with five players, strongest first
    const bySquad = new Map<string, Player[]>();
    for (const p of free) if (p.oqTeam) bySquad.set(p.oqTeam, [...(bySquad.get(p.oqTeam) ?? []), p]);
    const squads = [...bySquad.entries()].filter(([, ms]) => ms.length >= 5)
      .sort((a, b) => b[1].reduce((s, p) => s + computeCA(p), 0) - a[1].reduce((s, p) => s + computeCA(p), 0));
    const made: string[] = [];
    for (let i = 0; i < want; i++) {
      let t: Team;
      // a squad whose players were already taken by another new org no longer counts
      while (squads.length && squads[0][1].filter((p) => !p.teamId).length < 5) squads.shift();
      if (squads.length && rng.chance(0.7)) {
        const [name, ms] = squads.shift()!;
        t = foundOrg(g, rng, r, ms.filter((p) => !p.teamId).slice(0, 5), name);
        made.push(`${t.name} (skuad open qualifier)`);
      } else {
        const pool = free.filter((p) => !p.teamId).sort((a, b) => computeCA(b) - computeCA(a));
        if (pool.length < 5) break;
        // a new org builds around released pros plus hungry Premier players
        const pick = [...pool.slice(0, 2), ...rng.shuffle(pool.slice(2, 25)).slice(0, 3)];
        t = foundOrg(g, rng, r, pick, `${rng.pick(ORG_A)} ${rng.pick(ORG_B)}`);
        made.push(t.name);
      }
    }
    if (made.length && r === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${made.length} organisasi baru masuk scene ${REGION_NAMES[r]}`,
      body: `Organisasi baru untuk musim ${g.season}: ${made.join(", ")}. Mereka mulai di Challengers.`, link: "/challengers" });
    if (made.length && g.challengers) g.challengers.history = [`${g.season}: organisasi baru di ${REGION_NAMES[r]}: ${made.join(", ")}.`, ...(g.challengers.history ?? [])].slice(0, 30);
  }
}
