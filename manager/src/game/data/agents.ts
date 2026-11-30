import type { AgentClass } from "../types";

// Agent roster and active map pool. Kept as plain data so a patch file can replace it later
// (GDD "Meta dan patch": agent strength multiplier 0.85-1.15 per patch).
export const AGENTS: Record<AgentClass, string[]> = {
  duelist: ["Jett", "Raze", "Reyna", "Phoenix", "Yoru", "Neon", "Iso", "Waylay"],
  initiator: ["Sova", "Breach", "Skye", "KAY/O", "Fade", "Gekko", "Tejo"],
  controller: ["Brimstone", "Viper", "Omen", "Astra", "Harbor", "Clove"],
  sentinel: ["Killjoy", "Cypher", "Sage", "Chamber", "Deadlock", "Vyse", "Veto"],
};

export const ALL_AGENTS = Object.values(AGENTS).flat();

export function agentClass(agent: string): AgentClass {
  for (const [cls, list] of Object.entries(AGENTS)) if (list.includes(agent)) return cls as AgentClass;
  return "duelist";
}

// Patch strength multipliers (1.0 = neutral). Placeholder values for the opening patch.
export const PATCH = {
  name: "Patch 12.00",
  strength: {
    Jett: 1.02, Raze: 1.04, Neon: 1.0, Waylay: 1.03, Yoru: 0.97, Reyna: 0.95, Phoenix: 0.96, Iso: 0.97,
    Sova: 1.03, Fade: 1.03, Breach: 0.99, Skye: 0.98, "KAY/O": 1.0, Gekko: 1.01, Tejo: 1.04,
    Omen: 1.04, Viper: 1.02, Astra: 0.98, Harbor: 0.96, Brimstone: 0.99, Clove: 1.0,
    Killjoy: 1.0, Cypher: 1.03, Vyse: 1.03, Sage: 0.95, Chamber: 0.96, Deadlock: 0.96, Veto: 1.0,
  } as Record<string, number>,
};

/** Active competitive pool (seven maps). Riot rotates it; see maps.ts. Mutated in place on load and rotation. */
export const DEFAULT_MAP_POOL = ["ascent", "bind", "breeze", "corrode", "haven", "lotus", "pearl"];
export const MAP_POOL: string[] = [...DEFAULT_MAP_POOL];

/** Every map with real proficiency data (the active pool above is a subset). */
export const ALL_MAPS = ["abyss", "ascent", "bind", "breeze", "corrode", "fracture", "haven", "icebox", "lotus", "pearl", "split", "summit", "sunset"];

export const MAP_NAMES: Record<string, string> = {
  abyss: "Abyss", ascent: "Ascent", bind: "Bind", breeze: "Breeze", corrode: "Corrode", fracture: "Fracture",
  haven: "Haven", icebox: "Icebox", lotus: "Lotus", pearl: "Pearl", split: "Split", summit: "Summit", sunset: "Sunset",
};

// Default composition template per map: one slot per class, the fifth slot flexes.
export const MAP_COMP_HINT: Record<string, string[]> = {
  ascent: ["Jett", "Sova", "Omen", "Killjoy", "KAY/O"],
  bind: ["Raze", "Fade", "Brimstone", "Cypher", "Gekko"],
  breeze: ["Jett", "Sova", "Viper", "Cypher", "KAY/O"],
  corrode: ["Waylay", "Fade", "Omen", "Vyse", "Tejo"],
  haven: ["Jett", "Sova", "Omen", "Killjoy", "Breach"],
  lotus: ["Raze", "Fade", "Omen", "Vyse", "Gekko"],
  pearl: ["Neon", "Fade", "Astra", "Killjoy", "Tejo"],
  abyss: ["Jett", "Sova", "Astra", "Cypher", "Gekko"],
  fracture: ["Raze", "Breach", "Brimstone", "Cypher", "Fade"],
  icebox: ["Jett", "Sova", "Viper", "Killjoy", "Gekko"],
  split: ["Raze", "Skye", "Omen", "Cypher", "Viper"],
  sunset: ["Raze", "Gekko", "Omen", "Cypher", "Breach"],
  summit: ["Jett", "Sova", "Omen", "Killjoy", "Tejo"],
};
