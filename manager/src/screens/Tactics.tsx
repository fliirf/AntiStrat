import { useState } from "react";
import { ALL_AGENTS, MAP_NAMES, PATCH, agentClass } from "../game/data/agents";
import { CLASS_LABEL } from "../game/player";
import { mapStrength } from "../game/sim";
import { useG, useGame } from "../game/store";
import { autoComp, SLIDERS } from "../game/tactics";
import { Attr, Bar, PageHead, Panel, Tabs } from "../components/ui";
import { StyleMatchup } from "../components/StyleMatchup";
import { GamePlanEditor } from "../components/GamePlan";
import { INSTRUCTIONS, PLAN_GROUPS, ROUND_PLANS } from "../game/style";
import { oppReport, planLabel } from "../game/talks";
import type { Instruction } from "../game/types";
import { nextUserFixture } from "../game/competition";

export function Tactics() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [tab, setTab] = useState<"comp" | "gameplan" | "veto" | "identity" | "playbook">("comp");
  const team = g.teams[g.userTeamId];
  const t = team.tactics;
  const [map, setMap] = useState(t.mapPriority[0]);
  const starters = team.starters.map((id) => g.players[id]);
  const comp = t.comps[map] ?? {};
  const agentsUsed = Object.values(comp);
  const dupes = agentsUsed.filter((a, i) => agentsUsed.indexOf(a) !== i);
  const classes = agentsUsed.map(agentClass);
  return (
    <>
      <PageHead title="Strategi" sub="Komposisi agent per map, prioritas pick-ban, dan identitas tim" />
      <Tabs tabs={[["comp", "Komposisi agent"], ["gameplan", "Game plan"], ["veto", "Pick-ban & map pool"], ["identity", "Identitas tim"], ["playbook", "Playbook & instruksi"]]} value={tab} onChange={setTab} />
      {tab === "gameplan" && (
        <>
          <div className="row" style={{ gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
            {t.mapPriority.map((m) => <button key={m} className={`btn sm ${m === map ? "primary" : "ghost"}`} onClick={() => setMap(m)}>{MAP_NAMES[m]}</button>)}
          </div>
          <GamePlanEditor map={map} />
        </>
      )}
      {tab === "comp" && (
        <div className="grid g-side">
          <Panel title={
            <span className="row">Map <select value={map} onChange={(e) => setMap(e.target.value)}>{t.mapPriority.map((m) => <option key={m} value={m}>{MAP_NAMES[m]}</option>)}</select></span>
          } right={<button className="btn sm" onClick={() => act((d) => { const tt = d.teams[d.userTeamId]; tt.tactics.comps[map] = autoComp(map, tt.starters.map((id) => d.players[id])); }, { save: true })}>Isi otomatis</button>} tight>
            <table className="t">
              <thead><tr><th>Pemain</th><th>Kelas utama</th><th>Agent</th><th className="num">Kemahiran agent</th><th className="num">Kemahiran map</th></tr></thead>
              <tbody>
                {starters.map((p) => {
                  const ag = comp[p.id] ?? "";
                  const prof = p.agents[ag] ?? 2;
                  return (
                    <tr key={p.id}>
                      <td><b>{p.handle}</b></td>
                      <td className="muted">{CLASS_LABEL[p.cls]}</td>
                      <td>
                        <select value={ag} onChange={(e) => act((d) => { const c = d.teams[d.userTeamId].tactics.comps; c[map] = { ...(c[map] ?? {}), [p.id]: e.target.value }; }, { save: true })}>
                          <option value="">–</option>
                          {[...ALL_AGENTS].sort((a, b) => (p.agents[b] ?? 0) - (p.agents[a] ?? 0)).map((a) => <option key={a} value={a}>{a} ({Math.round(p.agents[a] ?? 2)})</option>)}
                        </select>
                        {dupes.includes(ag) && <span className="badge bad" style={{ marginLeft: 6 }}>Ganda</span>}
                      </td>
                      <td className="num"><Attr v={prof} />{prof < 12 && <span className="warn" style={{ marginLeft: 6, fontSize: 12 }}>penalti</span>}</td>
                      <td className="num"><Attr v={p.maps[map] ?? 8} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
            <Panel title="Keseimbangan komposisi">
              <div className="col" style={{ gap: 6 }}>
                {(["duelist", "initiator", "controller", "sentinel"] as const).map((c) => (
                  <div key={c} className="row between"><span>{CLASS_LABEL[c]}</span><span className="mono">{classes.filter((x) => x === c).length}</span></div>
                ))}
                {!classes.includes("controller") && <div className="note warn">Tanpa controller: eksekusi tanpa smoke sangat berisiko.</div>}
                {dupes.length > 0 && <div className="note bad">Agent tidak boleh dipakai dua pemain.</div>}
              </div>
            </Panel>
            <Panel title="Kekuatan agent di patch">
              <div className="col" style={{ gap: 4 }}>
                {agentsUsed.filter(Boolean).map((a) => (
                  <div key={a} className="row between"><span>{a}</span><span className={`mono ${(PATCH.strength[a] ?? 1) >= 1.02 ? "good" : (PATCH.strength[a] ?? 1) <= 0.97 ? "bad" : "muted"}`}>×{(PATCH.strength[a] ?? 1).toFixed(2)}</span></div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}
      {tab === "veto" && (
        <Panel title="Prioritas map (atas = paling ingin dipick, bawah = dibanned)" tight>
          <table className="t">
            <thead><tr><th>#</th><th>Map</th><th>Kekuatan tim</th><th>Familiaritas playbook</th><th></th></tr></thead>
            <tbody>
              {t.mapPriority.map((m, i) => (
                <tr key={m}>
                  <td className="faint">{i + 1}</td><td><b>{MAP_NAMES[m]}</b></td>
                  <td style={{ width: 200 }}><div className="row"><div className="grow"><Bar v={mapStrength(g, team, m)} max={20} /></div><span className="mono faint">{mapStrength(g, team, m).toFixed(1)}</span></div></td>
                  <td style={{ width: 200 }}><div className="row"><div className="grow"><Bar v={t.familiarity[m] ?? 0} /></div><span className="mono faint">{Math.round(t.familiarity[m] ?? 0)}</span></div></td>
                  <td className="right">
                    <button className="btn sm ghost" disabled={i === 0} onClick={() => act((d) => { const a = d.teams[d.userTeamId].tactics.mapPriority; [a[i - 1], a[i]] = [a[i], a[i - 1]]; }, { save: true })}>↑</button>
                    <button className="btn sm ghost" disabled={i === t.mapPriority.length - 1} onClick={() => act((d) => { const a = d.teams[d.userTeamId].tactics.mapPriority; [a[i + 1], a[i]] = [a[i], a[i + 1]]; }, { save: true })}>↓</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="panel-b faint" style={{ fontSize: 12 }}>Dipakai sebagai saran di layar veto hari pertandingan. Familiaritas naik dari sesi playbook dan scrim di Training.</div>
        </Panel>
      )}
      {tab === "playbook" && (() => {
        const f = nextUserFixture(g);
        const rep = f ? oppReport(g, team, g.teams[f.home === team.id ? f.away : f.home]) : null;
        const planOpts = (gi: number) => PLAN_GROUPS[gi].keys.map((k) => <option key={k} value={k === "identitas" ? "" : k}>{ROUND_PLANS.find((x) => x.key === k)!.label}</option>);
        return (
          <div className="grid g-side">
            <Panel title="Playbook per map" right={<span className="faint" style={{ fontSize: 12 }}>Rencana default tiap side, ditimpa kalau kamu memanggil rencana saat match</span>} tight>
              <table className="t">
                <thead><tr><th>Map</th><th>Attack</th><th>Defense</th><th className="num">Familiaritas</th></tr></thead>
                <tbody>
                  {t.mapPriority.map((m) => {
                    const pb = t.playbook?.[m] ?? {};
                    const set = (side: "atk" | "def", v: string) => act((d) => { const tt = d.teams[d.userTeamId].tactics; tt.playbook ??= {}; tt.playbook[m] = { ...(tt.playbook[m] ?? {}), [side]: v || undefined }; }, { save: true });
                    return (
                      <tr key={m}>
                        <td><b>{MAP_NAMES[m]}</b></td>
                        <td><select value={pb.atk ?? ""} onChange={(e) => set("atk", e.target.value)} title="Rencana attack default di map ini">{planOpts(0)}</select></td>
                        <td><select value={pb.def ?? ""} onChange={(e) => set("def", e.target.value)} title="Rencana defense default di map ini">{planOpts(1)}</select></td>
                        <td className="num mono" title="Rencana ekstrem butuh familiaritas ≥ 60 supaya eksekusinya rapi">{Math.round(t.familiarity[m] ?? 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="panel-b faint" style={{ fontSize: 12 }}>Rencana yang tajam (eksekusi cepat, lurk, defense agresif) lebih mudah berantakan di map dengan familiaritas rendah dan lebih mudah dibaca analis lawan.</div>
            </Panel>
            <div className="col" style={{ gap: 14 }}>
              <Panel title="Instruksi pemain" tight>
                <table className="t"><tbody>
                  {starters.map((p) => (
                    <tr key={p.id}>
                      <td><b>{p.handle}</b><div className="faint" style={{ fontSize: 11 }}>Agresi {Math.round(p.attrs.agresi)} · Teamwork {Math.round(p.attrs.teamwork)} · Composure {Math.round(p.attrs.composure)}</div></td>
                      <td className="right">
                        <select style={{ maxWidth: 170 }} value={t.instructions?.[p.id] ?? "bebas"} title={INSTRUCTIONS.find((x) => x.key === (t.instructions?.[p.id] ?? "bebas"))?.help}
                          onChange={(e) => act((d) => { const tt = d.teams[d.userTeamId].tactics; tt.instructions ??= {}; tt.instructions[p.id] = e.target.value as Instruction; }, { save: true })}>
                          {INSTRUCTIONS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody></table>
                <div className="panel-b col" style={{ gap: 3, fontSize: 12 }}>
                  {INSTRUCTIONS.slice(1).map((x) => <div key={x.key} className="faint"><b>{x.label}:</b> {x.help}</div>)}
                </div>
              </Panel>
              <Panel title="Saran analis">
                {!rep ? <div className="empty">Rekrut analis untuk saran rencana melawan lawan berikutnya.</div> : (
                  <div className="col" style={{ gap: 4, fontSize: 13 }}>
                    <div>Attack: <b>{planLabel(rep.attackPlan)}</b></div>
                    <div>Defense: <b>{planLabel(rep.defensePlan)}</b></div>
                    <div className="faint" style={{ fontSize: 12 }}>Untuk map {MAP_NAMES[t.mapPriority[0]]}. Akurasi {Math.round(rep.quality * 100)}%.</div>
                  </div>
                )}
              </Panel>
            </div>
          </div>
        );
      })()}
      {tab === "identity" && (
        <div className="grid g-side">
        <Panel title="Identitas tim" right={<span className="faint" style={{ fontSize: 12 }}>Dipakai engine: gaya saling melawan, tidak ada setelan terbaik</span>}>
          <div className="grid g2" style={{ gap: 18 }}>
            {SLIDERS.map((s) => (
              <div key={s.key} className="col" style={{ gap: 4 }}>
                <div className="row between"><b>{s.label}</b><span className="mono faint">{t.sliders[s.key]}</span></div>
                <input type="range" min={0} max={100} value={t.sliders[s.key]} onChange={(e) => act((d) => { d.teams[d.userTeamId].tactics.sliders[s.key] = Number(e.target.value); })} onMouseUp={() => useGame.getState().save()} />
                <div className="row between faint" style={{ fontSize: 11.5 }}><span>{s.lo}</span><span>{s.hi}</span></div>
                <div className="muted" style={{ fontSize: 12 }}>{s.help}</div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Lawan berikutnya">
          {(() => {
            const f = nextUserFixture(g);
            if (!f) return <div className="empty">Belum ada jadwal.</div>;
            const opp = g.teams[f.home === team.id ? f.away : f.home];
            return <StyleMatchup g={g} me={team} opp={opp} mapId={map} />;
          })()}
          <div className="faint" style={{ fontSize: 12, marginTop: 10 }}>Ekonomi mengatur kapan tim force buy, jarak trade mengatur trade vs duel pembuka, operator memperkuat hold defense. Gaya ekstrem lebih mudah dibaca analis lawan dan butuh familiaritas playbook ≥ 60.</div>
        </Panel>
        </div>
      )}
    </>
  );
}
