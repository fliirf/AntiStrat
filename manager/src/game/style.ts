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
  return a.length ? Math.max(...a.map((s) => s.attrs.bacaLawan ?? s.attrs.analisis ?? 10)) : 6;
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

/** [edge for home attacking, edge for away attacking] */
export function styleBias(g: GameState, home: Team, away: Team, mapId: string): [number, number] {
  return [attackEdge(g, home, away, mapId).v, attackEdge(g, away, home, mapId).v];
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
