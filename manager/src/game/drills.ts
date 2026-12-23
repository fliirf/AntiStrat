// Drilling round cards (gameplan.ts): playbook sessions and strategy scrims repeat the cards the
// manager picked. Every card drifts back towards its untrained level week by week, so there is always something to keep up.
import { MAP_POOL } from "./data/agents";
import { APPROACHES, CARD_KEYS, drillCards, isAtkCard, masteryOf, planOf, SETUPS, sitesOf, type AtkCall, type CardKey, type DefCall } from "./gameplan";
import type { GameState, RoundLog, SessionKind, Team } from "./types";

export const MAX_DRILL = 3;
/** What an undrilled team knows of a card; a neglected card never drops below it. */
const natural = (t: Team, k: CardKey) => masteryOf({ ...t, tactics: { ...t.tactics, mastery: undefined } }, k);
const mine = (g: GameState) => g.teams[g.userTeamId];
const chosen = (g: GameState) => (g.daily?.drill ?? []).filter((k) => CARD_KEYS.includes(k));

/** The least practised attack and defence card among the main cards of the three best maps. */
export function suggestDrill(g: GameState): CardKey[] {
  const t = mine(g), maps = t.tactics.mapPriority.filter((m) => (MAP_POOL as readonly string[]).includes(m)).slice(0, 3);
  const low = (ks: CardKey[]) => [...new Set(ks)].sort((a, b) => masteryOf(t, a) - masteryOf(t, b))[0];
  return [low(maps.map((m) => planOf(t, m).atk.approach)), low(maps.map((m) => planOf(t, m).def.setup))].filter(Boolean);
}

/** A training day: playbook repeats the cards, utility practice helps a little. */
export function drillDay(g: GameState, slots: SessionKind[], k: number) {
  const reps = slots.filter((s) => s === "playbook").length * 2.6 + slots.filter((s) => s === "utility").length * 1;
  if (!reps) return;
  const cards = chosen(g);
  drillCards(mine(g), cards.length ? cards : CARD_KEYS, (reps * k * 1.6) / (cards.length ? Math.max(2, cards.length) : 3.7));
}

/** Weekly: every card fades towards its untrained level, so a card stays sharp (about 85 to 90) only while it is drilled. */
export function fadeCards(g: GameState) {
  const t = mine(g);
  for (const k of CARD_KEYS) {
    const v = masteryOf(t, k), floor = natural(t, k);
    if (v > floor) (t.tactics.mastery ??= {})[k] = Math.max(floor, Math.round((v - Math.max(0.2, (v - floor) * 0.06)) * 10) / 10);
  }
}

/** Calls for the next scrim round when the team is practising: the drilled cards in about half the rounds. */
export function scrimCalls(g: GameState, map: string, rand: () => number): { atk?: AtkCall; def?: DefCall } {
  const cards = chosen(g), one = <T,>(l: T[]) => l[Math.floor(rand() * l.length)];
  const atk = one(cards.filter(isAtkCard)), def = one(cards.filter((k) => !isAtkCard(k))) as DefCall["setup"] | undefined;
  return { ...(atk && rand() < 0.55 ? { atk: { approach: atk, site: one(sitesOf(map)) } } : {}), ...(def && rand() < 0.55 ? { def: { setup: def, ...(def === "stack" ? { stackSite: one(sitesOf(map)) } : {}) } } : {}) };
}

/** After a practice map: the played cards improve, and how each drilled card did. */
export function scrimCards(g: GameState, rounds: RoundLog[], gain: number): string {
  const t = mine(g), cards = chosen(g), out: string[] = [];
  for (const k of cards) {
    const played = rounds.filter((r) => r.plan?.[r.attacker === 0 ? 0 : 1] === k);
    if (!played.length) continue;
    drillCards(t, [k], Math.min(2.2, played.length * 0.22) * gain);
    out.push(`${(isAtkCard(k) ? APPROACHES[k] : SETUPS[k]).label} menang ${played.filter((r) => r.winner === 0).length} dari ${played.length} round`);
  }
  return out.length ? ` ${out.join(", ")}.` : "";
}
