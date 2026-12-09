// Calibration targets from the real database (realdb.json `s`, see scripts/build_realdb.py).
//
// The numbers are already pooled the way the user asked for ratings (attributes.py): Champions 2.0 >
// Masters 1.6 > VCT league 1.0 > Challengers 0.35 > qualifiers 0.25, newer seasons count more,
// Challengers/qualifier numbers are lowered onto the VCT-league scale, and domestic numbers carry each
// region's strength (half from its players' drop on the international stage, half from its teams'
// Masters/Champions placements). Here they are shrunk toward the mean of the player's level and class
// so a 300-round sample is not trusted like a 5,000-round one, and tier-1 players with little VCT play
// are pulled toward a lower-table level until VCT numbers back them up (same rule as attributes.py).
import DB from "../../src/game/data/realdb.json";
import { leagueOffsets, teamLeagueDelta } from "./leagues";

export interface Target {
  id: string; handle: string; team: string; tier: 1 | 2; cls: string; n: number; vct: number;
  kpr: number; dpr: number; kd: number; apr: number; fkpr: number; fdpr: number; open: number; fkw: number;
  kast: number; acs: number; adr: number; cl: number; rating: number;
}

const PRIOR_ROUNDS = 500;
const PRIOR_CLUTCHES = 40;
const PROVEN_ROUNDS = 1500;
const VCT_PROVEN_FOR_TIER1 = 1000;
const UNPROVEN_PULL = 0.45;
const UNPROVEN_Q = 0.35;

type S = (number | null)[];
interface DbP { id: string; h: string; tm: string; cls: string; sh: string | null; s: S | null }
interface DbT { id: string; t: number }
const db = DB as unknown as { players: DbP[]; teams: DbT[] };

const RATE = ["kpr", "dpr", "apr", "fkpr", "fdpr", "kast", "acs", "adr", "rating"] as const;
type Raw = Record<(typeof RATE)[number], number> & { clw: number; clp: number; n: number; vct: number };

function raw(s: S): Raw | null {
  const [rating, acs, kast, kpr, dpr, , fkpr, fdpr, apr, adr, clw, clp, n, vct] = s;
  if (!kpr || !dpr || !n || rating == null) return null;
  return { rating, acs: acs ?? 200, kast: kast ?? 71, kpr, dpr, fkpr: fkpr ?? 0.1, fdpr: fdpr ?? 0.1, apr: apr ?? 0.28, adr: adr ?? 135,
    clw: clw ?? 0, clp: clp ?? 0, n, vct: vct ?? 0 };
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
function quantile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
}

export function buildTargets(): Map<string, Target> {
  const tierOf = new Map(db.teams.map((t) => [t.id, t.t]));
  const offs = leagueOffsets();
  const rows: { p: DbP; r: Raw; tier: 1 | 2; cls: string }[] = [];
  for (const p of db.players) {
    if (!p.s) continue;
    const r = raw(p.s);
    if (!r) continue;
    const tier = tierOf.get(p.tm) === 1 || r.vct >= VCT_PROVEN_FOR_TIER1 ? 1 : 2;
    const cls = ["duelist", "initiator", "controller", "sentinel"].includes(p.cls) ? p.cls : p.sh ?? "initiator";
    // Challengers league strength (leagues.ts) on the domestic, non-VCT part of the sample, along the
    // same stat direction as the Challengers->VCT offset (rating -0.14 = kpr -0.06, dpr +0.04, ...)
    if (tier === 2) {
      const d = teamLeagueDelta(p.tm, offs) * (1 - Math.min(1, r.vct / r.n)), k = d / 0.14;
      r.rating += d; r.kpr += 0.06 * k; r.dpr -= 0.04 * k; r.acs += 15 * k; r.kast += 4 * k; r.adr += 13 * k; r.fkpr += 0.01 * k; r.fdpr -= 0.005 * k;
    }
    rows.push({ p, r, tier, cls });
  }
  // priors per (level, class), like attributes.py
  const prior = new Map<string, Raw>();
  for (const tier of [1, 2]) for (const cls of ["duelist", "initiator", "controller", "sentinel"]) {
    let g = rows.filter((x) => x.tier === tier && x.cls === cls);
    if (g.length < 8) g = rows.filter((x) => x.tier === tier);
    const m = {} as Raw;
    for (const k of RATE) m[k] = mean(g.map((x) => x.r[k]));
    m.clw = mean(g.map((x) => x.r.clw)); m.clp = mean(g.map((x) => x.r.clp));
    prior.set(`${tier}:${cls}`, m);
  }
  const clRate = rows.reduce((s, x) => s + x.r.clw, 0) / Math.max(1, rows.reduce((s, x) => s + x.r.clp, 0));
  const shrunk = rows.map(({ p, r, tier, cls }) => {
    const pr = prior.get(`${tier}:${cls}`)!;
    const w = r.n / (r.n + PRIOR_ROUNDS);
    const v = {} as Record<(typeof RATE)[number], number>;
    for (const k of RATE) v[k] = w * r[k] + (1 - w) * pr[k];
    const cl = (r.clw + PRIOR_CLUTCHES * clRate) / (r.clp + PRIOR_CLUTCHES);
    return { p, r, tier, cls, v, cl };
  });
  // unproven tier-1 players: pull K/D toward the lower part of the tier-1 table
  const t1kd = shrunk.filter((x) => x.tier === 1).map((x) => x.v.kpr / x.v.dpr);
  const lowKd = quantile(t1kd, UNPROVEN_Q);
  const out = new Map<string, Target>();
  for (const { p, r, tier, cls, v, cl } of shrunk) {
    let kd = v.kpr / v.dpr;
    if (tier === 1) {
      const pull = UNPROVEN_PULL * (1 - Math.min(1, r.vct / PROVEN_ROUNDS));
      kd = (1 - pull) * kd + pull * Math.min(kd, lowKd);
    }
    // keep the player's duel volume (kpr + dpr), move the split to the target K/D
    const vol = v.kpr + v.dpr;
    const kpr = (vol * kd) / (1 + kd), dpr = vol / (1 + kd);
    const open = v.fkpr + v.fdpr;
    out.set(p.id, { id: p.id, handle: p.h, team: p.tm, tier, cls, n: r.n, vct: r.vct, kpr, dpr, kd, apr: v.apr, fkpr: v.fkpr, fdpr: v.fdpr, open,
      fkw: v.fkpr / Math.max(1e-6, open), kast: v.kast, acs: v.acs, adr: v.adr, cl, rating: v.rating });
  }
  return out;
}
