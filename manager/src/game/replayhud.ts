// What the replay's side panels show for each player at the start of a round: kills and deaths so
// far on the map, credits left after buying, the gun and shield bought. The round log keeps only the
// team's buy type and the kills, so the economy is replayed with the same rules the engine uses
// (sim.ts buy()): rewards for wins, loss streaks, kills and plants, a reset at the half and 5000 in
// overtime. Per-player numbers are an estimate consistent with what the team bought.
import { unpackKit } from "./roundeco";
import type { RoundLog } from "./types";

export interface HudLine { k: number; d: number; credits: number; weapon: string; wclass: "pistol" | "smg" | "shotgun" | "rifle" | "sniper"; shield: 0 | 25 | 50 }

const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };

const COST: Record<string, number> = { pistol: 500, eco: 300, bonus: 1500, force: 2300, full: 3900 };
const OP_AGENTS = new Set(["Jett", "Chamber", "Vyse"]);

function gun(buy: string, id: string, no: number, agent: string | undefined, opTaken: boolean): [string, HudLine["wclass"], 0 | 25 | 50] {
  const r = h(id + no) % 6;
  if (buy === "pistol") return [r < 3 ? "Classic" : r < 5 ? "Ghost" : "Frenzy", "pistol", r < 3 ? 25 : 0];
  if (buy === "eco") return [r < 2 ? "Sheriff" : r < 4 ? "Ghost" : "Classic", "pistol", 0];
  if (buy === "bonus") return [r < 2 ? "Judge" : r < 4 ? "Spectre" : "Bulldog", r < 2 ? "shotgun" : r < 4 ? "smg" : "rifle", 25];
  if (buy === "force") return [r < 2 ? "Spectre" : r < 4 ? "Bulldog" : "Marshal", r < 2 ? "smg" : r < 4 ? "rifle" : "sniper", 25];
  if (!opTaken && agent && OP_AGENTS.has(agent)) return ["Operator", "sniper", 50];
  return [r < 3 ? "Vandal" : "Phantom", "rifle", 50];
}

/** HUD lines for round `idx` (0-based) of a map: state after the buy phase. */
export function hudAt(rounds: RoundLog[], idx: number, lineups: [string[], string[]], agents: Record<string, string> = {}): Record<string, HudLine> {
  const ids = [...lineups[0], ...lineups[1]];
  const credits: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 800]));
  const kd: Record<string, [number, number]> = Object.fromEntries(ids.map((id) => [id, [0, 0]]));
  const streak = [0, 0];
  let out: Record<string, HudLine> = {};
  for (let i = 0; i <= Math.min(idx, rounds.length - 1); i++) {
    const r = rounds[i];
    if (r.no === 13) for (const id of ids) credits[id] = 800;
    if (r.no >= 25 && (r.no - 25) % 2 === 0) for (const id of ids) credits[id] = 5000;
    out = {};
    for (const t of [0, 1] as const) {
      let op = false;
      for (const id of lineups[t]) {
        const b = r.buys[t] ?? "eco";
        const [w, c, s] = gun(b, id, r.no, agents[id], op);
        if (w === "Operator") op = true;
        const spend = b === "full" && w === "Operator" ? 5700 : Math.min(credits[id], COST[b] ?? 0) + (b === "full" ? Math.min(400, Math.max(0, credits[id] - 3900)) : 0);
        const left = Math.max(0, credits[id] - spend);
        // rounds that carry the engine's own economy show it: only the exact gun of a tier is a guess
        const pk = r.kit?.[t * 5 + lineups[t].indexOf(id)];
        if (pk !== undefined) {
          const kit = unpackKit(pk);
          const [kw, kc] = kit.tier === 3 ? [w === "Operator" ? w : h(id + r.no) % 2 ? "Vandal" : "Phantom", w === "Operator" ? "sniper" as const : "rifle" as const] : gun(kit.tier === 2 ? "force" : r.buys[t] === "pistol" ? "pistol" : "eco", id, r.no, undefined, true);
          out[id] = { k: kd[id][0], d: kd[id][1], credits: kit.credits, weapon: kw, wclass: kc, shield: ([0, 25, 50] as const)[kit.armor] };
          credits[id] = kit.credits;
          continue;
        }
        out[id] = { k: kd[id][0], d: kd[id][1], credits: left, weapon: w, wclass: c, shield: s };
        credits[id] = left;
      }
    }
    if (i === idx) return out;
    // round result: kills, deaths, rewards
    const dead = new Set((r.feed ?? []).map(([, v]) => v));
    for (const id of ids) { kd[id][0] += r.kills[id] ?? 0; if (dead.has(id)) kd[id][1]++; credits[id] += (r.kills[id] ?? 0) * 200; }
    for (const t of [0, 1] as const) {
      const won = r.winner === t;
      streak[t] = won ? 0 : streak[t] + 1;
      const reward = won ? 3000 : 1900 + 500 * Math.min(2, streak[t] - 1);
      for (const id of lineups[t]) credits[id] = Math.min(9000, credits[id] + reward + (r.planted && r.attacker === t ? 300 : 0));
    }
  }
  return out;
}

/** Map score before round `idx`. */
export function scoreBefore(rounds: RoundLog[], idx: number): [number, number] {
  const s: [number, number] = [0, 0];
  for (let i = 0; i < idx && i < rounds.length; i++) s[rounds[i].winner]++;
  return s;
}
