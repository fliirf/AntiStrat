// Team identity sliders -> a small duel edge per side (GDD "Taktik": identitas tim).
// Styles counter each other instead of one setting being best:
//   fast tempo beats passive defense but walks into aggressive info-taking defense,
//   lurkers punish fast rotations, early utility pays off only with fast tempo,
//   extreme identities get read by a good opposing analyst and fall apart without playbook familiarity.
import type { GameState, SliderKey, Team } from "./types";
import type { Rng } from "./rng";

const c = (t: Team, k: SliderKey) => ((t.tactics.sliders[k] ?? 50) - 50) / 50; // -1..1

function analysis(g: GameState, t: Team) {
  const a = t.staffIds.map((id) => g.staff[id]).filter((s) => s && s.role === "analyst");
  return a.length ? Math.max(6, ...a.map((s) => s.attrs.bacaLawan ?? s.attrs.analisis ?? 10)) : 6;
}

export interface StyleLine { label: string; v: number }

/** Edge (duel logit) for `att` while attacking into `def` on map `mapId`, with the reasons. */
export function attackEdge(g: GameState, att: Team, def: Team, mapId: string): { v: number; lines: StyleLine[] } {
  const lines: StyleLine[] = [];
  const add = (label: string, v: number) => { if (Math.abs(v) >= 0.005) lines.push({ label, v }); };
  add("Tempo vs agresi defense", 0.1 * c(att, "tempo") * -c(def, "agresiDefense"));
  add("Lurk vs rotasi", 0.08 * c(att, "lurk") * c(def, "rotasi") * (1 - 0.5 * Math.max(0, c(def, "info"))));
  add("Utility selaras tempo", 0.05 * c(att, "utilityUse") * c(att, "tempo"));
  add("Info attack vs agresi defense", 0.04 * c(att, "info") * c(def, "agresiDefense"));
  // predictability and execution: both teams pay for extremes
  const pen = (t: Team, opp: Team) => {
    const ext = (["tempo", "agresiDefense", "lurk", "rotasi", "utilityUse"] as SliderKey[]).reduce((s, k) => s + Math.abs(c(t, k)), 0) / 5;
    const read = 0.06 * ext * (analysis(g, opp) / 20);
    const fam = t.tactics.familiarity[mapId] ?? 50;
    const exec = fam < 60 ? 0.08 * Math.max(0, ext - 0.4) * ((60 - fam) / 60) * 2 : 0;
    return read + exec;
  };
  add("Gaya terbaca/eksekusi (kita)", -pen(att, def));
  add("Gaya terbaca/eksekusi (lawan)", pen(def, att));
  const v = Math.max(-0.25, Math.min(0.25, lines.reduce((s, l) => s + l.v, 0)));
  return { v, lines };
}

/** The team as it plays one side of a map: playbook plan first, then any plan called live on top. */
export function sideTeam(t: Team, mapId: string, side: "atk" | "def"): Team {
  const k = t.tactics.playbook?.[mapId]?.[side];
  const pb = k ? ROUND_PLANS.find((x) => x.key === k)?.over ?? {} : {};
  const live = t.tactics.liveOver ?? {};
  if (!Object.keys(pb).length && !Object.keys(live).length) return t;
  return { ...t, tactics: { ...t.tactics, sliders: { ...t.tactics.sliders, ...pb, ...live } } };
}

/** [edge for home attacking, edge for away attacking] */
export function styleBias(g: GameState, home: Team, away: Team, mapId: string): [number, number] {
  return [attackEdge(g, sideTeam(home, mapId, "atk"), sideTeam(away, mapId, "def"), mapId).v,
    attackEdge(g, sideTeam(away, mapId, "atk"), sideTeam(home, mapId, "def"), mapId).v];
}

/** Buy behaviour and trade spacing derived from sliders. */
export function playParams(t: Team) {
  const eco = c(t, "ekonomi"); // -1 sering force .. +1 sering save
  return {
    forceStreak: eco < -0.3 ? 1 : eco > 0.5 ? 3 : 2,
    tradeMul: 1 - 0.3 * c(t, "jarakTrade"),          // tight spacing trades more
    openWide: 0.06 * c(t, "jarakTrade"),               // wide spacing wins more opening picks
    opDef: 0.06 * c(t, "operator"),                    // operator holds on defense
  };
}

/** Give AI teams their own identity. */
export function randomSliders(rng: Rng, style: Team["aiStyle"]): Team["tactics"]["sliders"] {
  const v = (mu: number) => Math.round(Math.max(5, Math.min(95, rng.gauss(mu, 18))));
  const agg = style === "agresif" ? 65 : style === "hemat" ? 40 : 50;
  return { tempo: v(agg), agresiDefense: v(agg - 5), utilityUse: v(50), info: v(55), rotasi: v(50), jarakTrade: v(40), lurk: v(35), ekonomi: v(style === "hemat" ? 65 : 50), operator: v(50) };
}

/** In-match round plans: temporary slider overrides the manager can call between rounds. */
export const ROUND_PLANS: { key: string; label: string; help: string; over: Partial<Record<SliderKey, number>> }[] = [
  { key: "identitas", label: "Ikuti identitas tim", help: "Pakai slider dari layar Strategi.", over: {} },
  { key: "rush", label: "Eksekusi cepat", help: "Attack cepat dengan utility di awal. Kuat lawan defense pasif, lemah lawan defense agresif.", over: { tempo: 95, utilityUse: 85, lurk: 10 } },
  { key: "default", label: "Default lambat, cari info", help: "Attack sabar. Aman lawan defense yang suka ambil duel awal.", over: { tempo: 15, info: 90, utilityUse: 30 } },
  { key: "lurk", label: "Lurk & split", help: "Hukum rotasi cepat lawan, tapi eksekusi lebih tipis.", over: { lurk: 95, tempo: 40 } },
  { key: "stack", label: "Defense sabar (stack)", help: "Rotasi pelan dan pasif. Bagus lawan lurk, rawan eksekusi cepat.", over: { rotasi: 15, agresiDefense: 20 } },
  { key: "aggro", label: "Defense agresif", help: "Ambil info dan duel awal. Bagus lawan rush, rawan default lambat.", over: { agresiDefense: 90, rotasi: 70 } },
  { key: "force", label: "Force buy", help: "Beli walau kredit tipis setelah kalah.", over: { ekonomi: 0 } },
  { key: "save", label: "Save disiplin", help: "Simpan uang untuk full buy.", over: { ekonomi: 100 } },
];

export const PLAN_GROUPS: { label: string; keys: string[] }[] = [
  { label: "Attack", keys: ["identitas", "rush", "default", "lurk"] },
  { label: "Defense", keys: ["identitas", "stack", "aggro"] },
  { label: "Ekonomi", keys: ["identitas", "force", "save"] },
];

export function withPlan(t: Team, planKeys: string[]): Team {
  const over = Object.assign({}, ...planKeys.map((k) => ROUND_PLANS.find((x) => x.key === k)?.over ?? {}));
  if (!Object.keys(over).length) return t;
  return { ...t, tactics: { ...t.tactics, sliders: { ...t.tactics.sliders, ...over }, liveOver: { ...(t.tactics.liveOver ?? {}), ...over } } };
}

/** Individual instructions: they shift a player's effective attributes, and suit some players more than others. */
export const INSTRUCTIONS: { key: import("./types").Instruction; label: string; help: string }[] = [
  { key: "bebas", label: "Bebas (sesuai role)", help: "Tanpa instruksi khusus." },
  { key: "agresif", label: "Ambil duel pembuka", help: "Lebih sering entry. Cocok untuk pemain agresif, berisiko kalau pemainnya pasif." },
  { key: "aman", label: "Main aman, siap trade", help: "Duel lebih sedikit, trade lebih rapat. Cocok untuk pemain teamwork tinggi." },
  { key: "lurk", label: "Lurk sendirian", help: "Posisi dan clutch lebih baik, kerja sama tim berkurang. Butuh composure." },
  { key: "operator", label: "Pegang Operator", help: "Hold angle jauh. Spray dan movement turun." },
];

export function instructionDelta(p: import("./types").Player, ins?: import("./types").Instruction): Partial<Record<string, number>> {
  const a = p.attrs;
  switch (ins) {
    case "agresif": { const fit = a.agresi >= 12 ? 0.3 : a.agresi < 9 ? -0.5 : 0; return { agresi: 6, aim: 0.4 + fit, reaksi: 0.3 + fit, trading: -1, positioning: -0.6 }; }
    case "aman": { const fit = a.teamwork >= 13 ? 0.3 : 0; return { agresi: -5, trading: 2 + fit, teamwork: 1, aim: -0.3 }; }
    case "lurk": { const fit = a.composure >= 13 ? 0.4 : -0.3; return { agresi: -3, positioning: 1.5 + fit, clutch: 1.5 + fit, teamwork: -1 }; }
    case "operator": { const fit = a.aim >= 14 && a.reaksi >= 13 ? 0.5 : -0.3; return { positioning: 1 + fit, reaksi: 0.5 + fit, spray: -1.5, movement: -0.5 }; }
    default: return {};
  }
}
