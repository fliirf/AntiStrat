import { Link } from "react-router-dom";
import { useG, useGame } from "../game/store";
import { canBreak, canPsych, canTeamOff, giveBreak, PSYCH_COST, psychSession, stressLabel, stressOf, teamDayOff } from "../game/wellbeing";
import { Meter, Panel } from "./ui";

/** Training: mental load per player and what the manager can do about it. */
export function WellbeingPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId];
  const ps = t.playerIds.map((id) => g.players[id]).filter(Boolean).sort((a, b) => stressOf(b) - stressOf(a));
  const hasPsych = t.staffIds.some((id) => g.staff[id]?.role === "psychologist");
  return (
    <Panel title="Kesehatan mental" right={<button className="btn sm ghost" disabled={!canTeamOff(g)} title="Semua pemain: beban mental -10, fatigue -10, familiaritas playbook sedikit turun. Sekali tiap 2 minggu."
      onClick={() => act((d) => teamDayOff(d), { save: true })}>Libur tim</button>} tight>
      <table className="t"><tbody>
        {ps.map((p) => {
          const s = stressOf(p);
          const out = p.injuryUntil && p.injuryUntil > g.date && p.injuryNote?.startsWith("Burnout");
          return (
            <tr key={p.id}>
              <td><Link to={`/player/${p.id}`}>{p.handle}</Link></td>
              <td style={{ width: 90 }}><Meter v={100 - s} width={70} /></td>
              <td className={s >= 70 ? "bad" : s >= 50 ? "warn" : "faint"} style={{ fontSize: 12 }}>{out ? "Burnout, rehat" : stressLabel(s)} <span className="mono">{Math.round(s)}</span></td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <button className="btn sm ghost" disabled={!canBreak(g, p)} title="Beban mental -25, fatigue -15. Sedikit karat di map. Sekali tiap 3 minggu." onClick={() => act((d) => giveBreak(d, p.id), { save: true })}>Libur</button>{" "}
                <button className="btn sm ghost" disabled={!canPsych(g, p)} title={hasPsych ? "Sesi dengan psikolog tim. Sekali seminggu." : `Tidak ada psikolog di staf: sesi luar $${PSYCH_COST / 1000}k.`} onClick={() => act((d) => psychSession(d, p.id), { save: true })}>Psikolog</button>
              </td>
            </tr>
          );
        })}
      </tbody></table>
      <div className="faint" style={{ fontSize: 12, padding: "8px 12px" }}>Beban mental naik dari jam latihan di atas 50, jadwal padat, rentetan kalah, morale rendah, jet lag, dan kewajiban sponsor. Di atas 55 performa turun; bertahan di atas 85 bisa berujung burnout beberapa minggu.{hasPsych ? "" : " Psikolog di staf mempercepat pemulihan."}</div>
    </Panel>
  );
}
