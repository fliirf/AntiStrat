import { leagueTeams } from "../game/world";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MAP_NAMES } from "../game/data/agents";
import { pct } from "../game/format";
import { useG } from "../game/store";
import type { Player } from "../game/types";
import { PageHead, Panel, Stat, Tabs, TeamLink, useSort } from "../components/ui";

const acs = (p: Player) => (p.stats.rounds ? (p.stats.acs ? p.stats.acs / p.stats.rounds : 70 + 175 * (p.stats.k / p.stats.rounds)) : 0);

export function DataHub() {
  const g = useG();
  const nav = useNavigate();
  const [tab, setTab] = useState<"players" | "teams" | "us">("us");
  const [scope, setScope] = useState<"league" | "us">("league");
  const team = g.teams[g.userTeamId];
  const players = Object.values(g.players).filter((p) => p.stats.maps > 0 && (scope === "league" ? !p.teamId || g.teams[p.teamId]?.region === g.region : p.teamId === team.id));
  const { sorted, th } = useSort<Player>(players, "acs", {
    name: (p) => p.handle.toLowerCase(), maps: (p) => p.stats.maps, acs, kd: (p) => p.stats.k / Math.max(1, p.stats.d),
    kpr: (p) => p.stats.k / Math.max(1, p.stats.rounds), kast: (p) => p.stats.kast / Math.max(1, p.stats.rounds),
    fk: (p) => p.stats.fk - p.stats.fd, cl: (p) => p.stats.clutchWon,
  });
  // team table from fixtures
  const tstats = leagueTeams(g).map((t) => {
    let mw = 0, ml = 0, rw = 0, rl = 0;
    for (const f of g.fixtures) {
      if (!f.result || (f.home !== t.id && f.away !== t.id)) continue;
      const home = f.home === t.id;
      for (const m of f.result.maps) { const [a, b] = home ? m.score : [m.score[1], m.score[0]]; if (a > b) mw++; else ml++; rw += a; rl += b; }
    }
    return { t, mw, ml, rw, rl };
  });
  const T = useSort(tstats, "mw", { mw: (x) => x.mw, rd: (x) => x.rw - x.rl, rwp: (x) => x.rw / Math.max(1, x.rw + x.rl) });
  // our detailed numbers from match reports
  const reports = Object.values(g.reports);
  const c = { atkN: 0, atk: 0, defN: 0, def: 0, pistN: 0, pist: 0, fbN: 0, fb: 0, ppN: 0, pp: 0, ecoN: 0, eco: 0, clN: 0, cl: 0 };
  const byMap: Record<string, [number, number]> = {};
  for (const r of reports) {
    const us = r.teams[0] === team.id ? 0 : 1;
    for (const m of r.maps) {
      byMap[m.map] = byMap[m.map] ?? [0, 0];
      byMap[m.map][m.score[us] > m.score[1 - us] ? 0 : 1]++;
      for (const rd of m.rounds) {
        const won = rd.winner === us;
        if (rd.attacker === us) { c.atkN++; if (won) c.atk++; } else { c.defN++; if (won) c.def++; }
        if (rd.no === 1 || rd.no === 13) { c.pistN++; if (won) c.pist++; }
        if (rd.firstBlood === us) { c.fbN++; if (won) c.fb++; }
        if (rd.planted && rd.attacker === us) { c.ppN++; if (won) c.pp++; }
        if (rd.buys[us] === "eco") { c.ecoN++; if (won) c.eco++; }
        for (const cl of rd.clutches) if (cl.team === us) { c.clN++; if (cl.won) c.cl++; }
      }
    }
  }
  const r = (a: number, n: number) => (n ? pct(a / n) : "–");
  const findings: string[] = [];
  if (c.atkN > 30 && c.atk / c.atkN < 0.45) findings.push("Sisi attack kita di bawah rata-rata liga (~49%). Cek komposisi dan familiaritas playbook.");
  if (c.pistN >= 4 && c.pist / c.pistN < 0.4) findings.push("Pistol round sering kalah: round 2-3 ikut berantakan.");
  if (c.fbN > 20 && c.fb / c.fbN < 0.65) findings.push("Konversi first blood rendah: trade dan teamwork perlu dilatih.");
  if (c.ppN > 20 && c.pp / c.ppN > 0.72) findings.push("Post-plant kita kuat; eksekusi site cepat layak diprioritaskan.");
  return (
    <>
      <PageHead title="Data Hub" sub="Statistik ala vlr: per pemain, per tim, dan analisis tim kita" />
      <Tabs tabs={[["us", "Tim kita"], ["players", "Pemain"], ["teams", "Tim liga"]]} value={tab} onChange={setTab} />
      {tab === "us" && (
        <div className="col" style={{ gap: 14 }}>
          <div className="grid g4">
            <Stat k="Round attack menang" v={r(c.atk, c.atkN)} d={`${c.atkN} round`} />
            <Stat k="Round defense menang" v={r(c.def, c.defN)} d={`${c.defN} round`} />
            <Stat k="Pistol menang" v={r(c.pist, c.pistN)} />
            <Stat k="Konversi first blood" v={r(c.fb, c.fbN)} d="Pro ~72%" />
            <Stat k="Post-plant (attack)" v={r(c.pp, c.ppN)} d="Pro ~68-70%" />
            <Stat k="Eco round menang" v={r(c.eco, c.ecoN)} />
            <Stat k="Clutch" v={r(c.cl, c.clN)} d={`${c.cl}/${c.clN}`} />
            <Stat k="Laporan match tersimpan" v={reports.length} d="14 match terakhir" />
          </div>
          <div className="grid g2">
            <Panel title="Per map" tight>
              <table className="t"><thead><tr><th>Map</th><th className="num">M</th><th className="num">K</th></tr></thead>
                <tbody>{Object.entries(byMap).map(([m, [w, l]]) => <tr key={m}><td>{MAP_NAMES[m] ?? m}</td><td className="num">{w}</td><td className="num">{l}</td></tr>)}</tbody></table>
              {!Object.keys(byMap).length && <div className="empty">Belum ada match.</div>}
            </Panel>
            <Panel title="Temuan kunci (analyst)">
              {findings.length ? <div className="col">{findings.map((f, i) => <div key={i} className="note">{f}</div>)}</div> : <div className="muted">Belum cukup data untuk temuan yang bisa dipercaya.</div>}
            </Panel>
          </div>
        </div>
      )}
      {tab === "players" && (
        <Panel tight right={null} title={<span className="row"><select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}><option value="league">Seluruh liga</option><option value="us">Tim kita</option></select></span>}>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>#</th>{th("name", "Pemain")}<th>Tim</th>{th("maps", "Map", "num")}{th("acs", "ACS", "num")}{th("kd", "K/D", "num")}{th("kpr", "KPR", "num")}{th("kast", "KAST", "num")}{th("fk", "FK-FD", "num")}{th("cl", "Clutch", "num")}</tr></thead>
            <tbody>
              {sorted.slice(0, 100).map((p, i) => (
                <tr key={p.id} className={`click ${p.teamId === team.id ? "me" : ""}`} onClick={() => nav(`/player/${p.id}`)}>
                  <td className="faint">{i + 1}</td><td><b>{p.handle}</b></td><td>{p.teamId ? g.teams[p.teamId].short : "–"}</td>
                  <td className="num">{p.stats.maps}</td><td className="num mono">{Math.round(acs(p))}</td>
                  <td className="num mono">{(p.stats.k / Math.max(1, p.stats.d)).toFixed(2)}</td>
                  <td className="num mono">{(p.stats.k / Math.max(1, p.stats.rounds)).toFixed(2)}</td>
                  <td className="num mono">{pct(p.stats.kast / Math.max(1, p.stats.rounds))}</td>
                  <td className="num mono">{p.stats.fk - p.stats.fd > 0 ? "+" : ""}{p.stats.fk - p.stats.fd}</td>
                  <td className="num">{p.stats.clutchWon}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {!sorted.length && <div className="empty">Belum ada match dimainkan.</div>}
          <div className="panel-b faint" style={{ fontSize: 12 }}>KAST = kill, assist, selamat, atau di-trade. Assist, damage, dan ACS diturunkan dari kill feed tiap round (match lama sebelum update ini memakai perkiraan).</div>
        </Panel>
      )}
      {tab === "teams" && (
        <Panel tight>
          <table className="t">
            <thead><tr><th>Tim</th>{T.th("mw", "Map M-K", "num")}{T.th("rd", "Round ±", "num")}{T.th("rwp", "Round menang", "num")}</tr></thead>
            <tbody>{T.sorted.map((x) => <tr key={x.t.id} className={x.t.id === team.id ? "me" : ""}><td><TeamLink team={x.t} /></td><td className="num mono">{x.mw}-{x.ml}</td><td className="num mono">{x.rw - x.rl > 0 ? "+" : ""}{x.rw - x.rl}</td><td className="num mono">{pct(x.rw / Math.max(1, x.rw + x.rl))}</td></tr>)}</tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
