import { AGENTS, ALL_AGENTS, MAP_COMP_HINT, MAP_POOL } from "./data/agents";
import type { Player, SessionKind, SliderKey, Tactics } from "./types";

export const SLIDERS: { key: SliderKey; label: string; lo: string; hi: string; help: string }[] = [
  { key: "tempo", label: "Tempo attack", lo: "Sangat lambat", hi: "Sangat cepat", help: "Cepat = utility lawan belum siap; lambat = info lebih lengkap" },
  { key: "agresiDefense", label: "Agresi defense", lo: "Pasif", hi: "Ambil info awal", help: "Duel di luar site vs risiko kehilangan pemain sebelum eksekusi" },
  { key: "utilityUse", label: "Pemakaian utility", lo: "Hemat", hi: "Habiskan di awal", help: "Utility untuk retake/post-plant vs kekuatan eksekusi" },
  { key: "info", label: "Prioritas info", lo: "Rendah", hi: "Tinggi", help: "Waktu recon dan default sebelum memilih site" },
  { key: "rotasi", label: "Rotasi", lo: "Sabar", hi: "Cepat bereaksi", help: "Rentan fake vs rentan kalah jumlah di site" },
  { key: "jarakTrade", label: "Jarak trade", lo: "Rapat", hi: "Lebar", help: "Peluang trade vs risiko kena satu utility bersama" },
  { key: "lurk", label: "Pemakaian lurk", lo: "0 pemain", hi: "2 pemain", help: "Tekanan flank dan info vs kekuatan eksekusi" },
  { key: "ekonomi", label: "Disiplin ekonomi", lo: "Sering force", hi: "Sering save", help: "Ambang kredit untuk force buy" },
  { key: "operator", label: "Operator", lo: "Tidak dipakai", hi: "Andalan", help: "Siapa membeli Op dan kapan" },
];

export const SESSION_LABEL: Record<SessionKind, string> = {
  scrim: "Scrim", vod: "VOD review", aim: "Aim training", utility: "Lineup & utility", playbook: "Latihan playbook", istirahat: "Istirahat",
};

export const SESSION_LOAD: Record<SessionKind, number> = { scrim: 4, vod: 2, aim: 3, utility: 2.5, playbook: 3, istirahat: 0 };

export const DEFAULT_WEEK: SessionKind[][] = [
  ["istirahat", "istirahat"], // Minggu
  ["scrim", "vod"],
  ["scrim", "aim"],
  ["playbook", "utility"],
  ["scrim", "vod"],
  ["aim", "playbook"],
  ["scrim", "istirahat"],
];

/** Greedy agent assignment: highest proficiency first, a bonus for agents that suit the map,
 * one agent per player, and at least one controller if anyone can play one. */
export function autoComp(mapId: string, starters: Player[]): Record<string, string> {
  const template = MAP_COMP_HINT[mapId] ?? ["Jett", "Sova", "Omen", "Killjoy", "Fade"];
  const pairs: [number, string, string][] = [];
  for (const p of starters) {
    for (const [ag, prof] of Object.entries(p.agents)) pairs.push([prof + (template.includes(ag) ? 2.5 : 0), p.id, ag]);
  }
  pairs.sort((a, b) => b[0] - a[0]);
  const out: Record<string, string> = {}, used = new Set<string>();
  // controller first: the best smoke player takes the best controller for this map
  const ctrl = pairs.find(([, , ag]) => (AGENTS.controller as string[]).includes(ag));
  if (ctrl) { out[ctrl[1]] = ctrl[2]; used.add(ctrl[2]); }
  for (const [, pid, ag] of pairs) {
    if (out[pid] || used.has(ag)) continue;
    out[pid] = ag; used.add(ag);
  }
  for (const p of starters) if (!out[p.id]) { const ag = ALL_AGENTS.find((a) => !used.has(a))!; out[p.id] = ag; used.add(ag); }
  return out;
}

export function defaultTactics(starters: Player[]): Tactics {
  const sliders = { tempo: 50, agresiDefense: 45, utilityUse: 50, info: 55, rotasi: 50, jarakTrade: 40, lurk: 35, ekonomi: 55, operator: 50 };
  const comps: Tactics["comps"] = {};
  for (const m of MAP_POOL) comps[m] = autoComp(m, starters);
  const avgMap = (m: string) => starters.reduce((s, p) => s + (p.maps[m] ?? 8), 0) / Math.max(1, starters.length);
  const mapPriority = [...MAP_POOL].sort((a, b) => avgMap(b) - avgMap(a));
  const familiarity: Record<string, number> = {};
  for (const m of MAP_POOL) familiarity[m] = Math.round(35 + avgMap(m) * 2.5);
  return { sliders, comps, mapPriority, training: { week: DEFAULT_WEEK.map((d) => [...d]), intensity: 60 }, familiarity };
}

/** Make sure every map has a full, valid comp for the current starters. */
export function repairComps(t: Tactics, starters: Player[]) {
  const ids = new Set(starters.map((p) => p.id));
  for (const m of MAP_POOL) {
    const c = t.comps[m] ?? {};
    const valid = Object.keys(c).filter((pid) => ids.has(pid));
    if (valid.length !== 5 || new Set(valid.map((v) => c[v])).size !== 5) t.comps[m] = autoComp(m, starters);
  }
}
