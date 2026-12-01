import { useState } from "react";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { generateHosts, saltOf } from "../game/hosts";
import { useG } from "../game/store";
import type { ArchiveEntry, RegionId } from "../game/types";
import { PageHead, Panel } from "../components/ui";
import { Link, useParams } from "react-router-dom";
import type { AwardPick } from "../game/awards";
import { HALL_THRESHOLD } from "../game/legends";

type Filter = "intl" | "league" | "tier2" | "all" | "awards" | "hall";
const FILTERS: [Filter, string][] = [["intl", "Masters & Champions"], ["league", "Liga VCT"], ["tier2", "Challengers & Ascension"], ["all", "Semua"], ["awards", "Penghargaan"], ["hall", "Hall of Fame"]];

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
  const { tab } = useParams();
  const [f, setF] = useState<Filter>(tab === "awards" ? "awards" : tab === "hall" ? "hall" : "intl");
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
      {f === "hall" ? <HallView /> : f === "awards" ? <AwardsView region={region} /> : (
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          {seasons.length === 0 && <div className="empty">Belum ada kompetisi yang selesai di kategori ini.</div>}
          {seasons.map((s) => (
            <Panel key={s} title={`Musim ${s}`} tight>
              <table className="t">
                <thead><tr><th>Kompetisi</th><th>Tuan rumah</th><th>Juara</th><th>Runner-up</th><th>MVP</th></tr></thead>
                <tbody>
                  {arc.filter((e) => e.season === s).map((e) => (
                    <tr key={e.compId} className={e.champion === g.userTeamId ? "me" : ""}>
                      <td>{e.name}{e.region && e.kind !== "event" ? <span className="faint" style={{ fontSize: 11 }}> · {REGION_NAMES[e.region]}</span> : null}</td>
                      <td className="faint">{e.host ?? "-"}</td>
                      <td style={{ fontWeight: 600 }}>🏆 <TeamName e={e} id={e.champion} /></td>
                      <td><TeamName e={e} id={e.runnerUp} /></td>
                      <td>{e.awards?.mvp ? (g.players[e.awards.mvp.id] ? <Link to={`/player/${e.awards.mvp.id}`}>{e.awards.mvp.name}</Link> : e.awards.mvp.name) : <span className="faint">-</span>}</td>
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
                  <div key={r} className="muted">{REGION_NAMES[r]}: Kickoff {cur.kickoff[r].city} · {g.ruleset === "2027" ? "Cup 1" : "Stage 1"} {cur.stage1[r].city} · {g.ruleset === "2027" ? "Cup 2" : "Stage 2"} {cur.stage2[r].city}</div>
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
      )}
    </>
  );
}

function Who({ a }: { a?: AwardPick }) {
  const g = useG();
  if (!a) return <span className="faint">-</span>;
  return (
    <span className={a.team === g.userTeamId ? "accent" : ""}>
      {g.players[a.id] ? <Link to={`/player/${a.id}`}><b>{a.name}</b></Link> : <b>{a.name}</b>} <span className="faint" style={{ fontSize: 12 }}>{a.teamName} · {a.rating.toFixed(2)}{a.note ? ` · ${a.note}` : ""}</span>
    </span>
  );
}

/** Season awards and every event MVP. */
function AwardsView({ region }: { region: RegionId | "all" }) {
  const g = useG();
  const seasons = Object.keys(g.seasonAwards ?? {}).map(Number).sort((a, b) => b - a);
  const ev = (g.archive ?? []).filter((e) => e.awards?.mvp && (e.kind === "event" || e.kind === "league") && (region === "all" || !e.region || e.kind === "event" || e.region === region));
  const evSeasons = [...new Set(ev.map((e) => e.season))].sort((a, b) => b - a);
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 14 }}>
        {evSeasons.length === 0 && <div className="empty">Belum ada event yang selesai dengan MVP tercatat.</div>}
        {evSeasons.map((s) => (
          <Panel key={s} title={`MVP event ${s}`} tight>
            <table className="t"><thead><tr><th>Kompetisi</th><th>MVP</th><th>MVP final</th></tr></thead><tbody>
              {ev.filter((e) => e.season === s).map((e) => (
                <tr key={e.compId}><td>{e.name}</td><td><Who a={e.awards!.mvp} /></td><td><Who a={e.awards!.finalMvp} /></td></tr>
              ))}
            </tbody></table>
          </Panel>
        ))}
      </div>
      <div className="col" style={{ gap: 14 }}>
        {seasons.length === 0 && <Panel title="Penghargaan musim"><div className="empty">Diumumkan di akhir musim {g.season} (31 Oktober): MVP musim, tim All-Pro (duelist, initiator, controller, sentinel, flex), dan Rookie of the Year.</div></Panel>}
        {seasons.map((s) => {
          const a = g.seasonAwards![s];
          return (
            <Panel key={s} title={`Penghargaan musim ${s}`}>
              <div className="col" style={{ gap: 8, fontSize: 13 }}>
                <div><div className="faint" style={{ fontSize: 11 }}>MVP MUSIM</div><Who a={a.mvp} /></div>
                <div><div className="faint" style={{ fontSize: 11 }}>ALL-PRO</div>{a.allPro.map((x) => <div key={x.id}><Who a={x} /></div>)}</div>
                <div><div className="faint" style={{ fontSize: 11 }}>ROOKIE OF THE YEAR</div><Who a={a.rookie} /></div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

function HallView() {
  const g = useG();
  const hall = g.hallOfFame ?? [];
  if (!hall.length) return <Panel title="Hall of Fame"><div className="empty">Belum ada yang masuk. Pemain yang pensiun dengan gelar, penghargaan, dan karier panjang dilantik di akhir musim (skor warisan {HALL_THRESHOLD}+).</div></Panel>;
  return (
    <div className="grid g2">
      {hall.map((e) => (
        <Panel key={e.id + e.inducted} title={`${e.handle} · dilantik ${e.inducted}`} right={<span className="badge accent">Skor {e.score}</span>}>
          <div className="faint" style={{ fontSize: 12 }}>{e.name} {COUNTRIES[e.nationality]?.flag ?? ""} · {e.role} · {e.titles} gelar · {e.maps} map · CA puncak {e.peakCA}</div>
          {e.teams.length > 0 && <div style={{ fontSize: 13, marginTop: 6 }}><span className="faint">Klub:</span> {e.teams.join(", ")}</div>}
          <ul style={{ margin: "6px 0 0 16px", padding: 0, fontSize: 13 }}>{e.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        </Panel>
      ))}
    </div>
  );
}
