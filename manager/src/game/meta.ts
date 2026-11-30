// Patch cycle (GDD "Meta & patch"): every three months a new patch buffs and nerfs a few agents.
// Agent strength feeds the effective attributes in sim.ts through the PATCH table, which is kept
// in sync with the save (g.patch) on load and on every patch change.
import { PATCH } from "./data/agents";
import { addMsg } from "./inbox";
import { rotateMapPool } from "./maps";
import { clamp, Rng } from "./rng";
import type { GameState } from "./types";

const BASE = { name: PATCH.name, strength: { ...PATCH.strength } as Record<string, number> };

export function syncPatch(g: GameState) {
  if (!g.patch) g.patch = { name: BASE.name, strength: { ...BASE.strength } };
  PATCH.name = g.patch.name;
  Object.assign(PATCH.strength, g.patch.strength);
}

export function patchMonthly(g: GameState, rng: Rng) {
  const m = Number(g.date.slice(5, 7));
  if (![1, 4, 7, 10].includes(m)) return;
  syncPatch(g);
  const p = g.patch!;
  const [maj, min] = p.name.replace("Patch ", "").split(".").map(Number);
  p.name = `Patch ${min >= 9 ? maj + 1 : maj}.${String(min >= 9 ? 0 : min + 3).padStart(2, "0")}`;
  const agents = Object.keys(p.strength);
  for (const a of agents) p.strength[a] = Math.round((1 + (p.strength[a] - 1) * 0.8) * 1000) / 1000;
  const pick = rng.shuffle([...agents]);
  const buffs = pick.slice(0, 3), nerfs = pick.slice(3, 6);
  for (const a of buffs) p.strength[a] = Math.round(clamp(p.strength[a] + rng.range(0.02, 0.05), 0.9, 1.1) * 1000) / 1000;
  for (const a of nerfs) p.strength[a] = Math.round(clamp(p.strength[a] - rng.range(0.02, 0.05), 0.9, 1.1) * 1000) / 1000;
  syncPatch(g);
  if (m === 7) rotateMapPool(g, rng);
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${p.name} dirilis`,
    body: `Buff: ${buffs.join(", ")}.\nNerf: ${nerfs.join(", ")}.\nAgent lain bergeser sedikit ke tengah. Cek komposisi di layar Strategi.`, link: "/tactics" });
}
