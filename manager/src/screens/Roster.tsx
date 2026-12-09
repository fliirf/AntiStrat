import { isImport, teamHome } from "../game/subregions";
import { focusLabel } from "../game/skills";
import { traitDef } from "../game/traits";
import { formAvg } from "../game/growth";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ageOn, fmtDate } from "../game/dates";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, marketValue, paEstimate, personality, potentialKnowledge, ROLE_LABEL, stars } from "../game/player";
import { lineupIssues, rosterIssues } from "../game/rules";
import { useG, useGame } from "../game/store";
import { repairComps } from "../game/tactics";
import { ATTR_GROUPS, type Player } from "../game/types";
import { ATTR_LABEL } from "../game/player";
import { Attr, Flag, Meter, PageHead, Panel, Portrait, Stars, Tabs, useSort } from "../components/ui";

export function Roster() {
  const g = useG();
  const act = useGame((s) => s.act);
  const nav = useNavigate();
  const [tab, setTab] = useState<"squad" | "attrs" | "planner">("squad");
  const team = g.teams[g.userTeamId];
  const players = team.playerIds.map((id) => g.players[id]);
  const issues = [...lineupIssues(g, team, team.starters), ...rosterIssues(g, team)];
  const toggleStarter = (id: string) => act((d) => {
    const t = d.teams[d.userTeamId];
    if (t.starters.includes(id)) t.starters = t.starters.filter((x) => x !== id);
    else if (t.starters.length < 5) t.starters.push(id);
    if (t.starters.length === 5) repairComps(t.tactics, t.starters.map((x) => d.players[x]));
  }, { save: true });
  const { sorted, th } = useSort<Player>(players, "ca", {
    name: (p) => p.handle.toLowerCase(), age: (p) => ageOn(p.birth, g.date), ca: (p) => computeCA(p), morale: (p) => p.morale,
    fatigue: (p) => p.fatigue, wage: (p) => p.contract?.wage ?? 0, end: (p) => p.contract?.end ?? "", value: (p) => marketValue(p, g.date),
    starter: (p) => (team.starters.includes(p.id) ? 1 : 0), cls: (p) => p.cls,
  });
  const locals = players.filter((p) => !isImport(g, p, team)).length;
  const pk = potentialKnowledge(g);
  return (
    <>
      <PageHead title="Roster" sub={`${players.length} pemain · ${team.starters.length}/5 starter · ${locals} lokal, ${players.length - locals} impor`} />
      {issues.length > 0 && <div className="note warn" style={{ marginBottom: 12 }}>{issues.map((x, i) => <div key={i}>⚠ {x}</div>)}</div>}
      <Tabs tabs={[["squad", "Skuad"], ["attrs", "Atribut"], ["planner", "Kontrak & planner"]]} value={tab} onChange={setTab} />
      {tab === "squad" && (
        <Panel tight>
          <div className="table-wrap"><table className="t dense">
            <thead><tr>
              {th("starter", "Starter")}{th("name", "Pemain")}<th>Neg.</th>{th("age", "Umur", "num")}{th("cls", "Kelas · peran")}
              {th("ca", "Kemampuan")}<th>Potensi</th><th className="num" title="Rating rata-rata map resmi terakhir (1.00 = rata-rata tier 1)">Form</th><th>Trait</th>{th("morale", "Morale")}{th("fatigue", "Fatigue")}<th>Status</th>{th("value", "Nilai", "num")}
            </tr></thead>
            <tbody>
              {sorted.map((p) => {
                const st = team.starters.includes(p.id);
                const inj = p.injuryUntil && p.injuryUntil > g.date;
                const visa = p.visaUntil && p.visaUntil > g.date;
                return (
                  <tr key={p.id} className="click" onClick={() => nav(`/player/${p.id}`)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={st} onChange={() => toggleStarter(p.id)} disabled={!st && team.starters.length >= 5} /></td>
                    <td><span className="row" style={{ gap: 8 }}><Portrait p={p} size={26} /><span title={`${p.firstName} ${p.lastName}`}><b>{p.handle}</b>{p.skillFocus && <div className="faint" style={{ fontSize: 11 }}>Latihan: {focusLabel(p.skillFocus)}</div>}</span></span></td>
                    <td><Flag code={p.nationality} />{isImport(g, p, team) && <span className="badge warn" style={{ marginLeft: 4, height: 17, fontSize: 10 }}>IMPOR</span>}</td>
                    <td className="num">{ageOn(p.birth, g.date)}</td>
                    <td>{CLASS_LABEL[p.cls]} <span className="faint">· {ROLE_LABEL[p.primaryRole]}</span></td>
                    <td><Stars n={stars(computeCA(p))} /></td>
                    <td><Stars n={0} range={paEstimate(p, pk)} /></td>
                    <td className={`num mono ${(() => { const f = formAvg(p); return f === null ? "faint" : f >= 1.05 ? "good" : f <= 0.95 ? "bad" : ""; })()}`}>{formAvg(p)?.toFixed(2) ?? "–"}</td>
                    <td><span className="row" style={{ gap: 3, flexWrap: "nowrap" }}>{(p.traits ?? []).slice(0, 1).map((t) => { const d = traitDef(t.id); return <span key={t.id} className={`badge ${d?.negative ? "bad" : ""}`} title={d?.desc} style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", display: "inline-block", lineHeight: "18px" }}>{d?.name ?? t.name}</span>; })}{(p.traits?.length ?? 0) > 1 && <span className="faint" style={{ fontSize: 11 }} title={p.traits!.slice(1).map((t) => traitDef(t.id)?.name ?? t.name).join(", ")}>+{p.traits!.length - 1}</span>}</span></td>
                    <td><Meter v={p.morale} width={40} /></td>
                    <td><Meter v={100 - p.fatigue} width={40} /></td>
                    <td>{inj ? <span className="badge bad">Cedera</span> : visa ? <span className="badge warn">Visa</span> : p.transferListed ? <span className="badge info">Dijual</span> : <span className="badge good">Fit</span>}</td>
                    <td className="num mono">{money(marketValue(p, g.date))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </Panel>
      )}
      {tab === "attrs" && (
        <Panel tight>
          <div className="table-wrap"><table className="t">
            <thead>
              <tr><th></th>{Object.entries(ATTR_GROUPS).map(([gname, keys]) => <th key={gname} colSpan={keys.length} className="center" style={{ borderLeft: "1px solid var(--line)" }}>{gname}</th>)}</tr>
              <tr><th>Pemain</th>{Object.values(ATTR_GROUPS).flat().map((k, i) => <th key={k} title={ATTR_LABEL[k]} className="center" style={i === 0 || k === "gameSense" || k === "composure" || k === "stamina" ? { borderLeft: "1px solid var(--line)" } : undefined}>{ATTR_LABEL[k].slice(0, 4)}</th>)}</tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.id} className="click" onClick={() => nav(`/player/${p.id}`)}>
                  <td><b>{p.handle}</b></td>
                  {Object.values(ATTR_GROUPS).flat().map((k) => <td key={k} className="center"><Attr v={p.attrs[k]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}
      {tab === "planner" && (
        <div className="grid g-side">
          <Panel tight title="Kontrak">
            <table className="t">
              <thead><tr><th>Pemain</th><th>Umur musim depan</th><th className="num">Gaji/tahun</th><th>Habis</th><th className="num">Buyout</th><th>Kepribadian</th></tr></thead>
              <tbody>
                {[...players].sort((a, b) => (a.contract?.end ?? "").localeCompare(b.contract?.end ?? "")).map((p) => (
                  <tr key={p.id} className="click" onClick={() => nav(`/player/${p.id}`)}>
                    <td><b>{p.handle}</b></td><td>{ageOn(p.birth, `${g.season + 1}-01-15`)}</td>
                    <td className="num mono">{money(p.contract?.wage ?? 0)}</td>
                    <td className={p.contract && p.contract.end <= `${g.season}-11-30` ? "warn" : ""}>{p.contract ? fmtDate(p.contract.end) : "–"}</td>
                    <td className="num mono">{money(p.contract?.buyout ?? 0)}</td>
                    <td className="muted">{personality(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="Kepatuhan aturan">
            <div className="kv">
              <span>Ukuran roster</span><span>{players.length} (6–10)</span>
              <span>Residen {g.world === "asli" && g.ruleset === "2027" ? teamHome(team) : "region"} di starter</span><span>{team.starters.filter((id) => !isImport(g, g.players[id], team)).length} (min. 3)</span>
              <span>Di bawah 18</span><span>{players.filter((p) => ageOn(p.birth, g.date) < 18).length}</span>
              <span>Total gaji pemain</span><span className="mono">{money(players.reduce((s, p) => s + (p.contract?.wage ?? 0), 0))}/thn</span>
              <span>Kontrak habis musim ini</span><span>{players.filter((p) => p.contract && p.contract.end <= `${g.season}-11-30`).length}</span>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
