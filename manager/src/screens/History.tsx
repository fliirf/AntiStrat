import { useState } from "react";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { generateHosts, saltOf } from "../game/hosts";
import { useG } from "../game/store";
import type { ArchiveEntry, RegionId } from "../game/types";
import { PageHead, Panel } from "../components/ui";
import { Link } from "react-router-dom";

type Filter = "intl" | "league" | "tier2" | "all";
const FILTERS: [Filter, string][] = [["intl", "Masters & Champions"], ["league", "Liga VCT"], ["tier2", "Challengers & Ascension"], ["all", "Semua"]];

function TeamName({ e, id }: { e: ArchiveEntry; id?: string }) {
  const g = useG();
  if (!id) return <span className="faint">-</span>;
  const now = g.teams[id];
  const name = e.names[id] ?? now?.name ?? id;
  return now ? <Link to={`/team/${id}`}>{name}</Link> : <span>{name}</span>;
}

const place = (c: string) => `${c}${COUNTRIES[c] ? ` ${COUNTRIES[c].flag}` : ""}`;

/** Past winners of every competition, frozen at the time (FM "history" screen). */
export function History() {
  const g = useG();
  const [f, setF] = useState<Filter>("intl");
  const [region, setRegion] = useState<RegionId | "all">("all");
  const arc = (g.archive ?? []).filter((e) =>
    (f === "all" || (f === "intl" && e.kind === "event") || (f === "league" && e.kind === "league") || (f === "tier2" && (e.kind === "challengers" || e.kind === "ascension"))) &&
    (region === "all" || !e.region || e.region === region));
  const seasons = [...new Set(arc.map((e) => e.season))].sort((a, b) => b - a);
  const next = generateHosts(g, g.season + 1, saltOf(g.saveId));
  const cur = g.hosts?.[g.season];
  return (
    <>
      <PageHead title="Sejarah kompetisi" sub="Juara dan finalis setiap kompetisi yang sudah selesai sejak kariermu dimulai. Nama tim dibekukan sesuai musimnya."
        right={<div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {FILTERS.map(([k, l]) => <button key={k} className={`btn sm ${f === k ? "primary" : "ghost"}`} onClick={() => setF(k)}>{l}</button>)}
          <select value={region} onChange={(e) => setRegion(e.target.value as RegionId | "all")}>
            <option value="all">Semua region</option>
            {(["americas", "emea", "pacific", "china"] as RegionId[]).map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}
          </select>
        </div>} />
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          {seasons.length === 0 && <div className="empty">Belum ada kompetisi yang selesai di kategori ini.</div>}
          {seasons.map((s) => (
            <Panel key={s} title={`Musim ${s}`} tight>
              <table className="t">
                <thead><tr><th>Kompetisi</th><th>Tuan rumah</th><th>Juara</th><th>Runner-up</th></tr></thead>
                <tbody>
                  {arc.filter((e) => e.season === s).map((e) => (
                    <tr key={e.compId} className={e.champion === g.userTeamId ? "me" : ""}>
                      <td>{e.name}{e.region && e.kind !== "event" ? <span className="faint" style={{ fontSize: 11 }}> · {REGION_NAMES[e.region]}</span> : null}</td>
                      <td className="faint">{e.host ?? "-"}</td>
                      <td style={{ fontWeight: 600 }}>🏆 <TeamName e={e} id={e.champion} /></td>
                      <td><TeamName e={e} id={e.runnerUp} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ))}
        </div>
        <div className="col" style={{ gap: 14 }}>
          {cur && (
            <Panel title={`Tuan rumah ${g.season}`}>
              <div className="col" style={{ gap: 4, fontSize: 13 }}>
                <div>Masters 1: <b>{place(cur.masters1.city)}</b></div>
                <div>Masters 2: <b>{place(cur.masters2.city)}</b></div>
                <div>Champions: <b>{place(cur.champions.city)}</b></div>
                {(["americas", "emea", "pacific", "china"] as RegionId[]).map((r) => (
                  <div key={r} className="muted">{REGION_NAMES[r]}: Kickoff {cur.kickoff[r].city} · Stage 1 {cur.stage1[r].city} · Stage 2 {cur.stage2[r].city}</div>
                ))}
              </div>
            </Panel>
          )}
          <Panel title={`Calon tuan rumah ${g.season + 1}`}>
            <div className="muted" style={{ fontSize: 13 }}>Champions bergilir antarwilayah (Pacific, EMEA, China, Americas). Riot mengumumkan kota resmi di akhir musim.</div>
            <div style={{ fontSize: 13, marginTop: 6 }}>Champions {g.season + 1}: wilayah <b>{REGION_NAMES[(["pacific", "emea", "china", "americas"] as RegionId[])[(((g.season + 1 - 2024) % 4) + 4) % 4]]}</b>{g.hosts?.[g.season + 1] ? ` · ${next.champions.city}` : ""}</div>
          </Panel>
          <Panel title="Gelar terbanyak (sejak karier dimulai)">
            {(() => {
              const count = new Map<string, number>();
              for (const e of g.archive ?? []) if (e.kind === "event" || e.kind === "league") count.set(e.champion, (count.get(e.champion) ?? 0) + 1);
              const rows = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
              return rows.length ? rows.map(([id, n]) => <div key={id} className="list-item"><span className="grow">{g.teams[id] ? <Link to={`/team/${id}`}>{g.teams[id].name}</Link> : (g.archive!.find((e) => e.names[id])?.names[id] ?? id)}</span><span className="mono">{n}</span></div>)
                : <div className="empty">Belum ada.</div>;
            })()}
          </Panel>
        </div>
      </div>
    </>
  );
}
