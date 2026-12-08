// Season calendar. Two rulesets:
// - "2026" (fictional world, older saves): Kickoff, Masters, Stage 1, Masters, Stage 2, Champions,
//   with fixed 12-team leagues.
// - "2027" (real world, Riot's VCT 2027): Open Qualifier -> Kickoff (partners + Open Qualifier teams)
//   -> Masters Seoul -> Cup 1 -> Masters Valencia -> Cup 2 -> Champions Austin. A Cup's field is only
//   known a week before it starts: the top eight of the previous event plus four Open Playoffs
//   qualifiers (opens.ts), so the Cup's bracket is seeded then.
// Kickoff is a 12-team triple-elimination bracket (upper, middle and lower bracket winners go to
// Masters). A 2027 Cup is a 12-team double-elimination bracket, top four seeds skip the first round
// (Riot's 2027 format article; brackets.ts CUP12). 2026 Stages use two groups of six with single
// round robin (Bo3) and a four-team playoff (Bo3 semifinals, Bo5 final).
import { REGION_NAMES } from "./data/countries";
import type { Competition, Fixture, RegionId } from "./types";
import type { Rng } from "./rng";
import { KICKOFF_DAYS } from "./brackets";

interface StageDef {
  id: string; name: string; short: string; weeks: string[]; sf: string; final: string;
  lock: [string, string]; prize: number[]; points: number[];
}

export type Ruleset = "2026" | "2027";

/** VCT 2027 Cup prize money and Championship Points by final placing (12 places). */
export const CUP_PRIZE = [150000, 75000, 40000, 30000, 20000, 20000, 12000, 12000, 8000, 8000, 8000, 8000];
export const CUP_POINTS = [4, 3, 2, 1, 1, 1];

function stageDefs(y: number, ruleset: Ruleset = "2026"): StageDef[] {
  if (ruleset === "2027") return [
    { id: `kickoff-${y}`, name: `VCT ${y} Kickoff`, short: "Kickoff",
      weeks: [`${y}-01-14`], sf: `${y}-02-01`, final: `${y}-02-05`, lock: [`${y}-01-29`, `${y}-02-05`],
      prize: [100000, 50000, 25000, 25000], points: [3, 2, 1, 1] },
    { id: `stage1-${y}`, name: `VCT ${y} Cup 1`, short: "Cup 1",
      weeks: [`${y}-04-29`, `${y}-05-02`, `${y}-05-06`, `${y}-05-09`, `${y}-05-13`],
      sf: `${y}-05-20`, final: `${y}-05-23`, lock: [`${y}-05-09`, `${y}-05-23`],
      prize: [150000, 75000, 35000, 35000], points: [4, 3, 2, 2] },
    { id: `stage2-${y}`, name: `VCT ${y} Cup 2`, short: "Cup 2",
      weeks: [`${y}-08-05`, `${y}-08-08`, `${y}-08-12`, `${y}-08-15`, `${y}-08-19`],
      sf: `${y}-08-26`, final: `${y}-08-29`, lock: [`${y}-08-15`, `${y}-08-29`],
      prize: [150000, 75000, 35000, 35000], points: [4, 3, 2, 2] },
  ];
  return [
    { id: `kickoff-${y}`, name: `VCT ${y} Kickoff`, short: "Kickoff",
      weeks: [`${y}-01-14`, `${y}-01-17`, `${y}-01-21`, `${y}-01-24`, `${y}-01-28`],
      sf: `${y}-02-01`, final: `${y}-02-05`, lock: [`${y}-01-29`, `${y}-02-05`],
      prize: [100000, 50000, 25000, 25000], points: [3, 2, 1, 1] },
    { id: `stage1-${y}`, name: `VCT ${y} Stage 1`, short: "Stage 1",
      weeks: [`${y}-03-20`, `${y}-03-27`, `${y}-04-03`, `${y}-04-10`, `${y}-04-17`],
      sf: `${y}-04-26`, final: `${y}-05-03`, lock: [`${y}-04-20`, `${y}-05-03`],
      prize: [150000, 75000, 35000, 35000], points: [4, 3, 2, 2] },
    { id: `stage2-${y}`, name: `VCT ${y} Stage 2`, short: "Stage 2",
      weeks: [`${y}-07-10`, `${y}-07-17`, `${y}-07-24`, `${y}-07-31`, `${y}-08-07`],
      sf: `${y}-08-16`, final: `${y}-08-23`, lock: [`${y}-08-10`, `${y}-08-23`],
      prize: [150000, 75000, 35000, 35000], points: [4, 3, 2, 2] },
  ];
}

/** Circle-method single round robin: returns rounds of [home, away] pairs. */
export function roundRobin(ids: string[]): [string, string][][] {
  const t = [...ids];
  if (t.length % 2) t.push("BYE");
  const n = t.length, rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a !== "BYE" && b !== "BYE") pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    t.splice(1, 0, t.pop()!);
  }
  return rounds;
}

/** One league's season. For the user's region it also adds the three international events; the
 * other regions' leagues get an id prefix ("emea-kickoff-2027") and are simulated in the background. */
/** Cup draw date: a week before the first group day (Open Playoffs end then). */
export const cupDrawDate = (c: Competition) => { const d = new Date(`${c.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10); };

/** Draw a stage / Cup's two groups (snake by seed order) and return its group fixtures. */
export function drawGroups(c: Competition, order: string[], rng: Rng, weeks: string[]): Fixture[] {
  const pots: string[][] = [];
  for (let i = 0; i < order.length; i += 2) pots.push(rng.shuffle(order.slice(i, i + 2)));
  const A: string[] = [], B: string[] = [];
  pots.forEach((pot, i) => { (i % 2 ? B : A).push(pot[0]); if (pot[1]) (i % 2 ? A : B).push(pot[1]); });
  c.groups = { A, B };
  const out: Fixture[] = [];
  let fx = 0;
  for (const [g, ids] of [["A", A], ["B", B]] as const) {
    roundRobin(ids).forEach((pairs, wi) => {
      for (const [h, a] of pairs) out.push({ id: `${c.id}-${++fx}`, compId: c.id, round: `Grup ${g} · Pekan ${wi + 1}`, group: g, date: weeks[wi], home: h, away: a, bestOf: 3 });
    });
  }
  return out;
}

/** Group-stage dates of a stage / Cup (five match days). */
export function stageWeeks(c: Competition): string[] {
  const y = Number(c.id.slice(-4));
  const def = stageDefs(y, c.short.startsWith("Cup") ? "2027" : "2026").find((d) => c.id.endsWith(d.id));
  return def?.weeks ?? [];
}

export function buildSeason(year: number, teamIds: string[], rng: Rng, seedOrder?: string[], o: { region?: RegionId; events?: boolean; ruleset?: Ruleset } = {}) {
  const comps: Competition[] = [];
  const fixtures: Fixture[] = [];
  let fx = 0;
  const order = seedOrder ?? teamIds;
  const pre = o.region ? `${o.region}-` : "";
  const ruleset = o.ruleset ?? "2026";
  for (const st0 of stageDefs(year, ruleset)) {
    const st = { ...st0, id: pre + st0.id, name: o.region ? st0.name.replace("VCT", `VCT ${REGION_NAMES[o.region]}`) : st0.name };
    if (st0.short === "Kickoff") {
      const end = new Date(`${st.weeks[0]}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + KICKOFF_DAYS);
      comps.push({ id: st.id, name: st.name, short: st.short, kind: "league", start: st.weeks[0], end: end.toISOString().slice(0, 10),
        format: "triple", seeds: [...order], rosterLock: st.lock, prize: [100000, 60000, 40000, 25000, 20000, 15000, 10000, 10000, 5000, 5000, 5000, 5000],
        champPoints: [3, 2, 1], status: "upcoming", ...(o.region ? { region: o.region } : {}) });
      continue;
    }
    if (ruleset === "2027") {
      // Cup: the field is decided by the previous event and the Open Playoffs (opens.ts)
      comps.push({ id: st.id, name: st.name, short: st.short, kind: "league", start: st.weeks[0], end: st.final,
        format: "cup", pending: true, rosterLock: st.lock, playoff: { sf: st.sf, final: st.final }, prize: CUP_PRIZE,
        champPoints: CUP_POINTS, status: "upcoming", ...(o.region ? { region: o.region } : {}) });
      continue;
    }
    // snake draw by seed order so both groups are balanced, with a little shuffle inside pots
    const pots: string[][] = [];
    for (let i = 0; i < order.length; i += 2) pots.push(rng.shuffle(order.slice(i, i + 2)));
    const A: string[] = [], B: string[] = [];
    pots.forEach((pot, i) => { (i % 2 ? B : A).push(pot[0]); (i % 2 ? A : B).push(pot[1]); });
    comps.push({ id: st.id, name: st.name, short: st.short, kind: "league", start: st.weeks[0], end: st.final,
      groups: { A, B }, rosterLock: st.lock, playoff: { sf: st.sf, final: st.final }, prize: st.prize,
      champPoints: st.points, status: "upcoming", ...(o.region ? { region: o.region } : {}) });
    for (const [g, ids] of [["A", A], ["B", B]] as const) {
      roundRobin(ids).forEach((pairs, wi) => {
        for (const [h, a] of pairs) {
          fixtures.push({ id: `${st.id}-${++fx}`, compId: st.id, round: `Grup ${g} · Pekan ${wi + 1}`, group: g,
            date: st.weeks[wi], home: h, away: a, bestOf: 3 });
        }
      });
    }
  }
  if (o.events === false) return { comps, fixtures };
  if (ruleset === "2027") comps.push(
    { id: `masters1-${year}`, name: `Masters ${year}`, short: "Masters 1", kind: "event", format: "double",
      start: `${year}-02-20`, end: `${year}-03-07`, status: "upcoming", prize: [350000, 175000, 100000, 60000, 40000, 40000, 25000, 25000],
      champPoints: [7, 5, 4, 3, 2, 2, 1, 1] },
    { id: `masters2-${year}`, name: `Masters ${year}`, short: "Masters 2", kind: "event", format: "double",
      start: `${year}-06-05`, end: `${year}-06-20`, status: "upcoming", prize: [350000, 175000, 100000, 60000, 40000, 40000, 25000, 25000],
      champPoints: [7, 5, 4, 3, 2, 2, 1, 1] },
    { id: `champions-${year}`, name: `VCT Champions ${year}`, short: "Champions", kind: "event", format: "double",
      start: `${year}-09-16`, end: `${year}-10-10`, status: "upcoming", rosterLock: [`${year}-08-30`, `${year}-10-10`],
      prize: [1000000, 500000, 250000, 150000, 80000, 80000, 50000, 50000], champPoints: [] },
  );
  else comps.push(
    { id: `masters1-${year}`, name: `Masters Santiago ${year}`, short: "Masters 1", kind: "event", format: "double",
      start: `${year}-02-20`, end: `${year}-03-08`, status: "upcoming", prize: [350000, 175000, 100000, 60000, 40000, 40000, 25000, 25000],
      champPoints: [7, 5, 4, 3, 2, 2, 1, 1] },
    { id: `masters2-${year}`, name: `Masters London ${year}`, short: "Masters 2", kind: "event", format: "double",
      start: `${year}-06-07`, end: `${year}-06-22`, status: "upcoming", prize: [350000, 175000, 100000, 60000, 40000, 40000, 25000, 25000],
      champPoints: [7, 5, 4, 3, 2, 2, 1, 1] },
    { id: `champions-${year}`, name: `VCT Champions ${year}`, short: "Champions", kind: "event", format: "double",
      start: `${year}-09-18`, end: `${year}-10-12`, status: "upcoming", rosterLock: [`${year}-08-24`, `${year}-10-12`],
      prize: [1000000, 500000, 250000, 150000, 80000, 80000, 50000, 50000], champPoints: [] },
  );
  comps.sort((a, b) => a.start.localeCompare(b.start));
  return { comps, fixtures };
}

export const seasonEnd = (year: number) => `${year}-10-31`;

export function isRosterLocked(comps: Competition[], date: string): Competition | undefined {
  return comps.find((c) => c.rosterLock && date >= c.rosterLock[0] && date <= c.rosterLock[1]);
}
