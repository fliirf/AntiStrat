import { useState } from "react";
import { ALL_AGENTS, MAP_NAMES, PATCH, agentClass } from "../game/data/agents";
import { CLASS_LABEL } from "../game/player";
import { mapStrength } from "../game/sim";
import { useG, useGame } from "../game/store";
import { autoComp, SLIDERS } from "../game/tactics";
import { Attr, Bar, PageHead, Panel, Tabs } from "../components/ui";
import { StyleMatchup } from "../components/StyleMatchup";
import { nextUserFixture } from "../game/competition";

export function Tactics() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [tab, setTab] = useState<"comp" | "veto" | "identity">("comp");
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
      <Tabs tabs={[["comp", "Komposisi agent"], ["veto", "Pick-ban & map pool"], ["identity", "Identitas tim"]]} value={tab} onChange={setTab} />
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
