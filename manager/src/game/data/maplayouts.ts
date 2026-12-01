// Top-down layouts for the 2D replay. Each map is a walkable graph of named callouts (rooms and
// corridors) with the sites, their chokes (where smokes and flashes land) and defender holds. The
// geometry follows each map's real structure (which lanes lead where, three sites on Haven and
// Lotus, Bind's teleporter, Lotus's rotating doors), redrawn as original schematic art, normalised
// so attackers spawn at the bottom and defenders at the top (0-100 both axes). Maps not drawn
// yet use a generic two-site layout.
export type Pt = [number, number];
export interface SiteDef { plant: Pt; box: [number, number, number, number]; chokes: Pt[]; holds: Pt[] }
export interface MapLayout {
  nodes: Record<string, Pt>;
  /** callout names shown on the map */
  labels: Record<string, string>;
  edges: [string, string][];
  /** one-way-looking links drawn dashed (teleporter, rotating door) */
  special?: [string, string][];
  sites: Record<string, SiteDef>;
  atk: string; def: string;
  /** node in front of each site where an execute gathers */
  stage: Record<string, string[]>;
  mid?: string;
}

const L = (o: MapLayout) => o;

export const MAP_LAYOUTS: Record<string, MapLayout> = {
  ascent: L({
    nodes: { atk: [50, 94], aLob: [22, 80], aMain: [15, 58], aSite: [20, 28], heaven: [24, 14], tree: [33, 38], midB: [50, 76], midT: [50, 56], court: [50, 42], cat: [50, 24], market: [67, 36], bLob: [78, 80], bMain: [85, 58], bSite: [80, 28], ctA: [32, 10], ctB: [68, 10], def: [50, 7] },
    labels: { aMain: "A Main", heaven: "Heaven", tree: "Tree", midB: "Mid Bottom", court: "Courtyard", cat: "Catwalk", market: "Market", bMain: "B Main", aLob: "A Lobby", bLob: "B Lobby" },
    edges: [["atk", "aLob"], ["atk", "midB"], ["atk", "bLob"], ["aLob", "aMain"], ["aMain", "aSite"], ["midB", "midT"], ["midT", "court"], ["court", "tree"], ["tree", "aSite"], ["court", "cat"], ["cat", "def"], ["court", "market"], ["market", "bSite"], ["bLob", "bMain"], ["bMain", "bSite"], ["aSite", "heaven"], ["heaven", "ctA"], ["ctA", "def"], ["bSite", "ctB"], ["ctB", "def"]],
    sites: {
      A: { plant: [20, 28], box: [10, 20, 20, 16], chokes: [[15, 44], [30, 34], [24, 17]], holds: [[24, 16], [26, 24]] },
      B: { plant: [80, 28], box: [70, 20, 20, 16], chokes: [[85, 44], [70, 33]], holds: [[74, 18], [86, 22]] },
    },
    atk: "atk", def: "def", stage: { A: ["aMain", "tree"], B: ["bMain", "market"] }, mid: "court",
  }),
  bind: L({
    nodes: { atk: [50, 94], aLob: [26, 78], aShort: [16, 54], showers: [34, 54], aSite: [22, 26], ctA: [30, 12], bLob: [74, 78], hookah: [66, 46], bLong: [87, 52], bSite: [78, 26], ctB: [70, 12], def: [50, 7], tpA: [40, 72], tpB: [60, 44] },
    labels: { aShort: "A Short", showers: "Showers", hookah: "Hookah", bLong: "B Long", aLob: "A Lobby", bLob: "B Lobby", tpA: "TP", tpB: "TP" },
    edges: [["atk", "aLob"], ["atk", "bLob"], ["aLob", "aShort"], ["aLob", "showers"], ["aShort", "aSite"], ["showers", "aSite"], ["aSite", "ctA"], ["ctA", "def"], ["bLob", "hookah"], ["bLob", "bLong"], ["hookah", "bSite"], ["bLong", "bSite"], ["bSite", "ctB"], ["ctB", "def"], ["aLob", "tpA"], ["tpB", "hookah"]],
    special: [["tpA", "tpB"]],
    sites: {
      A: { plant: [22, 26], box: [12, 18, 20, 16], chokes: [[16, 40], [30, 40]], holds: [[28, 16], [16, 20]] },
      B: { plant: [78, 26], box: [68, 18, 20, 16], chokes: [[70, 36], [86, 40]], holds: [[72, 16], [86, 20]] },
    },
    atk: "atk", def: "def", stage: { A: ["aShort", "showers"], B: ["hookah", "bLong"] },
  }),
  breeze: L({
    nodes: { atk: [50, 94], aShop: [20, 72], aHall: [10, 46], aCave: [32, 52], aSite: [22, 22], ctA: [30, 9], midB: [50, 72], pillar: [50, 50], nest: [50, 28], elbow: [64, 38], bMain: [82, 62], bSite: [78, 24], ctB: [72, 9], def: [50, 6] },
    labels: { aShop: "A Shop", aHall: "A Hall", aCave: "Cave", pillar: "Mid Pillar", nest: "Nest", elbow: "B Elbow", bMain: "B Main", midB: "Mid Bottom" },
    edges: [["atk", "aShop"], ["aShop", "aHall"], ["aShop", "aCave"], ["aHall", "aSite"], ["aCave", "aSite"], ["atk", "midB"], ["midB", "pillar"], ["pillar", "nest"], ["nest", "def"], ["pillar", "aCave"], ["pillar", "elbow"], ["elbow", "bSite"], ["atk", "bMain"], ["bMain", "bSite"], ["aSite", "ctA"], ["ctA", "def"], ["bSite", "ctB"], ["ctB", "def"]],
    sites: {
      A: { plant: [22, 22], box: [10, 13, 24, 18], chokes: [[10, 34], [30, 38]], holds: [[30, 12], [14, 16]] },
      B: { plant: [78, 24], box: [68, 15, 22, 16], chokes: [[82, 42], [68, 32]], holds: [[72, 14], [86, 18]] },
    },
    atk: "atk", def: "def", stage: { A: ["aHall", "aCave"], B: ["bMain", "elbow"] }, mid: "pillar",
  }),
  corrode: L({
    nodes: { atk: [50, 94], aLob: [22, 78], aMain: [14, 54], aLink: [32, 44], aSite: [22, 24], ctA: [30, 10], midB: [50, 74], mid: [50, 52], midT: [50, 30], bLob: [78, 78], bMain: [86, 52], bLink: [66, 42], bSite: [78, 26], ctB: [70, 10], def: [50, 7] },
    labels: { aMain: "A Main", aLink: "A Link", mid: "Mid", midT: "Top Mid", bMain: "B Main", bLink: "B Link", aLob: "A Lobby", bLob: "B Lobby" },
    edges: [["atk", "aLob"], ["atk", "midB"], ["atk", "bLob"], ["aLob", "aMain"], ["aMain", "aSite"], ["midB", "mid"], ["mid", "aLink"], ["aLink", "aSite"], ["mid", "bLink"], ["bLink", "bSite"], ["mid", "midT"], ["midT", "def"], ["bLob", "bMain"], ["bMain", "bSite"], ["aSite", "ctA"], ["ctA", "def"], ["bSite", "ctB"], ["ctB", "def"]],
    sites: {
      A: { plant: [22, 24], box: [12, 16, 20, 16], chokes: [[14, 40], [29, 36]], holds: [[28, 14], [14, 18]] },
      B: { plant: [78, 26], box: [68, 18, 20, 16], chokes: [[86, 40], [70, 34]], holds: [[72, 16], [86, 20]] },
    },
    atk: "atk", def: "def", stage: { A: ["aMain", "aLink"], B: ["bMain", "bLink"] }, mid: "mid",
  }),
  haven: L({
    nodes: { atk: [50, 94], aLob: [18, 78], aLong: [9, 50], sewer: [26, 54], aSite: [17, 24], ctA: [28, 10], court: [50, 60], window: [50, 42], bSite: [50, 26], garage: [68, 52], cLob: [82, 78], cLong: [91, 50], cSite: [82, 24], ctC: [72, 10], def: [50, 7] },
    labels: { aLong: "A Long", sewer: "Sewer", court: "Mid Courtyard", window: "Mid Window", garage: "Garage", cLong: "C Long", aLob: "A Lobby", cLob: "C Lobby" },
    edges: [["atk", "aLob"], ["aLob", "aLong"], ["aLob", "sewer"], ["aLong", "aSite"], ["sewer", "aSite"], ["atk", "court"], ["court", "sewer"], ["court", "window"], ["window", "bSite"], ["court", "garage"], ["garage", "cSite"], ["atk", "cLob"], ["cLob", "cLong"], ["cLong", "cSite"], ["aSite", "ctA"], ["ctA", "def"], ["bSite", "def"], ["cSite", "ctC"], ["ctC", "def"]],
    sites: {
      A: { plant: [17, 24], box: [8, 17, 18, 14], chokes: [[9, 38], [24, 40]], holds: [[26, 14], [12, 16]] },
      B: { plant: [50, 26], box: [42, 19, 16, 13], chokes: [[50, 36]], holds: [[44, 16], [56, 16]] },
      C: { plant: [82, 24], box: [74, 17, 18, 14], chokes: [[91, 38], [72, 38]], holds: [[74, 14], [88, 16]] },
    },
    atk: "atk", def: "def", stage: { A: ["aLong", "sewer"], B: ["window"], C: ["cLong", "garage"] }, mid: "court",
  }),
  lotus: L({
    nodes: { atk: [50, 94], aLob: [20, 76], aMain: [12, 52], rubble: [28, 52], aSite: [18, 24], aLink: [34, 22], bMain: [50, 62], bSite: [50, 28], cLink: [66, 22], cLob: [80, 76], cMain: [89, 50], mound: [72, 50], cSite: [82, 24], def: [50, 6] },
    labels: { aMain: "A Main", rubble: "A Rubble", aLink: "A Door", bMain: "B Main", cLink: "C Door", mound: "C Mound", cMain: "C Main", aLob: "A Lobby", cLob: "C Lobby" },
    edges: [["atk", "aLob"], ["aLob", "aMain"], ["aLob", "rubble"], ["aMain", "aSite"], ["rubble", "aSite"], ["atk", "bMain"], ["bMain", "bSite"], ["atk", "cLob"], ["cLob", "cMain"], ["cLob", "mound"], ["cMain", "cSite"], ["mound", "cSite"], ["aSite", "def"], ["bSite", "def"], ["cSite", "def"]],
    special: [["aSite", "aLink"], ["aLink", "bSite"], ["bSite", "cLink"], ["cLink", "cSite"]],
    sites: {
      A: { plant: [18, 24], box: [9, 17, 18, 14], chokes: [[12, 38], [26, 38]], holds: [[26, 14], [12, 16]] },
      B: { plant: [50, 28], box: [42, 21, 16, 13], chokes: [[50, 42]], holds: [[44, 18], [56, 18]] },
      C: { plant: [82, 24], box: [74, 17, 18, 14], chokes: [[89, 38], [74, 38]], holds: [[74, 14], [88, 16]] },
    },
    atk: "atk", def: "def", stage: { A: ["aMain", "rubble"], B: ["bMain"], C: ["cMain", "mound"] },
  }),
  pearl: L({
    nodes: { atk: [50, 94], aLob: [24, 76], aMain: [14, 54], aSite: [20, 24], aLink: [32, 14], plaza: [50, 58], shops: [38, 40], conn: [62, 40], bLob: [76, 76], bLong: [87, 50], bSite: [80, 24], bLink: [68, 14], def: [50, 6] },
    labels: { aMain: "A Main", aLink: "A Link", plaza: "Mid Plaza", shops: "Mid Shops", conn: "Connector", bLong: "B Long", aLob: "A Lobby", bLob: "B Lobby" },
    edges: [["atk", "aLob"], ["aLob", "aMain"], ["aMain", "aSite"], ["atk", "plaza"], ["plaza", "shops"], ["shops", "aSite"], ["plaza", "conn"], ["conn", "bSite"], ["atk", "bLob"], ["bLob", "bLong"], ["bLong", "bSite"], ["aSite", "aLink"], ["aLink", "def"], ["bSite", "bLink"], ["bLink", "def"], ["shops", "def"]],
    sites: {
      A: { plant: [20, 24], box: [10, 16, 20, 16], chokes: [[14, 40], [30, 34]], holds: [[28, 16], [12, 18]] },
      B: { plant: [80, 24], box: [70, 16, 20, 16], chokes: [[87, 38], [70, 34]], holds: [[72, 16], [88, 18]] },
    },
    atk: "atk", def: "def", stage: { A: ["aMain", "shops"], B: ["bLong", "conn"] }, mid: "plaza",
  }),
};

/** Generic two-site layout for maps without a drawing. */
export const GENERIC: MapLayout = L({
  nodes: { atk: [50, 94], aLob: [22, 78], aMain: [15, 54], aSite: [20, 26], midB: [50, 74], mid: [50, 50], midT: [50, 28], bLob: [78, 78], bMain: [85, 54], bSite: [80, 26], ctA: [30, 10], ctB: [70, 10], def: [50, 7] },
  labels: { aMain: "A Main", mid: "Mid", bMain: "B Main" },
  edges: [["atk", "aLob"], ["atk", "midB"], ["atk", "bLob"], ["aLob", "aMain"], ["aMain", "aSite"], ["midB", "mid"], ["mid", "midT"], ["midT", "def"], ["mid", "aSite"], ["mid", "bSite"], ["bLob", "bMain"], ["bMain", "bSite"], ["aSite", "ctA"], ["ctA", "def"], ["bSite", "ctB"], ["ctB", "def"]],
  sites: {
    A: { plant: [20, 26], box: [10, 18, 20, 16], chokes: [[15, 40], [32, 36]], holds: [[26, 16], [14, 18]] },
    B: { plant: [80, 26], box: [70, 18, 20, 16], chokes: [[85, 40], [68, 36]], holds: [[74, 16], [86, 18]] },
  },
  atk: "atk", def: "def", stage: { A: ["aMain", "mid"], B: ["bMain", "mid"] }, mid: "mid",
});

export const layoutOf = (mapId: string) => MAP_LAYOUTS[mapId] ?? GENERIC;

/** Shortest path between two nodes (BFS on the walk graph, teleporters and doors included). */
export function path(L: MapLayout, from: string, to: string, avoid?: string): string[] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of [...L.edges, ...(L.special ?? [])]) { adj.set(a, [...(adj.get(a) ?? []), b]); adj.set(b, [...(adj.get(b) ?? []), a]); }
  const prev = new Map<string, string>([[from, from]]);
  const q = [from];
  while (q.length) {
    const x = q.shift()!;
    if (x === to) break;
    for (const y of adj.get(x) ?? []) if (!prev.has(y) && y !== avoid) { prev.set(y, x); q.push(y); }
  }
  if (!prev.has(to)) return avoid ? path(L, from, to) : [from, to];
  const out = [to];
  while (out[0] !== from) out.unshift(prev.get(out[0])!);
  return out;
}

/** The node a site's plant is on. */
export const siteNode = (L: MapLayout, site: string) => {
  const p = L.sites[site]?.plant;
  return Object.entries(L.nodes).find(([, q]) => p && q[0] === p[0] && q[1] === p[1])?.[0] ?? Object.keys(L.nodes).find((k) => k.toLowerCase() === `${site.toLowerCase()}site`) ?? L.def;
};
