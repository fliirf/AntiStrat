// The free staff market. The opening world has a few dozen free staff and nothing replaced them, so
// after a few seasons the market held almost no aim coaches, psychologists, GMs or scouts, and
// little a small club could afford. Each month new names enter (ex-players, tier-2 coaches,
// analysts from other games): enough of every role, at least half at a level a tier-2 club can
// hire. Free staff past 62 retire, and a crowded role loses its oldest names, so the save does not grow.
import { ageOn } from "./dates";
import type { Rng } from "./rng";
import type { GameState, RegionId, StaffRole } from "./types";
import { IdGen, makeStaff } from "./world";

/** Free staff wanted on the whole market, by role (about this many per region). */
const PER_REGION: Record<StaffRole, number> = {
  headCoach: 6, aimCoach: 4, tacticalCoach: 4, analyst: 5, performanceCoach: 3, psychologist: 3, scout: 4, gm: 3,
} as Record<StaffRole, number>;
const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
/** Reputation a tier-2 club can sign (transfers.ts canHire: club reputation / 70 + 30; a new org has 700). */
const AFFORDABLE = 40;

export function staffMarketTopUp(g: GameState, rng: Rng, maxPerRole = 3) {
  for (const s of Object.values(g.staff)) if (!s.teamId && ageOn(s.birth, g.date) > 62) delete g.staff[s.id];
  const free = Object.values(g.staff).filter((s) => !s.teamId);
  // people let go by folded or cost-cutting clubs pile up: past 1.5 times the wanted number the oldest leave
  // the scene (former players, whose names the user may know, stay)
  for (const [role, per] of Object.entries(PER_REGION) as [StaffRole, number][]) {
    const all = free.filter((s) => s.role === role && !s.name.includes('"')).sort((a, b) => a.birth.localeCompare(b.birth));
    for (const s of all.slice(0, Math.max(0, all.length - Math.round(per * REGIONS.length * 1.5)))) { delete g.staff[s.id]; free.splice(free.indexOf(s), 1); }
  }
  const gen = new IdGen(g.idCounter);
  for (const [role, per] of Object.entries(PER_REGION) as [StaffRole, number][]) {
    const want = per * REGIONS.length;
    const have = free.filter((s) => s.role === role);
    let addAll = Math.max(0, want - have.length);
    let addLow = Math.max(0, Math.ceil(want / 2) - have.filter((s) => s.reputation <= AFFORDABLE).length);
    for (let i = 0; i < Math.min(maxPerRole, Math.max(addAll, addLow)); i++) {
      const low = addLow > 0;
      const s = makeStaff(rng, gen, role, low ? rng.range(4, 8) : rng.range(8, 14), rng.pick(REGIONS), g.date);
      s.contractEnd = g.date;
      g.staff[s.id] = s;
      addLow--; addAll--;
    }
  }
  g.idCounter = gen.n;
}
