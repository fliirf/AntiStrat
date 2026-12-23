import { Link } from "react-router-dom";
import { daily } from "../game/daily";
import { guide, phase, phaseTasks } from "../game/phase";
import { useG, useGame } from "../game/store";
import { Icon } from "./icons";
import { Panel } from "./ui";

function Steps({ list }: { list: { key: string; label: string; sub: string; to: string; done: boolean; tag?: string }[] }) {
  return (
    <ul className="steps">
      {list.map((x) => (
        <li key={x.key} className={x.done ? "done" : ""}>
          <Link to={x.to}>
            <span className="tick" aria-hidden="true">{x.done && <Icon name="check" size={14} />}</span>
            <span className="grow"><b>{x.label}</b>{!x.done && <span className="sub">{x.sub}</span>}</span>
            {x.tag && <span className="badge">{x.tag}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Where the club is in the year and what should be in order. */
export function PhasePanel() {
  const g = useG();
  if (g.unemployed) return null;
  const p = phase(g), tasks = phaseTasks(g), done = tasks.filter((t) => t.done).length;
  return (
    <Panel title={p.label} right={<span className="muted">{done} dari {tasks.length} beres</span>} tight>
      <div className="phase-goal">{p.goal}{p.target && p.days !== undefined && <span className="faint"> {p.days <= 0 ? "Hari ini" : `${p.days} hari menuju`} {p.target.name}.</span>}</div>
      <Steps list={tasks.map((t) => ({ ...t, sub: t.why, tag: t.staff ? "Dipegang staf" : undefined }))} />
    </Panel>
  );
}

/** First steps for a new manager. Disappears when they are done or dismissed. */
export function GuidePanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const list = guide(g);
  if (!list) return null;
  const next = list.find((s) => !s.done)!;
  return (
    <Panel title="Langkah pertamamu" right={<button className="btn sm ghost" onClick={() => act((d) => { daily(d).guideOff = true; }, { save: true })}>Sudah paham, sembunyikan</button>} tight>
      <div className="phase-goal">Ikuti urutan ini kalau baru mulai. Sekarang: <b>{next.label.toLowerCase()}</b>.</div>
      <Steps list={list.map((s) => ({ ...s, sub: s.help }))} />
    </Panel>
  );
}
