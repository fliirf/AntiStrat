// Tier-3 squads and the unsigned market around the user's club.
// A club that starts without a full roster (a new organisation, or a club whose real 2027 roster has
// open seats) does not get known players handed to it: the open seats go to generated tier-3 players
// from its home sub-region, on one-year deals. Better players are on the market instead: free agents,
// academy graduates, and the youth and campus sides, all listed on the free agent screen.
import { ageOn } from "./dates";
import { COUNTRIES, TALENT_MAP } from "./data/countries";
import { balancedFive } from "./lineup";
import { caFromDesign, computeCA, marketValue, wageDemand } from "./player";
import { clamp, type Rng } from "./rng";
import { countryHome, isHomeResident, isImport, teamHome, wageMarket } from "./subregions";
import { defaultTactics } from "./tactics";
import { minWage, refillStarters } from "./transfers";
import type { AgentClass, GameState, Player, Team, TeamRole } from "./types";
import { IdGen, makePlayer, pairKey } from "./world";

/** Tier-3 ability on the design scale: about CA 118, level with the weakest tier-2 clubs. */
const T3 = { mean: 80, sd: 7, min: 66, max: 94 };
const LOCAL_POOL = { tier3: 10, academy: 8, tier2: 6 };

export type Level = "vct" | "t2" | "t3";
export const LEVEL_LABEL: Record<Level, string> = { vct: "Level VCT", t2: "Level tier 2", t3: "Level tier 3" };
export const levelOf = (p: Player): Level => { const ca = computeCA(p); return ca >= 150 ? "vct" : ca >= 126 ? "t2" : "t3"; };

/** A nationality from the club's home sub-region (only countries the name generator knows). */
function homeNat(rng: Rng, t: Team): string {
  const weights = new Map(TALENT_MAP[t.region]);
  const pool = Object.keys(COUNTRIES).filter((c) => COUNTRIES[c].region === t.region && COUNTRIES[c].first.length && COUNTRIES[c].last.length
    && countryHome(c, t.region) === teamHome(t));
  return pool.length ? rng.weighted(pool.map((c) => [c, weights.get(c) ?? 0.02] as [string, number])) : rng.weighted(TALENT_MAP[t.region]);
}

const usedHandles = (g: GameState) => new Set(Object.values(g.players).map((p) => p.handle));

/** Fill a club's open seats with generated tier-3 players. Returns the new players. `lineup` also sets
 * the five and the tactics from scratch (a new career); stand-ins during a season leave the user's own. */
export function fillTier3(g: GameState, rng: Rng, t: Team, target = 6, lineup = false): Player[] {
  const gen = new IdGen(g.idCounter), used = usedHandles(g), out: Player[] = [];
  const squad = () => t.playerIds.map((id) => g.players[id]);
  const mk = wageMarket(t);
  while (t.playerIds.length < target) {
    // one of each class first, then whatever comes; somebody has to call
    const missing = (["controller", "duelist", "initiator", "sentinel"] as AgentClass[]).filter((c) => !squad().some((p) => p.cls === c));
    const cls = missing[0] ?? rng.pick(["duelist", "initiator", "sentinel"] as AgentClass[]);
    const role: TeamRole | undefined = cls !== "duelist" && !squad().some((p) => p.primaryRole === "igl") ? "igl" : undefined;
    const ca = clamp(rng.gauss(T3.mean, T3.sd), T3.min, T3.max);
    const age = rng.int(18, 23);
    const p = makePlayer(rng, gen, used, { region: t.region, nationality: homeNat(rng, t), ca: caFromDesign(ca), age, tier: t.tier ? "challengers" : "tier1",
      cls, role, pa: caFromDesign(clamp(rng.gauss(age <= 20 ? 112 : 98, 14), ca + 3, 165)), date: g.date });
    p.story = [`Main di sirkuit komunitas dan Premier ${COUNTRIES[p.nationality].name}.`, `Kontrak pro pertamanya bersama ${t.name}.`];
    p.teamId = t.id;
    p.contract = { teamId: t.id, wage: Math.max(minWage(t), wageDemand(p, g.date, t.reputation, mk)), start: g.date, end: `${g.season}-11-30`, buyout: 0 };
    p.contract!.buyout = marketValue(p, g.date) * 2;
    for (const id of t.playerIds) g.chemistry[pairKey(p.id, id)] = 35;
    g.players[p.id] = p;
    g.knowledge[p.id] = 100;
    t.playerIds.push(p.id);
    out.push(p);
  }
  g.idCounter = gen.n;
  if (!lineup) refillStarters(g, t);
  else if (out.length) {
    const order = [...t.starters, ...squad().filter((p) => !t.starters.includes(p.id)).sort((a, b) => computeCA(b) - computeCA(a)).map((p) => p.id)];
    t.starters = balancedFive(squad(), order);
    t.tactics = { ...defaultTactics(t.starters.map((id) => g.players[id])), sliders: t.tactics.sliders };
  }
  return out;
}

/** Players without a club (or on a youth or campus side) in the user's region are looking for one: enough is known to judge them roughly. */
export function publicKnowledge(g: GameState, p: Player): number {
  const t = g.teams[g.userTeamId];
  return !t || p.residency !== t.region ? 0 : isHomeResident(p, t) ? 30 : 20;
}

/** Once per save: generated free agents from the user's home sub-region, from tier 2 down to academy leavers. */
export function seedFreeAgents(g: GameState, rng: Rng) {
  const t = g.teams[g.userTeamId];
  if (g.freePool || !t) return;
  g.freePool = true;
  const gen = new IdGen(g.idCounter), used = usedHandles(g);
  const clubs = Object.values(g.teams).filter((x) => x.region === t.region && x.id !== t.id && !x.youth && !x.defunct && !x.academyOf);
  const add = (n: number, ca: () => number, age: () => number, pa: (ca: number) => number, story: () => [string, string]) => {
    for (let i = 0; i < n; i++) {
      const c = ca();
      const p = makePlayer(rng, gen, used, { region: t.region, nationality: homeNat(rng, t), ca: caFromDesign(c), pa: caFromDesign(pa(c)), age: age(), tier: "challengers", date: g.date });
      const [club, line] = story();
      p.club = club; p.story = [line];
      g.players[p.id] = p;
    }
  };
  add(LOCAL_POOL.tier3, () => clamp(rng.gauss(T3.mean + 4, T3.sd), T3.min, 98), () => rng.int(18, 24), (c) => clamp(rng.gauss(102, 14), c + 2, 165),
    () => ["Agen bebas (tier 3)", "Kontraknya dengan tim tier 3 habis; mencari klub baru."]);
  add(LOCAL_POOL.academy, () => clamp(rng.gauss(84, 7), 66, 104), () => rng.int(16, 19), (c) => clamp(rng.gauss(124, 17), c + 8, 190),
    () => { const n = clubs.length ? rng.pick(clubs).name : "lokal"; return [`Agen bebas (lulusan akademi ${n})`, `Lulus dari akademi ${n} tanpa kontrak tim utama.`]; });
  add(LOCAL_POOL.tier2, () => clamp(rng.gauss(104, 7), 92, 122), () => rng.int(20, 26), (c) => clamp(rng.gauss(114, 12), c, 170),
    () => ["Agen bebas (eks tier 2)", "Dilepas klub tier 2 setelah perombakan roster."]);
  g.idCounter = gen.n;
  g.knowledge ??= {};
  for (const p of [...freeAgents(g), ...Object.values(g.players).filter((x) => onYouthSide(g, x))]) g.knowledge[p.id] = Math.max(g.knowledge[p.id] ?? 0, publicKnowledge(g, p));
}

/** Everyone without a club who can be signed. */
export const freeAgents = (g: GameState) => Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && !p.inactiveUntil && !p.loan);

/** On a youth or campus side: no professional contract, so free to leave for a club. */
export const onYouthSide = (g: GameState, p: Player) => !!p.teamId && !!g.teams[p.teamId]?.youth;

const isAiAcademy = (g: GameState, t: Team) => t.id !== g.userTeamId && t.academyOf !== g.userTeamId && !t.youth && (!!t.academyOf || /\bAcadem(y|ia|ie)\b/i.test(t.name));

/** Players at other clubs' academies and at the youth and campus sides. */
export const academyMarket = (g: GameState) => Object.values(g.players).filter((p) => {
  const t = p.teamId ? g.teams[p.teamId] : null;
  return !!t && !t.defunct && !p.loan && !p.academyOf && (!!t.youth || isAiAcademy(g, t)) && ageOn(p.birth, g.date) <= 23;
});

export const isLocal = (g: GameState, p: Player) => !isImport(g, p, g.teams[g.userTeamId]);
