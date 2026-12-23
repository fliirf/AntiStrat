import { useState } from "react";
import { ALL_AGENTS, MAP_NAMES, PATCH, agentClass } from "../game/data/agents";
import { CLASS_LABEL } from "../game/player";
import { mapStrength } from "../game/sim";
import { useG, useGame } from "../game/store";
import { autoComp, SLIDERS } from "../game/tactics";
import { Attr, Bar, PageHead, Panel, Portrait, Tabs } from "../components/ui";
import { StyleMatchup } from "../components/StyleMatchup";
import { GamePlanEditor } from "../components/GamePlan";
import { INSTRUCTIONS } from "../game/style";
import { Choice } from "../components/RoundCard";
import type { Instruction, SliderKey } from "../game/types";
import { nextUserFixture } from "../game/competition";

/** Whole identities in one click; the sliders stay available for fine tuning. */
const PRESETS: { label: string; help: string; s: Record<SliderKey, number> }[] = [
  { label: "Seimbang", help: "Tidak menonjol, sulit dibaca lawan.", s: { tempo: 50, agresiDefense: 45, utilityUse: 50, info: 55, rotasi: 50, jarakTrade: 40, lurk: 35, ekonomi: 55, operator: 50 } },
  { label: "Menekan", help: "Attack cepat, defense maju. Bagus lawan tim pasif.", s: { tempo: 80, agresiDefense: 75, utilityUse: 75, info: 40, rotasi: 60, jarakTrade: 35, lurk: 25, ekonomi: 35, operator: 45 } },
  { label: "Sabar", help: "Main info, tunggu lawan salah. Bagus lawan tim agresif.", s: { tempo: 22, agresiDefense: 28, utilityUse: 35, info: 80, rotasi: 35, jarakTrade: 35, lurk: 45, ekonomi: 70, operator: 60 } },
  { label: "Licik", help: "Lurk dan pancingan. Bagus lawan tim yang cepat rotasi.", s: { tempo: 40, agresiDefense: 45, utilityUse: 45, info: 65, rotasi: 45, jarakTrade: 55, lurk: 80, ekonomi: 55, operator: 50 } },
];

export function Tactics() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [tab, setTab] = useState<"cards" | "comp" | "roles" | "veto" | "identity">("cards");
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
      <PageHead title="Strategi" sub="Pilih kartu andalan per map. IGL memanggilnya saat match, dan kamu bisa memilih sendiri tiap ronde dari bangku." />
      <Tabs tabs={[["cards", "Kartu taktik"], ["comp", "Komposisi agent"], ["roles", "Peran pemain"], ["veto", "Pick-ban"], ["identity", "Gaya tim"]]} value={tab} onChange={setTab} />
      {tab === "cards" && (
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
                      <td className="num"><Attr v={prof} />{prof < 12 && <span className="warn" style={{ marginLeft: 6, fontSize: 13 }}>penalti</span>}</td>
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
            <thead><tr><th>#</th><th>Map</th><th>Kekuatan tim</th><th>Familiaritas map</th><th></th></tr></thead>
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
          <div className="panel-b faint" style={{ fontSize: 13 }}>Dipakai sebagai saran di layar veto hari pertandingan. Familiaritas naik dari latihan dan scrim.</div>
        </Panel>
      )}
      {tab === "roles" && (
        <div className="roles">
          {starters.map((p) => {
            const ins = t.instructions?.[p.id] ?? "bebas";
            return (
              <div key={p.id} className="role">
                <Portrait p={p} size={56} />
                <div><b>{p.handle}</b><div className="faint">Agresi {Math.round(p.attrs.agresi)} · Teamwork {Math.round(p.attrs.teamwork)} · Composure {Math.round(p.attrs.composure)}</div></div>
                <div className="col" style={{ gap: 5 }}>
                  <Choice<Instruction> label={`Peran ${p.handle}`} value={ins} options={INSTRUCTIONS.map((x) => [x.key, x.label])}
                    onChange={(v) => act((d) => { const tt = d.teams[d.userTeamId].tactics; tt.instructions ??= {}; tt.instructions[p.id] = v; }, { save: true })} />
                  <span className="muted">{INSTRUCTIONS.find((x) => x.key === ins)?.help}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {tab === "identity" && (
        <div className="grid g-side">
        <Panel title="Gaya tim">
          <div className="presets">
            {PRESETS.map((x) => {
              const on = (Object.keys(x.s) as SliderKey[]).every((k) => t.sliders[k] === x.s[k]);
              return <button key={x.label} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => act((d) => { Object.assign(d.teams[d.userTeamId].tactics.sliders, x.s); }, { save: true })}><b>{x.label}</b><span>{x.help}</span></button>;
            })}
          </div>
          <details className="more"><summary>Atur sendiri secara rinci</summary>
          <div className="grid g2" style={{ gap: 18 }}>
            {SLIDERS.map((s) => (
              <div key={s.key} className="col" style={{ gap: 4 }}>
                <div className="row between"><b>{s.label}</b><span className="mono faint">{t.sliders[s.key]}</span></div>
                <input type="range" min={0} max={100} value={t.sliders[s.key]} onChange={(e) => act((d) => { d.teams[d.userTeamId].tactics.sliders[s.key] = Number(e.target.value); })} onMouseUp={() => useGame.getState().save()} />
                <div className="row between faint" style={{ fontSize: 13 }}><span>{s.lo}</span><span>{s.hi}</span></div>
                <div className="muted" style={{ fontSize: 13 }}>{s.help}</div>
              </div>
            ))}
          </div>
          </details>
        </Panel>
        <Panel title="Lawan berikutnya">
          {(() => {
            const f = nextUserFixture(g);
            if (!f) return <div className="empty">Belum ada jadwal.</div>;
            const opp = g.teams[f.home === team.id ? f.away : f.home];
            return <StyleMatchup g={g} me={team} opp={opp} mapId={map} />;
          })()}
          <div className="faint" style={{ fontSize: 13, marginTop: 10 }}>Ekonomi mengatur kapan tim force buy, jarak trade mengatur trade vs duel pembuka, operator memperkuat hold defense. Gaya ekstrem lebih mudah dibaca analis lawan dan butuh familiaritas map ≥ 60.</div>
        </Panel>
        </div>
      )}
    </>
  );
}
