import { chooseProgram, recommendProgram } from "../game/agenda";
import { snapshot, weekAhead } from "../game/daily";
import { delegated } from "../game/delegate";
import { forecast, matchProgram, PROGRAMS, type ProgramKey } from "../game/programs";
import { useG, useGame } from "../game/store";
import type { SessionKind } from "../game/types";
import { ChoiceCard, Dots } from "./Choice";

export const fatigueTone = (f: number) => (f > 55 ? "bad" : f > 45 ? "warn" : "good");

/** What a week gives the team, and how tired the starters are at the end of it. */
export function ForecastView({ week, intensity }: { week: SessionKind[][]; intensity: number }) {
  const g = useG();
  const f = forecast(week, intensity), now = Math.round(snapshot(g).fat), then = Math.round(weekAhead(g, week, intensity, now));
  return (
    <span className="fc">
      <Dots label="Mekanik" v={f.mekanik} /><Dots label="Taktik" v={f.taktik} /><Dots label="Kompak" v={f.kompak} /><Dots label="Map" v={f.strategi} />
      <span className="fc-foot">{f.hours} jam. Kelelahan {now} jadi <span className={fatigueTone(then)}>sekitar {then}</span></span>
    </span>
  );
}

export function ProgramCards({ onPick, agenda }: { onPick?: (text: string) => void; agenda?: boolean }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const rec = recommendProgram(g).key;
  const cur = matchProgram(g.teams[g.userTeamId].tactics.training)?.key;
  const list = [...PROGRAMS].sort((a, b) => Number(b.key === rec) - Number(a.key === rec));
  const pick = (k: ProgramKey) => { let t = ""; act((d, rng) => { t = chooseProgram(d, rng, k); }, { save: true }); onPick?.(t); };
  return (
    <div className="choices">
      {list.map((p) => (
        <ChoiceCard key={p.key} title={p.label} rec={p.key === rec} on={!agenda && p.key === cur} disabled={delegated(g, "latihan")} onClick={() => pick(p.key)}
          tag={agenda && p.key === cur ? <span className="badge">Minggu lalu</span> : <span className="faint">{p.when}</span>}>
          <span className="choice-t">{p.help}</span>
          <ForecastView week={p.week} intensity={p.intensity} />
        </ChoiceCard>
      ))}
    </div>
  );
}
