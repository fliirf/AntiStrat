// Game plans (per map, per side) and buy rules. This is the layer an esports manager actually
// coaches, modelled on the per-map/per-side tactic presets of genre managers:
// - Attack: an approach (rush, default, split, fake, lurk), which sites to hit, when the mid-round
//   call comes, and who is the entry, the lurker and the spike carrier.
// - Defense: a setup (standard, stack a site, aggressive info, retake), how fast to rotate, who
//   holds the Operator, and whether to adapt to the attackers' site habits during the map.
// - Buy rules: pistol loadout, what to do after losing the pistol, when to force.
// Every round each side plays one card: an approach into a site, or a setup. The manager can call it
// live (MapSim.calls); otherwise the IGL picks from the plan's deck, reading what the other side has
// been doing. The card places all five defenders (placeDefense), the duels are fought by whoever is
// really there, and the replay draws the same posts, so what was called is what happens. The matchup
// also gives a pre-plant and a post-plant edge, scaled by how well the team has drilled the card.
import type { RoundLog, Team } from "./types";

export type Site = "A" | "B" | "C";
export type Approach = "rush" | "default" | "split" | "fake" | "lurk";
export type Setup = "standar" | "stack" | "agresif" | "retake";
export type Call = "awal" | "tengah" | "akhir";

/** A card a team can call and drill: attack approaches and defense setups. */
export type CardKey = Approach | Setup;
/** Defense cards name the stacked site. */
export type DefCard = Exclude<Setup, "stack"> | `stack${Site}`;
/** How often the IGL may call a card: 0 never, 1 now and then, 2 go-to. */
export type Freq = 0 | 1 | 2;
export interface AtkCall { approach: Approach; site?: Site }
export interface DefCall { setup: Setup; stackSite?: Site }
export type BuyCall = "force" | "save";
/** What a team has been told to play; empty parts are left to the IGL. */
export interface Calls { atk?: AtkCall; def?: DefCall; buy?: BuyCall }

export interface AtkPlan { mix?: Partial<Record<Approach, Freq>>; approach: Approach; sites: Partial<Record<Site, number>>; call: Call; entry?: string; lurker?: string; carrier?: string }
export interface DefPlan { mix?: Partial<Record<DefCard, Freq>>; setup: Setup; stackSite?: Site; rotate: "cepat" | "sabar"; op?: string; adapt: boolean }
export interface MapPlan { atk: AtkPlan; def: DefPlan }
export interface BuyRules { pistol: "armor" | "utility"; afterPistolLoss: "eco" | "force"; forceAfter: 1 | 2 | 3 | 9 }

/** How much a plan matters against raw skill (duel logit scale; tuned in gameplan.test.ts). */
const PLAN_W = 3;

export const THREE_SITE = new Set(["haven", "lotus"]);
export const sitesOf = (mapId: string): Site[] => (THREE_SITE.has(mapId) ? ["A", "B", "C"] : ["A", "B"]);

export const APPROACHES: Record<Approach, { label: string; help: string; beats: string; loses: string }> = {
  rush: { label: "Rush", help: "Lima orang langsung masuk site.", beats: "Retake, Standar", loses: "Dorong" },
  default: { label: "Default", help: "Sebar dulu, cari info, baru masuk.", beats: "Dorong, Stack", loses: "Retake" },
  split: { label: "Split", help: "Serang satu site dari dua arah.", beats: "Standar, Retake", loses: "Stack di site itu" },
  fake: { label: "Fake", help: "Ribut di satu site, masuk ke site lain.", beats: "Rotasi cepat, Stack", loses: "Rotasi sabar" },
  lurk: { label: "Lurk", help: "Empat masuk, satu menyelinap dari sisi lain.", beats: "Rotasi cepat", loses: "Dorong" },
};
export const SETUPS: Record<Setup, { label: string; help: string; beats: string; loses: string }> = {
  standar: { label: "Standar", help: "Jaga semua site dengan jumlah rata.", beats: "Aman lawan apa saja", loses: "Split, Rush tipis-tipis" },
  stack: { label: "Stack", help: "Numpuk di satu site. Tebakan benar menang besar, salah berarti site lain kosong.", beats: "Tebakan tepat", loses: "Tebakan salah, Fake" },
  agresif: { label: "Dorong", help: "Maju ke depan site, ambil duel lebih dulu.", beats: "Rush, Lurk", loses: "Default" },
  retake: { label: "Retake", help: "Lepas site, kumpul, lalu rebut bareng.", beats: "Default, Fake", loses: "Rush, Split" },
};
export const isAtkCard = (k: CardKey): k is Approach => k in APPROACHES;
export const cardLabel = (k: CardKey) => (isAtkCard(k) ? APPROACHES[k].label : SETUPS[k].label);
export const atkCallLabel = (c: AtkCall) => `${APPROACHES[c.approach].label}${c.site ? ` ${c.site}` : ""}`;
export const defCallLabel = (c: DefCall) => (c.setup === "stack" ? `Stack ${c.stackSite ?? "A"}` : SETUPS[c.setup].label);
export const CALLS: Record<Call, string> = { awal: "Cepat (detik 20-40)", tengah: "Normal (detik 40-60)", akhir: "Telat (detik 60+)" };

/** What a drilled retake takes off the attackers' post-plant. */
const RETAKE_POST = 0.34;
// matchup edges (attacker logit) before the plant; numbers on site come on top, from the posts
const MATCH: Record<Approach, Record<Setup, number>> = {
  rush: { standar: 0.04, stack: 0, agresif: -0.12, retake: 0.08 },
  default: { standar: 0, stack: 0.03, agresif: 0.09, retake: -0.02 },
  split: { standar: 0.05, stack: -0.02, agresif: -0.03, retake: 0.03 },
  fake: { standar: 0.02, stack: 0.04, agresif: -0.02, retake: -0.03 },
  lurk: { standar: 0.02, stack: 0.02, agresif: -0.05, retake: 0 },
};

const hash = (x: string) => { let h = 2166136261; for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** A plan from the team's identity. Every team has a favourite site per map: a habit worth scouting. */
export function defaultPlan(t: Team, mapId: string): MapPlan {
  const s = t.tactics.sliders;
  const approach: Approach = s.tempo >= 68 ? "rush" : s.lurk >= 65 ? "lurk" : s.info >= 68 ? "default" : s.tempo <= 32 ? "default" : "split";
  const setup: Setup = s.agresiDefense >= 68 ? "agresif" : s.rotasi <= 30 ? "stack" : s.agresiDefense <= 28 ? "retake" : "standar";
  const ss = sitesOf(mapId), h = hash(`${t.id}:${mapId}`), fav = h % ss.length;
  const sites = Object.fromEntries(ss.map((x, i) => [x, i === fav ? 60 + (h >> 5) % 21 : 35]));
  const second: Approach = s.tempo >= 50 ? "rush" : "default";
  const mix: AtkPlan["mix"] = { split: 1, default: 1, [second]: 1, fake: s.info >= 50 ? 1 : 0, lurk: s.lurk >= 45 ? 1 : 0, [approach]: 2 };
  const dmix: DefPlan["mix"] = { standar: setup === "standar" ? 2 : 1, agresif: s.agresiDefense >= 45 ? 1 : 0, retake: s.agresiDefense < 50 ? 1 : 0 };
  for (const x of ss) dmix[`stack${x}`] = 1;
  if (setup !== "stack") dmix[setup] = 2;
  return { atk: { approach, sites, call: s.tempo >= 60 ? "awal" : s.tempo <= 35 ? "akhir" : "tengah", mix },
    def: { setup, stackSite: ss[(h >> 9) % ss.length], rotate: s.rotasi >= 55 ? "cepat" : "sabar", adapt: true, mix: dmix } };
}

/** The deck as shown on the strategy page. A plan without a mix always plays its one card. */
export function atkMix(p: AtkPlan): Record<Approach, Freq> {
  const o: Record<Approach, Freq> = { rush: 0, default: 0, split: 0, fake: 0, lurk: 0 };
  return p.mix ? { ...o, ...p.mix } : { ...o, [p.approach]: 2 };
}
export function defMix(p: DefPlan, mapId: string): Partial<Record<DefCard, Freq>> {
  const o: Partial<Record<DefCard, Freq>> = { standar: 0, ...Object.fromEntries(sitesOf(mapId).map((x) => [`stack${x}`, 0])), agresif: 0, retake: 0 };
  return p.mix ? { ...o, ...p.mix } : { ...o, [p.setup === "stack" ? `stack${p.stackSite ?? "A"}` : p.setup]: 2 };
}
export const toDefCall = (c: DefCard): DefCall => (c.startsWith("stack") ? { setup: "stack", stackSite: c.slice(5) as Site } : { setup: c as Setup });
export const toDefCard = (c: DefCall): DefCard => (c.setup === "stack" ? `stack${c.stackSite ?? "A"}` : c.setup);

/** How well a team has drilled a card (0-100). Untrained teams sit near 50, higher on their go-to cards. */
export function masteryOf(t: Team, k: CardKey): number {
  const v = t.tactics.mastery?.[k];
  if (v !== undefined) return v;
  const p = defaultPlan(t, "");
  return 44 + hash(`${t.id}:${k}`) % 13 + (k === p.atk.approach || k === p.def.setup ? 10 : 0);
}
export const CARD_KEYS: CardKey[] = [...(Object.keys(APPROACHES) as Approach[]), ...(Object.keys(SETUPS) as Setup[])];
export const masteryTable = (t: Team) => Object.fromEntries(CARD_KEYS.map((k) => [k, masteryOf(t, k)])) as Record<CardKey, number>;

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

/** One attack round as the other side remembers it. */
export interface Seen { site: Site; approach: Approach; setup: Setup; won: boolean }

/** Chance of each site next round: the team's known habit (as far as it is scouted) and this map's rounds. */
export function readSites(habit: AtkPlan["sites"], seen: Seen[], mapId: string, scouted: number): Record<Site, number> {
  const ss = sitesOf(mapId), tot = ss.reduce((a, x) => a + (habit[x] ?? 50) + 1, 0);
  const w = Object.fromEntries(ss.map((x) => [x, 4 * (scouted * ((habit[x] ?? 50) + 1) / tot + (1 - scouted) / ss.length)])) as Record<Site, number>;
  seen.slice(-8).reverse().forEach((r, i) => { w[r.site] += 0.85 ** i; });
  const sum = ss.reduce((a, x) => a + w[x], 0);
  for (const x of ss) w[x] /= sum;
  return w;
}

const FREQ = [0, 1, 3.6];
/** Teams go back to what just worked: the pattern a manager can read. */
const AGAIN = 1.9;
function draw<T>(rand: () => number, xs: [T, number][]): T {
  let r = rand() * xs.reduce((a, [, w]) => a + w, 0);
  for (const [x, w] of xs) { r -= w; if (r <= 0) return x; }
  return xs[xs.length - 1][0];
}

/** The IGL's attack call. `skill` 0-1: how well he answers what the defense keeps showing. */
export function iglAttack(rand: () => number, plan: AtkPlan, mine: Seen[], mapId: string, skill: number): AtkCall {
  if (!plan.mix) return { approach: plan.approach, site: pickSite(rand, plan, mapId) };
  const last = mine.slice(-5);
  const cards = (Object.entries(atkMix(plan)) as [Approach, Freq][]).filter(([, f]) => f > 0)
    .map(([a, f]) => [a, FREQ[f] * (last.at(-1)?.won && last.at(-1)!.approach === a ? AGAIN : 1) * Math.exp(skill * last.reduce((s, r) => s + 4 * MATCH[a][r.setup], 0))] as [Approach, number]);
  const approach = cards.length ? draw(rand, cards) : plan.approach;
  const site = draw(rand, sitesOf(mapId).map((x) => [x, ((plan.sites[x] ?? 50) + 1) * mine.slice(-3).filter((r) => r.site === x).reduce((w, r) => w * (r.won ? 1.5 : 1 - 0.35 * skill), 1)] as [Site, number]));
  return { approach, site };
}

/** The IGL's defense call: his deck, tilted toward stacking the site he expects. */
export function iglDefense(rand: () => number, plan: DefPlan, theirs: Seen[], habit: AtkPlan["sites"], mapId: string, skill: number): DefCall {
  const q = readSites(habit, plan.adapt ? theirs : [], mapId, 0.6 * skill), n = sitesOf(mapId).length;
  if (!plan.mix) {
    const top = sitesOf(mapId).sort((a, b) => q[b] - q[a])[0];
    if (plan.adapt && theirs.length >= 4 && q[top] >= 0.6) return { setup: "stack", stackSite: top };
    return { setup: plan.setup, stackSite: plan.stackSite };
  }
  const seen = theirs.slice(-5);
  const cards = (Object.entries(defMix(plan, mapId)) as [DefCard, Freq][]).filter(([, f]) => f > 0).map(([k, f]) => {
    const c = toDefCall(k);
    const w = c.setup === "stack" ? 0.6 * (q[c.stackSite!] * n) ** (1 + 4 * skill) : Math.exp(-skill * seen.reduce((s, r) => s + 4 * MATCH[r.approach][c.setup], 0));
    const again = seen.length && !seen.at(-1)!.won && seen.at(-1)!.setup === c.setup && (c.setup !== "stack" || seen.at(-1)!.site === c.stackSite) ? AGAIN : 1;
    return [k, FREQ[f] * again * w] as [DefCard, number];
  });
  return cards.length ? toDefCall(draw(rand, cards)) : { setup: plan.setup, stackSite: plan.stackSite };
}

// ---------- where the defenders stand ----------

/** Post of one defender: on a site, pushed in front of it, holding mid, or grouped at spawn. */
export type Post = Site | "mid" | "spawn" | `depan${Site}`;
export const postSite = (p: string) => (p.startsWith("depan") ? p.slice(5) : p);
export interface Placement { post: Post[]; /** duels fought before he reaches the attacked site (0 = there already) */ arr: number[] }

/** Five posts for a setup. Slot order is stable, so the same player anchors the same site all map. */
export function postsFor(call: DefCall, mapId: string): Post[] {
  const ss = sitesOf(mapId), three = ss.length === 3;
  switch (call.setup) {
    case "stack": {
      const x = call.stackSite && ss.includes(call.stackSite) ? call.stackSite : ss[0], rest = ss.filter((y) => y !== x);
      return three ? [x, x, x, ...rest] : [x, x, x, x, rest[0]];
    }
    case "agresif": return three ? ["depanA", "depanC", "A", "B", "C"] : ["depanA", "depanB", "mid", "A", "B"];
    case "retake": return three ? ["A", "B", "C", "spawn", "spawn"] : ["A", "B", "spawn", "spawn", "spawn"];
    default: return three ? ["A", "C", "B", "A", "C"] : ["A", "B", "mid", "A", "B"];
  }
}

/** Posts plus when each defender gets to the site that is hit. */
export function placeDefense(def: DefCall, rotate: DefPlan["rotate"], approach: Approach, site: Site, mapId: string): Placement {
  const post = postsFor(def, mapId);
  let pulled = approach !== "fake" || rotate !== "cepat";
  const arr = post.map((p) => {
    if (postSite(p) === site) {
      if (pulled) return 0;
      pulled = true;            // a fast rotation bites on the fake: one defender leaves the real site
      return 2;
    }
    if (def.setup === "retake") return 9;            // waits for the plant, then everyone goes in
    let a = p === "mid" ? 1 : rotate === "cepat" ? 2 : 3;
    if (approach === "rush" || (approach === "lurk" && rotate === "cepat")) a++;
    return a;
  });
  return { post, arr };
}

/** A default finds the thin site when the attackers did not commit to one. */
export function thinnestSite(post: Post[], mapId: string): Site {
  const n = (x: Site) => post.filter((p) => postSite(p) === x).length;
  return [...sitesOf(mapId)].sort((a, b) => n(a) - n(b))[0];
}

/** Pre- and post-plant edge for the attackers from the card matchup. `qA`/`qD`: drill level 0-100. */
export function roundEdge(atk: AtkCall & { call: Call }, def: DefCall & { rotate: DefPlan["rotate"] }, qA: number, qD: number): { pre: number; post: number } {
  const kA = 0.4 + qA / 125, kD = 0.4 + qD / 125;
  const m = MATCH[atk.approach][def.setup];
  let pre = m * (m > 0 ? kA : kD) + 0.0012 * (qA - qD);
  if (atk.approach === "fake" || atk.approach === "lurk") pre += def.rotate === "cepat" ? 0.03 * kA : -0.03;
  if (atk.call === "awal") pre += def.rotate === "sabar" ? 0.02 : -0.01;
  if (atk.call === "akhir") pre += def.setup === "agresif" ? 0.03 : -0.02;
  let post = 0;
  if (def.setup === "retake") post += m - RETAKE_POST * (0.5 + 0.5 * kD);
  if (def.rotate === "cepat") post -= 0.02;
  return { pre: PLAN_W * pre, post: PLAN_W * post };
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

/** Drill cards: training and scrims raise how well the team runs them (slower near the top). */
export function drillCards(t: Team, cards: CardKey[], points: number) {
  t.tactics.mastery ??= {};
  for (const k of cards) { const v = masteryOf(t, k); t.tactics.mastery[k] = Math.max(0, Math.min(100, Math.round((v + points * (points > 0 ? 1.25 - v / 100 : 1)) * 10) / 10)); }
}

/** The manager's own record per card, from an official map. */
export function recordCards(t: Team, side: 0 | 1, rounds: RoundLog[]) {
  const st = (t.tactics.cardStats ??= {});
  for (const r of rounds) {
    const k = r.plan?.[r.attacker === side ? 0 : 1] as CardKey | undefined;
    if (!k) continue;
    const x = (st[k] ??= [0, 0]);
    x[1]++; if (r.winner === side) x[0]++;
  }
}

export interface Verdict { tone: "good" | "bad" | "mid"; title: string; why: string }
const postCount = (r: RoundLog, site?: string) => (r.posts ?? []).filter((p) => (p.startsWith("depan") ? p.slice(5) : p) === site).length;
/** One plain sentence on what the two cards did to each other this round, from `us`'s point of view. */
export function verdict(r: RoundLog, us: 0 | 1): Verdict | null {
  if (!r.plan || !r.site) return null;
  const [a, d] = r.plan as [Approach, Setup], attack = r.attacker === us, won = r.winner === us;
  const n = postCount(r, r.site), orang = n === 0 ? "tidak ada orang" : n === 1 ? "cuma 1 orang" : `${n} orang`;
  const m = MATCH[a][d];
  const card = attack ? `${APPROACHES[a].label} ${r.site}` : d === "stack" ? `Stack ${r.stack ?? ""}` : SETUPS[d].label;
  let tone: Verdict["tone"] = "mid", why: string;
  if (d === "stack") {
    tone = r.read === attack ? "bad" : "good";
    why = attack ? (r.read ? `Mereka sudah numpuk di ${r.site}, ${orang} menunggu.` : `Mereka numpuk di ${r.stack}, jadi di ${r.site} ${orang}.`)
      : r.read ? `Tebakan tepat: mereka ke ${r.site} dan ${orang} sudah menunggu.` : `Tebakan meleset: mereka ke ${r.site}, di sana ${orang}.`;
  } else {
    if (Math.abs(m) >= 0.05) tone = (m > 0) === attack ? "good" : "bad";
    const opp = attack ? SETUPS[d].label : `${APPROACHES[a].label} ${r.site}`;
    const good = attack ? `${APPROACHES[a].label} kuat lawan ${opp}.` : `${SETUPS[d].label} menahan ${opp}.`;
    const bad = attack ? `${opp} mematikan ${APPROACHES[a].label}.` : `${opp} kuat lawan ${SETUPS[d].label}.`;
    why = tone === "good" ? good : tone === "bad" ? bad : `Lawan main ${opp}. Seimbang, ditentukan duel.`;
  }
  if (tone === "good" && !won) why += " Rencananya benar, kalah di duel.";
  if (tone === "bad" && won) why += " Tetap menang berkat duel pemain.";
  return { tone, title: card, why };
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
