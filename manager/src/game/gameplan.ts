// Game plans (per map, per side) and buy rules. This is the layer an esports manager actually
// coaches, modelled on the per-map/per-side tactic presets of genre managers:
// - Attack: an approach (rush, default, split, fake, lurk), which sites to hit, when the mid-round
//   call comes, and who is the entry, the lurker and the spike carrier.
// - Defense: a setup (standard, stack a site, aggressive info, retake), how fast to rotate, who
//   holds the Operator, and whether to adapt to the attackers' site habits during the map.
// - Buy rules: pistol loadout, what to do after losing the pistol, when to force.
// Each round the attackers pick a site from their plan; the defenders stand where their setup puts
// them. The matchup decides a pre-plant and a post-plant edge, scaled by playbook familiarity, so
// every choice has a counter. AI teams build plans from their identity and switch approach at a
// timeout when the current one keeps losing.
import type { RoundLog, Team } from "./types";

export type Site = "A" | "B" | "C";
export type Approach = "rush" | "default" | "split" | "fake" | "lurk";
export type Setup = "standar" | "stack" | "agresif" | "retake";
export type Call = "awal" | "tengah" | "akhir";

export interface AtkPlan { approach: Approach; sites: Partial<Record<Site, number>>; call: Call; entry?: string; lurker?: string; carrier?: string }
export interface DefPlan { setup: Setup; stackSite?: Site; rotate: "cepat" | "sabar"; op?: string; adapt: boolean }
export interface MapPlan { atk: AtkPlan; def: DefPlan }
export interface BuyRules { pistol: "armor" | "utility"; afterPistolLoss: "eco" | "force"; forceAfter: 1 | 2 | 3 | 9 }

/** How much a plan matters against raw skill (duel logit scale; tuned in gameplan.test.ts). */
const PLAN_W = 3;

export const THREE_SITE = new Set(["haven", "lotus"]);
export const sitesOf = (mapId: string): Site[] => (THREE_SITE.has(mapId) ? ["A", "B", "C"] : ["A", "B"]);

export const APPROACHES: Record<Approach, { label: string; help: string }> = {
  rush: { label: "Eksekusi cepat", help: "Masuk site dengan utility di detik awal. Kuat lawan setup standar dan retake, hancur lawan defense agresif yang menunggu di depan." },
  default: { label: "Default lalu eksekusi", help: "Sebar, cari info, baru pilih site. Menghukum defense agresif dan membaca stack, tapi lambat lawan rotasi sabar." },
  split: { label: "Split", help: "Serang satu site dari dua arah. Bagus lawan setup standar, berat lawan stack di site itu." },
  fake: { label: "Fake lalu rotasi", help: "Pancing di satu site, eksekusi di site lain. Menghukum rotasi cepat, buang utility lawan rotasi sabar." },
  lurk: { label: "Lurk & tekan flank", help: "Satu pemain menekan sisi lain. Menghukum rotasi cepat, rawan lawan defense agresif." },
};
export const SETUPS: Record<Setup, { label: string; help: string }> = {
  standar: { label: "Standar (2-1-2)", help: "Seimbang. Tidak ada kelemahan besar, tidak ada keunggulan besar." },
  stack: { label: "Stack satu site", help: "Tiga pemain di satu site. Hebat kalau tebakan benar, site lain hampir kosong." },
  agresif: { label: "Agresif ambil info", help: "Dorong ke depan untuk duel awal. Mematikan rush, rawan default yang sabar." },
  retake: { label: "Retake", help: "Site tipis, utility disimpan untuk merebut kembali. Spike mudah ditanam, tapi post-plant attacker lebih berat." },
};
export const CALLS: Record<Call, string> = { awal: "Cepat (detik 20-40)", tengah: "Normal (detik 40-60)", akhir: "Telat (detik 60+)" };

// matchup edges (attacker logit) before the plant
const MATCH: Record<Approach, Record<Setup, number>> = {
  rush: { standar: 0.04, stack: 0, agresif: -0.12, retake: 0.08 },
  default: { standar: 0, stack: 0.03, agresif: 0.09, retake: -0.02 },
  split: { standar: 0.05, stack: -0.02, agresif: -0.03, retake: 0.03 },
  fake: { standar: 0.02, stack: 0.04, agresif: -0.02, retake: -0.03 },
  lurk: { standar: 0.02, stack: 0.02, agresif: -0.05, retake: 0 },
};

export function defaultPlan(t: Team, mapId: string): MapPlan {
  const s = t.tactics.sliders;
  const approach: Approach = s.tempo >= 68 ? "rush" : s.lurk >= 65 ? "lurk" : s.info >= 68 ? "default" : s.tempo <= 32 ? "default" : "split";
  const setup: Setup = s.agresiDefense >= 68 ? "agresif" : s.rotasi <= 30 ? "stack" : s.agresiDefense <= 28 ? "retake" : "standar";
  const sites = Object.fromEntries(sitesOf(mapId).map((x) => [x, 50]));
  return { atk: { approach, sites, call: s.tempo >= 60 ? "awal" : s.tempo <= 35 ? "akhir" : "tengah" },
    def: { setup, stackSite: "A", rotate: s.rotasi >= 55 ? "cepat" : "sabar", adapt: true } };
}

export const planOf = (t: Team, mapId: string): MapPlan => t.tactics.plans?.[mapId] ?? defaultPlan(t, mapId);
export const buyOf = (t: Team): BuyRules => t.tactics.buy ?? { pistol: "armor", afterPistolLoss: "eco", forceAfter: (t.tactics.sliders.ekonomi ?? 50) < 35 ? 1 : (t.tactics.sliders.ekonomi ?? 50) > 75 ? 3 : 2 };

/** Pick this round's site from the attack plan (fake and split still end on one site). */
export function pickSite(rand: () => number, plan: AtkPlan, mapId: string): Site {
  const ss = sitesOf(mapId);
  const w = ss.map((x) => Math.max(0, plan.sites[x] ?? 50) + 1);
  let r = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ss.length; i++) { r -= w[i]; if (r <= 0) return ss[i]; }
  return ss[ss.length - 1];
}

/** Where the defense stacks: its plan, or (adaptive) the site the attackers hit most lately. */
export function stackSite(def: DefPlan, history: Site[], mapId: string): Site | undefined {
  if (def.adapt && history.length >= 4) {
    const last = history.slice(-6);
    const top = sitesOf(mapId).map((x) => [x, last.filter((y) => y === x).length / last.length] as const).sort((a, b) => b[1] - a[1])[0];
    if (top[1] >= 0.6) return top[0];
  }
  return def.setup === "stack" ? def.stackSite ?? "A" : undefined;
}

export interface RoundPlanFx { pre: number; post: number; site: Site; read: boolean }

/** Pre- and post-plant edge for the attackers this round. `famA`/`famD`: playbook familiarity. */
export function roundEdge(atk: AtkPlan, def: DefPlan, site: Site, history: Site[], mapId: string, famA: number, famD: number): RoundPlanFx {
  const stack = stackSite(def, history, mapId);
  const three = THREE_SITE.has(mapId);
  // defenders at the site: standard 2 (1.6 on three-site maps), stacked 3, other sites thin when stacking
  let nDef = three ? 1.6 : 2;
  if (stack) nDef = stack === site ? 3 : three ? 1 : 1.2;
  else if (def.setup === "retake") nDef = 1.2;
  else if (def.setup === "agresif") nDef = 1.7;
  const qA = 0.6 + famA / 250, qD = 0.6 + famD / 250;
  let pre = 0.08 * (2 - nDef) * (atk.approach === "default" ? 0.6 : 1); // a default finds the stack
  pre += MATCH[atk.approach][def.setup] * qA;
  if (atk.approach === "fake" || atk.approach === "lurk") pre += def.rotate === "cepat" ? 0.08 * qA : -0.04;
  if (atk.call === "awal") pre += def.rotate === "sabar" ? 0.03 : -0.01;
  if (atk.call === "akhir") pre += def.setup === "agresif" ? 0.04 : -0.03;
  pre -= 0.04 * (qD - 0.8); // a well-drilled defense
  let post = 0;
  if (def.setup === "retake") post -= 0.12 * qD;
  if (def.rotate === "cepat") post -= 0.03;
  return { pre: PLAN_W * pre, post: PLAN_W * post, site, read: !!stack && stack === site };
}

/** Counter a defense the attackers keep running into (AI timeouts, and the analyst's advice). */
export function counterApproach(setup: Setup, rotate: DefPlan["rotate"]): Approach {
  if (setup === "agresif") return "default";
  if (setup === "stack") return rotate === "cepat" ? "fake" : "default";
  if (setup === "retake") return "rush";
  return rotate === "cepat" ? "fake" : "split";
}
export function counterSetup(approach: Approach): Setup {
  return approach === "rush" ? "agresif" : approach === "default" ? "retake" : approach === "split" ? "stack" : "standar";
}

/** What the attackers did over a map, for scouting reports. */
export function tendencies(rounds: RoundLog[], team: 0 | 1) {
  const atk = rounds.filter((r) => r.attacker === team && r.site);
  const by = (k: (r: RoundLog) => string | undefined) => {
    const m = new Map<string, number>();
    for (const r of atk) { const x = k(r); if (x) m.set(x, (m.get(x) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  return { sites: by((r) => r.site), approaches: by((r) => r.plan?.[0]), n: atk.length };
}

/** Average plan edge for `att` attacking `def` on a map (for engines that take one bias per side). */
export function expectedEdge(att: Team, def: Team, mapId: string) {
  const pa = planOf(att, mapId), pd = planOf(def, mapId);
  const ss = sitesOf(mapId);
  const tot = ss.reduce((a, x) => a + (pa.atk.sites[x] ?? 50) + 1, 0);
  let e = 0;
  for (const x of ss) e += ((pa.atk.sites[x] ?? 50) + 1) / tot * roundEdge(pa.atk, pd.def, x, [], mapId, att.tactics.familiarity[mapId] ?? 50, def.tactics.familiarity[mapId] ?? 50).pre;
  return 0.4 * e;
}
