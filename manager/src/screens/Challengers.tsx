import { useState } from "react";
import { chDates, leagueRank } from "../game/challengers";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { fmtShort } from "../game/dates";
import { computeCA } from "../game/player";
import { useG } from "../game/store";
import type { ChSeries, RegionId } from "../game/types";
import { PageHead, Panel, TeamLink } from "../components/ui";

const REGIONS: RegionId[] = ["pacific", "emea", "americas", "china"];

function SeriesRow({ s }: { s: ChSeries }) {
  const g = useG();
  const a = g.teams[s.a], b = g.teams[s.b];
  if (!a || !b) return null;
  return (
    <tr>
      <td className="faint" style={{ fontSize: 12 }}>{fmtShort(s.date)}</td>
      <td className="faint" style={{ fontSize: 12 }}>{s.round.replace(/^Split \d · /, "")}</td>
      <td className="right"><span className={s.winner && s.winner !== a.id ? "muted" : ""}><TeamLink team={a} short /></span></td>
      <td className="center mono" style={{ width: 56 }}>{s.score ? s.score.join(" - ") : "vs"}</td>
      <td><span className={s.winner && s.winner !== b.id ? "muted" : ""}><TeamLink team={b} short /></span></td>
    </tr>
  );
}

export function Challengers() {
  const g = useG();
  const ch = g.challengers;
  const [region, setRegion] = useState<RegionId>(g.region);
  const home = COUNTRIES[g.manager.nationality]?.name;
  const leagues = (ch?.leagues ?? []).filter((l) => l.region === region).sort((a, b) => Number(b.name === home) - Number(a.name === home) || b.teams.length - a.teams.length);
  const [lid, setLid] = useState<string | null>(null);
  const lg = leagues.find((l) => l.id === lid) ?? leagues[0];
  if (!ch || !ch.leagues.length) return (<><PageHead title="Challengers" /><div className="empty">Tier 2 hanya ada di dunia asli (database 2027).</div></>);
  const split = (lg && (lg.split === 2 || g.date > chDates(g.season).split1F) ? 1 : 0) as 0 | 1;
  const asc = ch.ascension[region];
  const avgCA = (id: string) => {
    const t = g.teams[id];
    const c = t.starters.map((p) => computeCA(g.players[p])).filter(Boolean);
    return c.length ? Math.round(c.reduce((s, x) => s + x, 0) / c.length) : 0;
  };
  return (
    <>
      <PageHead title="Challengers" sub={`Tier 2 musim ${g.season}: dua split per liga, juara dan poin terbaik lanjut ke Ascension, juara Ascension promosi ke liga VCT.`}
        right={<select value={region} onChange={(e) => { setRegion(e.target.value as RegionId); setLid(null); }}>{REGIONS.map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}</select>} />
      <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        {leagues.map((l) => <button key={l.id} className={`btn sm ${l.id === lg?.id ? "primary" : "ghost"}`} onClick={() => setLid(l.id)}>{l.name}</button>)}
      </div>
      {lg && (
        <div className="grid g-side">
          <Panel title={`${lg.name} · Split ${split + 1}`} tight right={lg.champions.length ? <span className="muted" style={{ fontSize: 12 }}>Juara: {lg.champions.map((c, i) => c ? `S${i + 1} ${g.teams[c]?.short}` : null).filter(Boolean).join(" · ")}</span> : undefined}>
            <table className="t">
              <thead><tr><th>#</th><th>Tim</th><th className="num">M-K</th><th className="num">Map</th><th className="num">Poin Asc.</th><th className="num">Rata CA</th></tr></thead>
              <tbody>
                {leagueRank(lg, split).map((id, i) => {
                  const r = lg.tables[split][id];
                  const t = g.teams[id];
                  if (!t) return null;
                  return (
                    <tr key={id} className={i < 4 ? "" : "faint"}>
                      <td>{i + 1}</td><td><TeamLink team={t} /></td><td className="num">{r.w}-{r.l}</td>
                      <td className="num">{r.mw}-{r.ml}</td><td className="num">{lg.points[id] ?? 0}</td><td className="num">{avgCA(id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="muted" style={{ fontSize: 12, padding: "8px 12px" }}>Empat besar tiap split main playoff (semifinal Bo3, final Bo5). Poin Ascension: juara 4, runner-up 3, semifinalis 2.</div>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
            <Panel title={`Ascension ${REGION_NAMES[region]}`} tight>
              {!asc ? <div className="empty">Mulai {fmtShort(chDates(g.season).ascQf)}. Satu tiket promosi ke liga VCT.</div> : (
                <table className="t"><tbody>{asc.series.map((s, i) => <SeriesRow key={i} s={s} />)}</tbody></table>
              )}
              {asc?.champion && <div className="note" style={{ margin: 10 }}>{g.teams[asc.champion]?.name} promosi ke VCT {REGION_NAMES[region]} musim {g.season + 1}.</div>}
            </Panel>
            <Panel title="Pertandingan terakhir dan berikutnya" tight>
              <table className="t"><tbody>
                {[...lg.series.filter((s) => s.winner).slice(-6), ...lg.series.filter((s) => !s.winner).slice(0, 5)].map((s, i) => <SeriesRow key={i} s={s} />)}
              </tbody></table>
            </Panel>
            {ch.history && ch.history.length > 0 && (
              <Panel title="Riwayat promosi">
                <div className="col" style={{ gap: 4 }}>{ch.history.map((h, i) => <div key={i} className="muted" style={{ fontSize: 12 }}>{h}</div>)}</div>
              </Panel>
            )}
          </div>
        </div>
      )}
    </>
  );
}
