// Tier 2: Challengers leagues per subregion (two splits a year), Ascension per region, and
// promotion/relegation with the VCT league. Matches are resolved with a light model (team strength
// + noise) because there are a couple of hundred clubs; players still get Challengers match
// experience, so tier 2 is a real development path (loans, regens who make it, promoted clubs).
// Real VCT partner teams cannot be relegated; the weakest non-partner league team goes down when an
// Ascension winner comes up.
import { setTarget } from "./owner";
import { COUNTRIES, REGION_NAMES } from "./data/countries";
import { addXp, LEVEL, recordSeries } from "./growth";
import { recordResult } from "./history";
import { addMsg, ledger } from "./inbox";
import { computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import type { ChLeague, ChRow, ChSeries, GameState, RegionId, Team } from "./types";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
const MAX_TEAMS = 10;
const SPLIT_POINTS = [4, 3, 2, 2];
const SPLIT_PRIZE = [40000, 20000, 10000, 10000];

/** Season dates. Split 1 Jan-Mar, Split 2 May-Jun, Ascension late Aug-Sep. */
export function chDates(y: number) {
  const weeks = (start: string, n: number) => Array.from({ length: n }, (_, i) => {
    const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7 * i); return d.toISOString().slice(0, 10);
  });
  return {
    split1: weeks(`${y}-01-22`, 9), split1Sf: `${y}-03-26`, split1F: `${y}-04-02`,
    split2: weeks(`${y}-05-07`, 9), split2Sf: `${y}-07-09`, split2F: `${y}-07-16`,
    ascQf: `${y}-08-27`, ascSf: `${y}-09-03`, ascF: `${y}-09-10`,
  };
}

const emptyRow = (): ChRow => ({ w: 0, l: 0, mw: 0, ml: 0 });
const tier2 = (g: GameState) => Object.values(g.teams).filter((t) => t.tier === 2 && !t.youth);

/** Academy sides play Challengers but can never be promoted (Riot rule: an organisation has one
 * team in the VCT league; academies are also barred from the promotion path). */
export const isAcademyTeam = (t: Team | undefined) => !!t && (!!t.academyOf || !!t.youth || /\bAcadem(y|ia|ie)\b/i.test(t.name));
/** An academy side Riot let into the Opens as a separate team (Art. 17 exception, academy.ts). */
export const opensException = (g: GameState, t: Team) => !!t.opensExcUntil && !t.youth && g.date <= t.opensExcUntil;

function roundRobin(ids: string[]): [string, string][][] {
  const t = [...ids];
  if (t.length % 2) t.push("BYE");
  const n = t.length, rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a !== "BYE" && b !== "BYE") pairs.push([a, b]); }
    rounds.push(pairs);
    t.splice(1, 0, t.pop()!);
  }
  return rounds;
}

/** League groups: subregion, with big subregions split by country (Indonesia, Philippines, ...). */
function leagueGroups(g: GameState) {
  const out = new Map<string, { region: RegionId; name: string; teams: Team[] }>();
  for (const r of REGIONS) {
    const ts = tier2(g).filter((t) => t.region === r);
    const bySub = new Map<string, Team[]>();
    for (const t of ts) { const k = t.subregion && t.subregion !== REGION_NAMES[r] ? t.subregion : `${REGION_NAMES[r]} Open`; bySub.set(k, [...(bySub.get(k) ?? []), t]); }
    for (const [sub, list] of bySub) {
      let rest = list;
      if (list.length > 12) {
        const byC = new Map<string, Team[]>();
        for (const t of list) if (t.country) byC.set(t.country, [...(byC.get(t.country) ?? []), t]);
        for (const [cc, cl] of byC) if (cl.length >= 6) {
          out.set(`${r}:${cc}`, { region: r, name: COUNTRIES[cc]?.name ?? cc, teams: cl });
          rest = rest.filter((t) => !cl.includes(t));
        }
      }
      if (rest.length >= 4) out.set(`${r}:${sub}`, { region: r, name: sub, teams: rest });
    }
  }
  return [...out.entries()];
}

/** Build this season's Challengers (idempotent). */
export function ensureChallengers(g: GameState) {
  if (g.challengers?.season === g.season) return;
  const d = chDates(g.season);
  const leagues: ChLeague[] = [];
  for (const [id, grp] of leagueGroups(g)) {
    // the user's academy side always gets a place (it replaces the lowest-reputation club)
    const mine = (t: Team) => Number(t.id === g.userTeamId) * 2 + Number(t.academyOf === g.userTeamId);
    const sorted = [...grp.teams].sort((a, b) => mine(b) - mine(a) || b.reputation - a.reputation);
    const teams = sorted.slice(0, MAX_TEAMS).map((t) => t.id);
    const series: ChSeries[] = [];
    // VCT 2027 has no Challengers league: tier 2 is the Opens (opens.ts) and the third-party circuit
    if (g.ruleset !== "2027") for (const [split, dates] of [[1, d.split1], [2, d.split2]] as const) {
      roundRobin(teams).forEach((pairs, wi) => { for (const [a, b] of pairs) series.push({ a, b, date: dates[wi], round: `Split ${split} · Pekan ${wi + 1}` }); });
    }
    leagues.push({ id, region: grp.region, name: grp.name, teams, split: 1, tables: [{}, {}], series, champions: [], points: {} });
    for (const t of teams) { leagues[leagues.length - 1].tables[0][t] = emptyRow(); leagues[leagues.length - 1].tables[1][t] = emptyRow(); }
  }
  g.challengers = { season: g.season, leagues, ascension: {}, history: g.challengers?.history ?? [] };
  userFixtures(g);
}

/** A tier-2 career: the user's Challengers league matches are real fixtures, played like any other. */
export function userFixtures(g: GameState) {
  const u = g.teams[g.userTeamId];
  if (!u || u.tier !== 2 || !g.challengers) return;
  for (const lg of g.challengers.leagues) {
    if (!lg.teams.includes(u.id)) continue;
    for (const s of lg.series) {
      if (s.fx || s.winner || (s.a !== u.id && s.b !== u.id) || s.date <= g.date) continue;
      const id = `fx-${lg.id}-${s.date}-${s.a}`.replace(/[^\w-]/g, "");
      if (!g.fixtures.some((f) => f.id === id)) g.fixtures.push({ id, compId: `ch-${lg.id}`, round: s.round, date: s.date, home: s.a, away: s.b, bestOf: s.round.endsWith("Final") ? 5 : 3 });
      s.fx = id;
    }
  }
}

/** Copy the result of a played user fixture into its series (and the table for league weeks). */
function syncUserSeries(g: GameState, lg: ChLeague) {
  for (const s of lg.series) {
    if (!s.fx || s.winner) continue;
    const f = g.fixtures.find((x) => x.id === s.fx);
    if (!f?.result) continue;
    s.winner = f.result.winner;
    s.score = f.home === s.a ? f.result.score : [f.result.score[1], f.result.score[0]];
    if (s.round.includes("Pekan")) tableAdd(lg, s);
  }
}

function tableAdd(lg: ChLeague, s: ChSeries) {
  const tab = lg.tables[s.round.startsWith("Split 2") ? 1 : 0];
  tab[s.a] ??= emptyRow(); tab[s.b] ??= emptyRow();
  const [x, y] = s.score!;
  tab[s.a].mw += x; tab[s.a].ml += y; tab[s.b].mw += y; tab[s.b].ml += x;
  if (s.winner === s.a) { tab[s.a].w++; tab[s.b].l++; } else { tab[s.b].w++; tab[s.a].l++; }
}

/** A playoff series: the user's is a fixture played today, everyone else's is resolved now. */
function playoffSeries(g: GameState, rng: Rng, lg: ChLeague, s: ChSeries, bestOf: number) {
  if (s.a === g.userTeamId || s.b === g.userTeamId) {
    const id = `fx-${lg.id}-${s.date}-${s.round}`.replace(/[^\w-]/g, "");
    g.fixtures.push({ id, compId: `ch-${lg.id}`, round: s.round, date: s.date, home: s.a, away: s.b, bestOf });
    s.fx = id;
  } else play(g, rng, s, bestOf);
  lg.series.push(s);
}

function strength(g: GameState, t: Team) {
  const cas = t.playerIds.map((id) => g.players[id]).filter((p) => p && !(p.injuryUntil && p.injuryUntil > g.date)).map(computeCA).sort((a, b) => b - a).slice(0, 5);
  return cas.length ? cas.reduce((s, x) => s + x, 0) / 5 : 60;
}

/** Set by advance.ts: plays a user's tier-2 series with the full match engine (Opens, cups). */
let userSeriesHook: ((g: GameState, rng: Rng, s: ChSeries, bestOf: number, label: string) => void) | null = null;
export const setUserSeriesHook = (fn: typeof userSeriesHook) => { userSeriesHook = fn; };
let seriesLabel = "";
/** Name of the event the next series belong to (for the user's match record). */
export const setSeriesLabel = (l: string) => { seriesLabel = l; };

/** Light Bo3 (Bo5 for finals) between two tier-2 clubs. */
export function play(g: GameState, rng: Rng, s: ChSeries, bestOf = 3) {
  if (userSeriesHook && (s.a === g.userTeamId || s.b === g.userTeamId) && g.teams[s.a] && g.teams[s.b]) { userSeriesHook(g, rng, s, bestOf, seriesLabel); return; }
  const A = g.teams[s.a], B = g.teams[s.b];
  if (!A || !B) { s.winner = A ? s.a : s.b; s.score = [A ? 2 : 0, A ? 0 : 2]; return; }
  const p = 1 / (1 + Math.exp(-(strength(g, A) - strength(g, B)) / 9));
  const need = Math.ceil(bestOf / 2);
  let a = 0, b = 0;
  while (a < need && b < need) { if (rng.chance(clamp(p + rng.gauss(0, 0.05), 0.05, 0.95))) a++; else b++; }
  s.score = [a, b]; s.winner = a > b ? s.a : s.b;
  for (const [t, won, maps] of [[A, a > b, a + b], [B, b > a, a + b]] as const) {
    for (const id of t.starters) { const pl = g.players[id]; if (!pl) continue; addXp(pl, maps, LEVEL.challengers); recordSeries(pl, won); }
  }
}

const rank = (tab: Record<string, ChRow>) => Object.entries(tab).sort((x, y) => y[1].w - x[1].w || (y[1].mw - y[1].ml) - (x[1].mw - x[1].ml)).map(([id]) => id);

/** Daily: play today's Challengers matches, run split playoffs and Ascension. */
export function challengersDaily(g: GameState, rng: Rng) {
  ensureChallengers(g);
  if (g.ruleset === "2027") {
    // a save from before: its league weeks are dropped (tier 2 is the Opens and the circuit now)
    if (g.challengers!.leagues.some((l) => l.series.length)) {
      for (const l of g.challengers!.leagues) l.series = [];
      g.fixtures = g.fixtures.filter((f) => !(f.compId.startsWith("ch-") && !f.result));
    }
    return;
  }
  const ch = g.challengers!;
  const d = chDates(g.season);
  for (const lg of ch.leagues) {
    syncUserSeries(g, lg);
    for (const s of lg.series) {
      if (s.date !== g.date || s.winner || s.fx) continue;
      const final = s.round.endsWith("Final");
      play(g, rng, s, final ? 5 : 3);
      if (s.round.includes("Pekan")) tableAdd(lg, s);
    }
    // playoffs: top four, semifinal 1v4 2v3, final
    for (const [split, sf, f] of [[0, d.split1Sf, d.split1F], [1, d.split2Sf, d.split2F]] as const) {
      const tag = `Split ${split + 1}`;
      if (g.date === sf && !lg.series.some((s) => s.round === `${tag} · Semifinal`)) {
        const top = rank(lg.tables[split]).slice(0, 4);
        if (top.length === 4) {
          for (const [a, b] of [[top[0], top[3]], [top[1], top[2]]]) playoffSeries(g, rng, lg, { a, b, date: sf, round: `${tag} · Semifinal` }, 3);
          if (top.includes(g.userTeamId)) for (const tg of g.owner.targets) if (tg.key === "t2playoff" && tg.status === "berjalan") setTarget(g, tg, "tercapai");
        }
      }
      if (g.date === f && !lg.series.some((s) => s.round === `${tag} · Final`)) {
        const semis = lg.series.filter((s) => s.round === `${tag} · Semifinal`);
        if (semis.length === 2 && semis.every((x) => x.winner)) playoffSeries(g, rng, lg, { a: semis[0].winner!, b: semis[1].winner!, date: f, round: `${tag} · Final` }, 5);
      }
      const fin = lg.series.find((s) => s.round === `${tag} · Final` && s.winner);
      if (fin && !lg.champions[split]) {
        const semis = lg.series.filter((s) => s.round === `${tag} · Semifinal`);
        {
          const s = fin;
          lg.champions[split] = s.winner;
          const loser = s.winner === s.a ? s.b : s.a;
          const order = [s.winner!, loser, ...semis.map((x) => (x.winner === x.a ? x.b : x.a))];
          order.forEach((id, i) => {
            lg.points[id] = (lg.points[id] ?? 0) + SPLIT_POINTS[i];
            const t = g.teams[id];
            if (!t) return;
            t.balance += SPLIT_PRIZE[i];
            if (t.id === g.userTeamId) ledger(g, "Hadiah turnamen", SPLIT_PRIZE[i], `Challengers ${lg.name} ${tag}`);
          });
          recordResult(g, { season: g.season, compId: `ch-${lg.id}-s${split + 1}`, name: `Challengers ${lg.name} ${g.season} ${tag}`, short: `Challengers ${tag}`, kind: "challengers", region: lg.region },
            order, (_id, i) => ["Juara", "Runner-up", "Semifinal", "Semifinal"][i]);
          lg.split = 2;
          if (lg.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${g.teams[s.winner!]?.name} juara Challengers ${lg.name} ${tag}`,
            body: `${g.teams[s.winner!]?.name} mengalahkan ${g.teams[loser]?.name} ${Math.max(...s.score!)}-${Math.min(...s.score!)} di final. Poin Ascension bertambah.`, link: "/challengers" });
        }
      }
    }
  }
  // VCT 2027 has no Ascension: tier-2 clubs reach the league through the Opens (opens.ts)
  ascensionDaily(g, rng, d);
}

function ascensionDaily(g: GameState, rng: Rng, d: ReturnType<typeof chDates>) {
  const ch = g.challengers!;
  for (const r of REGIONS) {
    const lgs = ch.leagues.filter((l) => l.region === r);
    if (!lgs.length) continue;
    if (g.date === d.ascQf && !ch.ascension[r]) {
      // each league's best team by points, then the best remaining by points, up to eight
      const pts = (l: ChLeague, id: string) => (l.points[id] ?? 0) * 100 + (l.tables[0][id]?.w ?? 0) + (l.tables[1][id]?.w ?? 0);
      const eligible = (id: string) => !isAcademyTeam(g.teams[id]);
      const best = lgs.map((l) => [...l.teams].filter(eligible).sort((a, b) => pts(l, b) - pts(l, a))[0]).filter(Boolean);
      const rest = lgs.flatMap((l) => l.teams.filter((id) => eligible(id) && !best.includes(id)).map((id) => ({ id, p: pts(l, id) }))).sort((a, b) => b.p - a.p).map((x) => x.id);
      const teams = [...best.sort((a, b) => strength(g, g.teams[b]) - strength(g, g.teams[a])), ...rest].slice(0, 8);
      const series: ChSeries[] = [];
      if (teams.length >= 2) {
        const n = teams.length >= 8 ? 8 : teams.length >= 4 ? 4 : 2;
        const seeded = teams.slice(0, n);
        const round = n === 8 ? "Perempat final" : n === 4 ? "Semifinal" : "Final";
        const date = n === 8 ? d.ascQf : n === 4 ? d.ascSf : d.ascF;
        for (let i = 0; i < n / 2; i++) { const s: ChSeries = { a: seeded[i], b: seeded[n - 1 - i], date, round }; series.push(s); }
      }
      const via: Record<string, string> = {};
      for (const id of teams) {
        const l = lgs.find((x) => x.teams.includes(id));
        via[id] = l ? `${best.includes(id) ? "Terbaik" : "Poin"} ${l.name} (${l.points[id] ?? 0} poin)` : "-";
      }
      ch.ascension[r] = { teams, series, via };
      if (r === g.region && teams.length) addMsg(g, { from: "Riot Games", kind: "riot", subject: `Ascension ${REGION_NAMES[r]} ${g.season} dimulai`,
        body: `${teams.length} tim tier 2 berebut satu tiket ke liga VCT: ${teams.map((id) => g.teams[id]?.name).join(", ")}.`, link: "/challengers" });
    }
    const asc = ch.ascension[r];
    if (!asc) continue;
    for (const s of asc.series) if (s.date === g.date && !s.winner) play(g, rng, s, s.round === "Final" ? 5 : 3);
    for (const [from, to, date] of [["Perempat final", "Semifinal", d.ascSf], ["Semifinal", "Final", d.ascF]] as const) {
      const prev = asc.series.filter((s) => s.round === from);
      if (g.date !== date || !prev.length || prev.some((s) => !s.winner) || asc.series.some((s) => s.round === to)) continue;
      for (let i = 0; i < prev.length / 2; i++) asc.series.push({ a: prev[i].winner!, b: prev[prev.length - 1 - i].winner!, date, round: to });
      for (const s of asc.series) if (s.round === to && !s.winner) play(g, rng, s, to === "Final" ? 5 : 3);
    }
    const fin = asc.series.find((s) => s.round === "Final" && s.winner);
    if (fin && !asc.champion) {
      asc.champion = fin.winner;
      if (g.teams[fin.winner!]) g.teams[fin.winner!].balance += 150000;
      const runner = fin.winner === fin.a ? fin.b : fin.a;
      const semis = asc.series.filter((x) => x.round === "Semifinal" && x.winner).map((x) => (x.winner === x.a ? x.b : x.a));
      const qfs = asc.series.filter((x) => x.round === "Perempat final" && x.winner).map((x) => (x.winner === x.a ? x.b : x.a));
      recordResult(g, { season: g.season, compId: `ascension-${r}`, name: `Ascension ${REGION_NAMES[r]} ${g.season}`, short: "Ascension", kind: "ascension", region: r },
        [fin.winner!, runner, ...semis, ...qfs], (_id, i) => (i === 0 ? "Juara" : i === 1 ? "Runner-up" : i < 4 ? "3-4" : "5-8"));
      ch.promoted = { ...(ch.promoted ?? {}), [r]: fin.winner };
      addMsg(g, { from: "Riot Games", kind: "riot", important: r === g.region, subject: `${g.teams[fin.winner!]?.name} juara Ascension ${REGION_NAMES[r]}`,
        body: `${g.teams[fin.winner!]?.name} promosi ke liga VCT ${REGION_NAMES[r]} musim ${g.season + 1}. Tim non-partner terlemah di liga akan turun ke Challengers.`, link: "/challengers/ascension" });
    }
  }
}

/**
 * Season rollover (before next season's leagues are built): Ascension winners join the VCT league;
 * the weakest non-partner league team of that region drops to tier 2. The user's own team is never
 * relegated in this version (the career would need a tier-2 mode first).
 */
export function promoteRelegate(g: GameState) {
  const ch = g.challengers;
  if (!ch?.promoted) return;
  for (const r of REGIONS) {
    const upId = ch.promoted[r];
    const up = upId ? g.teams[upId] : undefined;
    if (!up || !up.tier || isAcademyTeam(up)) continue;
    const league = Object.values(g.teams).filter((t) => !t.tier && t.region === r);
    const down = league.filter((t) => !t.partner && t.id !== g.userTeamId).sort((a, b) => a.champPoints - b.champPoints || a.reputation - b.reputation)[0];
    if (!down && league.length >= 12) continue;
    delete up.tier;
    up.reputation = Math.max(up.reputation, 3000);
    for (const id of up.playerIds) { const p = g.players[id]; if (p) p.tier = "tier1"; }
    let line = `${g.season}: ${up.name} naik ke VCT ${REGION_NAMES[r]}`;
    if (down) {
      down.tier = 2;
      for (const id of down.playerIds) { const p = g.players[id]; if (p) p.tier = "challengers"; }
      line += `, ${down.name} turun ke Challengers`;
      if (r === g.region) addMsg(g, { from: "Riot Games", kind: "riot", subject: `${down.name} terdegradasi`, body: `${down.name} turun ke Challengers setelah ${up.name} juara Ascension.` });
    }
    ch.history = [line + ".", ...(ch.history ?? [])].slice(0, 20);
  }
  ch.promoted = undefined;
}

export const leagueRank = (lg: ChLeague, split: 0 | 1) => rank(lg.tables[split]);
