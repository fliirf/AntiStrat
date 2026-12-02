import { useState } from "react";
import { Link } from "react-router-dom";
import { ageOn, fmtShort } from "../game/dates";
import { addMentor, canMentor, captainOf, captainScore, endMentor, iglOf, iglScore, mentorships, setCaptain, setIgl } from "../game/leadership";
import { useG, useGame } from "../game/store";
import { Panel } from "./ui";

/** Dynamics: choose the in-game leader and captain, and pair mentors with young players. */
export function LeadershipPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId];
  const squad = t.playerIds.map((id) => g.players[id]).filter(Boolean);
  const starters = t.starters.map((id) => g.players[id]).filter(Boolean);
  const igl = iglOf(g, t), cap = captainOf(g, t);
  const [mentor, setMentor] = useState("");
  const [mentee, setMentee] = useState("");
  const block = mentor && mentee ? canMentor(g, mentor, mentee) : "Pilih mentor dan pemain muda.";
  const pairs = mentorships(g);
  const young = squad.filter((p) => ageOn(p.birth, g.date) <= 23);
  return (
    <Panel title="Kepemimpinan">
      <div className="kv">
        <span>IGL</span>
        <span><select value={t.igl ?? ""} onChange={(e) => act((d) => setIgl(d, e.target.value || undefined), { save: true })}>
          <option value="">Otomatis ({igl?.handle ?? "-"})</option>
          {starters.map((p) => <option key={p.id} value={p.id}>{p.handle} · calling {iglScore(p).toFixed(1)}</option>)}
        </select></span>
        <span>Kapten</span>
        <span><select value={t.captain ?? ""} onChange={(e) => act((d) => setCaptain(d, e.target.value || undefined), { save: true })}>
          <option value="">Otomatis ({cap?.handle ?? "-"})</option>
          {squad.map((p) => <option key={p.id} value={p.id}>{p.handle} · {captainScore(p).toFixed(1)}</option>)}
        </select></span>
      </div>
      <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>
        IGL yang kuat menaikkan performa kelima starter. Pemain yang bukan IGL alami dan leadership-nya di bawah 15 main lebih buruk saat dipaksa calling.
        Kapten yang semangat menjaga morale rekan; kapten yang murung menular.
      </div>
      {igl && igl.primaryRole !== "igl" && igl.attrs.leadership < 15 && <div className="note warn" style={{ marginTop: 8 }}>{igl.handle} bukan IGL alami: performa pribadinya turun karena beban calling.</div>}
      <div style={{ borderTop: "1px solid var(--line)", marginTop: 10, paddingTop: 8 }}>
        <b>Mentoring</b>
        {pairs.map((m) => (
          <div key={m.mentee} className="list-item" style={{ fontSize: 13 }}>
            <span className="grow"><Link to={`/player/${m.mentor}`}>{g.players[m.mentor].handle}</Link> → <Link to={`/player/${m.mentee}`}>{g.players[m.mentee].handle}</Link> <span className="faint">sejak {fmtShort(m.since)}</span></span>
            <button className="btn sm ghost" onClick={() => act((d) => endMentor(d, m.mentee), { save: true })}>Akhiri</button>
          </div>
        ))}
        {young.length === 0 ? <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>Tidak ada pemain 23 tahun ke bawah.</div> : (
          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
            <select value={mentor} onChange={(e) => setMentor(e.target.value)}><option value="">Mentor</option>{squad.map((p) => <option key={p.id} value={p.id}>{p.handle} ({ageOn(p.birth, g.date)})</option>)}</select>
            <select value={mentee} onChange={(e) => setMentee(e.target.value)}><option value="">Pemain muda</option>{young.map((p) => <option key={p.id} value={p.id}>{p.handle} ({ageOn(p.birth, g.date)})</option>)}</select>
            <button className="btn sm" disabled={!!block} title={block ?? ""} onClick={() => { act((d) => addMentor(d, mentor, mentee), { save: true }); setMentee(""); }}>Pasangkan</button>
          </div>
        )}
        {mentor && mentee && block && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{block}</div>}
        <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>Mentor menularkan kebiasaan (profesionalisme dan temperamen, baik atau buruk), sedikit pemahaman taktik, dan kadang trait.</div>
      </div>
    </Panel>
  );
}
