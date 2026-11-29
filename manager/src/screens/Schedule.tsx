import { useState } from "react";
import { Link } from "react-router-dom";
import { compById, userFixtures } from "../game/competition";
import { addDays, dayName, fmtDate, iso, monthName, toDate } from "../game/dates";
import { useG } from "../game/store";
import { Crest, PageHead, Panel } from "../components/ui";

export function Schedule() {
  const g = useG();
  const d0 = toDate(g.date);
  const [ym, setYm] = useState<[number, number]>([d0.getUTCFullYear(), d0.getUTCMonth()]);
  const first = new Date(Date.UTC(ym[0], ym[1], 1));
  const startOffset = (first.getUTCDay() + 6) % 7; // Monday first
  const gridStart = addDays(iso(first), -startOffset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const mine = userFixtures(g);
  const team = g.teams[g.userTeamId];
  const move = (n: number) => { const m = ym[1] + n; setYm([ym[0] + Math.floor(m / 12), ((m % 12) + 12) % 12]); };
  return (
    <>
      <PageHead title="Jadwal" sub={`Kalender VCT ${g.season}`} right={<><button className="btn" onClick={() => move(-1)}>←</button><b style={{ minWidth: 140, textAlign: "center" }}>{monthName(ym[1])} {ym[0]}</b><button className="btn" onClick={() => move(1)}>→</button></>} />
      <div className="grid g-side">
        <div className="cal">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="dh">{dayName(d).slice(0, 3)}</div>)}
          {days.map((d) => {
            const out = toDate(d).getUTCMonth() !== ym[1];
            const fx = mine.filter((f) => f.date === d);
            const comps = g.comps.filter((c) => (!c.region || c.region === g.region) && (c.start === d || c.end === d));
            const lock = g.comps.find((c) => c.rosterLock && c.rosterLock[0] === d);
            return (
              <div key={d} className={`d ${out ? "out" : ""} ${d === g.date ? "today" : ""}`}>
                <span className="n">{toDate(d).getUTCDate()}</span>
                {fx.map((f) => {
                  const opp = g.teams[f.home === team.id ? f.away : f.home];
                  const res = f.result ? (f.result.winner === team.id ? " ✓" : " ✗") : "";
                  return <Link key={f.id} to={`/match/${f.id}`} className="ev match">vs {opp.short}{res}</Link>;
                })}
                {comps.map((c) => <span key={c.id} className="ev comp">{c.start === d ? "▶" : "■"} {c.short}</span>)}
                {lock && <span className="ev lock">🔒 Roster lock</span>}
              </div>
            );
          })}
        </div>
        <Panel title="Match tim" tight>
          {mine.map((f) => {
            const opp = g.teams[f.home === team.id ? f.away : f.home];
            const won = f.result && f.result.winner === team.id;
            return (
              <Link key={f.id} to={`/match/${f.id}`} className="list-item">
                <span className="faint" style={{ width: 70, fontSize: 12 }}>{fmtDate(f.date)}</span>
                <Crest team={opp} size="sm" />
                <span className="grow ellipsis">{opp.name}<div className="faint" style={{ fontSize: 11 }}>{compById(g, f.compId)?.short} · {f.round}</div></span>
                {f.result ? <span className={`badge ${won ? "good" : "bad"}`}>{f.home === team.id ? f.result.score.join("-") : [...f.result.score].reverse().join("-")}</span> : <span className="badge">Bo{f.bestOf}</span>}
              </Link>
            );
          })}
        </Panel>
      </div>
    </>
  );
}
