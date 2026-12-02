import { Credit, teamKeys } from "../components/media";
import { Link, useParams } from "react-router-dom";
import { ageOn } from "../game/dates";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, knowledgeOf, ROLE_LABEL, stars } from "../game/player";
import { mapStrength, teamChemistry } from "../game/sim";
import { useG } from "../game/store";
import { STAFF_ROLE_LABEL } from "../game/world";
import { clubLegends } from "../game/legends";
import { Bar, Crest, Flag, PageHead, Panel, Stars, Stat } from "../components/ui";

export function TeamView() {
  const { id } = useParams();
  const g = useG();
  const t = g.teams[id ?? ""];
  if (!t) return <div className="empty">Tim tidak ditemukan.</div>;
  const own = t.id === g.userTeamId;
  const ps = t.playerIds.map((pid) => g.players[pid]);
  const analyst = g.teams[g.userTeamId].staffIds.map((sid) => g.staff[sid]).find((s) => s.role === "analyst");
  const known = own ? 100 : Math.round(ps.reduce((s, p) => s + knowledgeOf(g, p), 0) / Math.max(1, ps.length));
  const res = g.fixtures.filter((f) => f.result && (f.home === t.id || f.away === t.id));
  const w = res.filter((f) => f.result!.winner === t.id).length;
  const bestMaps = [...MAP_POOL].sort((a, b) => mapStrength(g, t, b) - mapStrength(g, t, a));
  return (
    <>
      <PageHead title={<span className="row" style={{ gap: 12 }}><Crest team={t} size="lg" />{t.name}</span>} sub={`${t.tier ? `Challengers${t.subregion ? ` ${t.subregion}` : ""}` : t.partner ? "Partner VCT" : "Liga VCT"}${t.city ? ` · ${t.city}` : ""} · Reputasi ${t.reputation} · ${t.aiStyle === "agresif" ? "Agresif di bursa" : t.aiStyle === "hemat" ? "Hemat" : "Pengembang talenta"} · saldo ${money(t.balance)}`} />
      {t.history && t.history.length > 0 && <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Hasil terakhir: {t.history.join(" · ")}</div>}
      <div style={{ marginTop: -6, marginBottom: 10 }}><Credit keys={teamKeys(t.id)} page={t.logo?.[1]} what="Logo" /></div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Rekor musim ini" v={`${w}-${res.length - w}`} />
        <Stat k="Chemistry starter" v={own || known > 50 ? Math.round(teamChemistry(g, t.starters)) : "?"} />
        <Stat k="Championship Points" v={t.champPoints} />
        <Stat k="Pengetahuan kita" v={`${known}%`} d={analyst ? `Analyst: ${analyst.name}` : "Tanpa analyst"} />
      </div>
      <div className="grid g-side">
        <Panel title="Roster" tight>
          <table className="t">
            <thead><tr><th>Pemain</th><th>Neg.</th><th className="num">Umur</th><th>Kelas · peran</th><th>Kemampuan</th><th className="num">ACS*</th></tr></thead>
            <tbody>
              {ps.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/player/${p.id}`}><b>{p.handle}</b></Link> {t.starters.includes(p.id) ? "" : <span className="faint" style={{ fontSize: 11 }}>cadangan</span>}</td>
                  <td><Flag code={p.nationality} /></td><td className="num">{ageOn(p.birth, g.date)}</td>
                  <td className="muted">{CLASS_LABEL[p.cls]} · {ROLE_LABEL[p.primaryRole]}</td>
                  <td>{knowledgeOf(g, p) >= 15 ? <Stars n={stars(computeCA(p))} /> : "?"}</td>
                  <td className="num mono">{p.stats.rounds ? Math.round(70 + 175 * p.stats.k / p.stats.rounds) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Laporan analyst: map">
            {known < 30 && !own ? <div className="muted">Pengetahuan terlalu rendah. Analyst memantau lawan berikutnya tiap minggu.</div> : (
              <div className="col" style={{ gap: 6 }}>
                {bestMaps.map((m) => <div key={m} className="row"><span style={{ width: 70 }}>{MAP_NAMES[m]}</span><div className="grow"><Bar v={mapStrength(g, t, m)} max={20} /></div></div>)}
                <div className="faint" style={{ fontSize: 12 }}>Kemungkinan pick: {MAP_NAMES[bestMaps[0]]}. Kemungkinan ban: {MAP_NAMES[bestMaps[bestMaps.length - 1]]}.</div>
              </div>
            )}
          </Panel>
          {clubLegends(g, t).length > 0 && (
            <Panel title="Legenda klub" tight>
              {clubLegends(g, t).map((e) => <div key={e.id} className="list-item"><Link to="/history/hall" className="grow"><b>{e.handle}</b></Link><span className="faint" style={{ fontSize: 12 }}>{e.titles} gelar · Hall of Fame {e.inducted}</span></div>)}
            </Panel>
          )}
          <Panel title="Staf" tight>
            {t.staffIds.map((sid) => g.staff[sid]).map((s) => <div key={s.id} className="list-item"><span className="grow">{s.name}</span><span className="muted">{STAFF_ROLE_LABEL[s.role]}</span></div>)}
          </Panel>
        </div>
      </div>
    </>
  );
}
