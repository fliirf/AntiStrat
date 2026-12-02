import { focusLabel } from "../game/skills";
import { Link } from "react-router-dom";
import { planSummary, trainingHours } from "../game/advance";
import { ageOn, dayName, fmtShort } from "../game/dates";
import { computeCA } from "../game/player";
import { useG, useGame } from "../game/store";
import { SESSION_LABEL } from "../game/tactics";
import { scrimLog, scrimSettings } from "../game/scrims";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import type { SessionKind, TrainingFocus } from "../game/types";
import { Meter, PageHead, Panel, Spark } from "../components/ui";
import { TravelPanel } from "../components/Travel";
import { WellbeingPanel } from "../components/Wellbeing";

const SESSIONS = Object.keys(SESSION_LABEL) as SessionKind[];
const FOCUS: Record<TrainingFocus, string> = { umum: "Umum", aim: "Mekanik", utility: "Utility & taktik", komunikasi: "Komunikasi", peran: "Peran", istirahat: "Istirahat" };

export function Training() {
  const g = useG();
  const act = useGame((s) => s.act);
  const team = g.teams[g.userTeamId];
  const plan = team.tactics.training;
  const sum = planSummary(team);
  const hours = trainingHours(team);
  const players = team.playerIds.map((id) => g.players[id]);
  const coaches = team.staffIds.map((id) => g.staff[id]).filter((s) => s.role === "aimCoach" || s.role === "tacticalCoach").length;
  const units = players.reduce((s, p) => s + (p.focus && p.focus !== "umum" ? 2 : 1) + (p.skillFocus ? 1 : 0), 0);
  const cap = coaches * 5 + 2;
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <>
      <PageHead title="Training & Performance Center" sub="Jadwal mingguan, fokus individu, dan kondisi fisik pemain" />
      <div className="col" style={{ gap: 14 }}>
        <Panel title="Jadwal mingguan" right={<span className={`badge ${hours > 50 ? "warn" : "good"}`}>~{hours} jam/minggu</span>}>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Sesi</th>{order.map((d) => <th key={d}>{dayName(d)}</th>)}</tr></thead>
            <tbody>
              {[0, 1].map((slot) => (
                <tr key={slot}>
                  <td className="muted">{slot === 0 ? "Siang" : "Malam"}</td>
                  {order.map((d) => (
                    <td key={d}>
                      <select value={plan.week[d][slot]} style={{ width: "100%", minWidth: 96 }} onChange={(e) => act((dg) => { dg.teams[dg.userTeamId].tactics.training.week[d][slot] = e.target.value as SessionKind; }, { save: true })}>
                        {SESSIONS.map((s) => <option key={s} value={s}>{SESSION_LABEL[s]}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="sp" />
          <div className="row" style={{ gap: 14 }}>
            <span className="muted">Intensitas</span>
            <input type="range" min={20} max={100} value={plan.intensity} className="grow" onChange={(e) => act((dg) => { dg.teams[dg.userTeamId].tactics.training.intensity = Number(e.target.value); })} onMouseUp={() => useGame.getState().save()} />
            <span className="mono">{plan.intensity}</span>
          </div>
        </Panel>
        <Panel title="Efek minggu ini">
          <div className="kv">
            <span>Scrim</span><span>{sum.scrims} sesi (chemistry, familiaritas)</span>
            <span>Playbook</span><span>{sum.playbook} sesi (familiaritas map)</span>
            <span>Bobot mekanik</span><span>{sum.mech.toFixed(1)}</span>
            <span>Bobot taktik</span><span>{sum.tact.toFixed(1)}</span>
            <span>Istirahat</span><span>{sum.rest} sesi</span>
            <span>Perhatian coach</span><span className={units > cap ? "warn" : ""}>{units}/{cap} unit</span>
          </div>
          <div className="sp" />
          {hours > 50 && <div className="note warn">Di atas 50 jam/minggu perkembangan melambat dan risiko cedera RSI naik.</div>}
          {units > cap && <div className="note warn" style={{ marginTop: 8 }}>Kapasitas coach terlampaui: efek latihan individu turun. Tambah coach atau kurangi fokus individu.</div>}
        </Panel>
      </div>
      <div className="sp" />
      <div className="grid g-side">
        <Panel title="Log scrim" tight>
          <table className="t"><tbody>
            {scrimLog(g).slice(0, 10).map((s, i) => { const t = g.teams[s.partner]; return (
              <tr key={i}><td className="faint" style={{ fontSize: 12 }}>{fmtShort(s.date)}</td><td>vs {t?.name ?? "?"}</td><td>{MAP_NAMES[s.map] ?? "-"}</td>
                <td className={`mono ${s.score[0] > s.score[1] ? "good" : s.map === "-" ? "" : "bad"}`}>{s.map === "-" ? "" : s.score.join(" - ")}</td><td className="faint" style={{ fontSize: 12 }}>{s.note}</td></tr>); })}
          </tbody></table>
          {!scrimLog(g).length && <div className="empty">Belum ada scrim. Setiap sesi Scrim di jadwal dimainkan sebagai satu map latihan tiap Senin.</div>}
        </Panel>
        <Panel title="Pengaturan scrim">
          <label className="f">Partner
            <select value={scrimSettings(g).partner} onChange={(e) => act((dg) => { scrimSettings(dg).partner = e.target.value; }, { save: true })}>
              <option value="auto">Otomatis (level setara, bukan lawan minggu ini)</option>
              {Object.values(g.teams).filter((t) => !t.tier && t.id !== team.id && t.region === team.region).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="sp" />
          <label className="f">Map latihan
            <select value={scrimSettings(g).map} onChange={(e) => act((dg) => { scrimSettings(dg).map = e.target.value; }, { save: true })}>
              <option value="auto">Otomatis (3 map prioritas)</option>
              {MAP_POOL.map((m) => <option key={m} value={m}>{MAP_NAMES[m]}</option>)}
            </select>
          </label>
          <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Menang scrim menaikkan familiaritas map lebih banyak. Partner ikut mendapat familiaritas di map itu, jadi scrim melawan lawan resmi ada untung-ruginya. Tim yang jauh lebih kuat bisa menolak.</div>
        </Panel>
        <TravelPanel />
        <WellbeingPanel />
      </div>
      <div className="sp" />
      <Panel title="Pemain" tight>
        <div className="table-wrap"><table className="t">
          <thead><tr><th>Pemain</th><th className="num">Umur</th><th>Fokus atribut</th><th>Latihan skill</th><th>Morale</th><th>Kebugaran</th><th>Kondisi</th><th>Tren CA</th><th className="num">Δ CA 3 bln</th></tr></thead>
          <tbody>
            {players.map((p) => {
              const h = p.caHistory;
              const d3 = h.length >= 2 ? computeCA(p) - h[Math.max(0, h.length - 4)].ca : 0;
              return (
                <tr key={p.id}>
                  <td><Link to={`/player/${p.id}`}><b>{p.handle}</b></Link></td>
                  <td className="num">{ageOn(p.birth, g.date)}</td>
                  <td>
                    <select value={p.focus ?? "umum"} onChange={(e) => act((dg) => { dg.players[p.id].focus = e.target.value as TrainingFocus; }, { save: true })}>
                      {Object.entries(FOCUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </td>
                  <td style={{ fontSize: 12 }}>{p.skillFocus ? <Link to={`/player/${p.id}`}>{focusLabel(p.skillFocus)}{p.skillFocus.kind === "trait" ? ` · ${Math.round(p.skillFocus.prog)}%` : ` · ${p.skillFocus.prog.toFixed(1)}`}</Link> : <Link className="faint" to={`/player/${p.id}`}>Atur →</Link>}</td>
                  <td><Meter v={p.morale} /></td>
                  <td><Meter v={100 - p.fatigue} /></td>
                  <td>{p.injuryUntil && p.injuryUntil > g.date ? <span className="badge bad">{p.injuryNote} · {fmtShort(p.injuryUntil)}</span> : p.fatigue > 65 ? <span className="badge warn">Lelah</span> : <span className="badge good">Fit</span>}</td>
                  <td><Spark values={h.map((x) => x.ca)} w={90} h={22} /></td>
                  <td className={`num mono ${d3 > 0 ? "good" : d3 < 0 ? "bad" : "faint"}`}>{d3 > 0 ? "+" : ""}{d3}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </Panel>
    </>
  );
}
