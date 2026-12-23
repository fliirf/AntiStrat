// A round card's picture: the map's floor plan with where our five stand (defense) or where they
// run (attack). It is drawn from the same posts the engine places and the replay shows.
import { layoutOf, path, siteNode, type MapLayout, type Pt } from "../game/data/maplayouts";
import { postsFor, sitesOf, type AtkCall, type DefCall, type Post, type Site } from "../game/gameplan";

const mean = (ps: Pt[]): Pt => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
/** Where a post is on a layout. */
export function postPoint(L: MapLayout, p: Post | string): Pt {
  if (p === "mid") return L.mid ? L.nodes[L.mid] : mean(Object.values(L.sites).map((s) => s.plant));
  if (p === "spawn") return L.nodes[L.def];
  if (p.startsWith("depan")) { const st = L.stage[p.slice(5)]?.[0]; return st ? L.nodes[st] : L.sites[p.slice(5)]?.plant ?? L.nodes[L.def]; }
  return L.sites[p]?.plant ?? L.nodes[L.def];
}
const RING: Pt[] = [[-5, 5], [5, 5], [-5, -5], [5, -5], [0, 8]];
const line = (ps: Pt[]) => ps.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");

function routes(L: MapLayout, c: AtkCall, site: Site): { pts: Pt[]; faint?: boolean }[] {
  const at = (ids: string[]) => ids.map((n) => L.nodes[n]);
  const goal = siteNode(L, site), stages = L.stage[site] ?? [goal], other = Object.keys(L.sites).find((k) => k !== site)!;
  const via = (s: string) => at([...path(L, L.atk, s), ...path(L, s, goal).slice(1)]);
  const oStage = L.stage[other]?.[0] ?? L.atk;
  switch (c.approach) {
    case "rush": return [{ pts: via(stages[0]) }];
    case "split": return stages.slice(0, 2).map((s) => ({ pts: via(s) }));
    case "fake": return [{ pts: at(path(L, L.atk, oStage)), faint: true }, { pts: via(stages[0]) }];
    case "lurk": return [{ pts: via(stages[0]) }, { pts: at(path(L, L.atk, oStage)), faint: true }];
    default: return [{ pts: via(stages[0]) }, ...Object.keys(L.sites).filter((k) => k !== site).map((k) => ({ pts: at(path(L, L.atk, L.stage[k]?.[0] ?? L.atk)), faint: true })), ...(L.mid ? [{ pts: at(path(L, L.atk, L.mid)), faint: true }] : [])];
  }
}

export function CardDiagram({ mapId, atk, def }: { mapId: string; atk?: AtkCall; def?: DefCall }) {
  const L = layoutOf(mapId);
  const posts = def ? postsFor(def, mapId) : [];
  const site = atk ? atk.site ?? sitesOf(mapId)[0] : undefined;
  const hot = def?.setup === "stack" ? def.stackSite : atk?.site;
  const seen: Record<string, number> = {};
  return (
    <svg viewBox="0 0 100 100" className="cd" aria-hidden="true">
      {L.edges.map(([a, b], i) => <line key={i} x1={L.nodes[a][0]} y1={L.nodes[a][1]} x2={L.nodes[b][0]} y2={L.nodes[b][1]} className="cd-floor" />)}
      {Object.entries(L.sites).map(([k, s]) => (
        <g key={k}>
          <rect x={s.plant[0] - 11} y={s.plant[1] - 11} width={22} height={22} rx={3} className={`cd-site ${k === hot ? "on" : ""}`} />
          <text x={s.plant[0]} y={s.plant[1] + 4} textAnchor="middle" className={`cd-let ${k === hot ? "on" : ""}`}>{k}</text>
        </g>
      ))}
      {atk && site && routes(L, atk, site).map((r, i) => (
        <g key={i} className={r.faint ? "cd-route faint" : "cd-route"}>
          <path d={line(r.pts)} />
          {(() => { const [a, b] = r.pts.slice(-2); const an = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; return <path d="M-6 -5 L2 0 L-6 5" transform={`translate(${b[0]} ${b[1]}) rotate(${an})`} />; })()}
        </g>
      ))}
      {posts.map((p, i) => {
        const j = seen[p] = (seen[p] ?? -1) + 1, c = postPoint(L, p), o = p === "mid" || p.startsWith("depan") ? ([j * 8 - 0, 0] as Pt) : p === "spawn" ? ([(j - 1) * 9, 0] as Pt) : RING[j];
        return <circle key={i} cx={c[0] + o[0] * 1.35} cy={c[1] + o[1] * 1.35} r={4.4} className="cd-man" />;
      })}
    </svg>
  );
}
