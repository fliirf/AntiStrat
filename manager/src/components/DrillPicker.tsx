import { daily } from "../game/daily";
import { delegated } from "../game/delegate";
import { APPROACHES, isAtkCard, masteryOf, SETUPS, type CardKey } from "../game/gameplan";
import { MAX_DRILL, suggestDrill } from "../game/drills";
import { useG, useGame } from "../game/store";

/** Round cards the playbook sessions and strategy scrims repeat. */
export function DrillPicker() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId], cur = g.daily?.drill ?? [], tip = suggestDrill(g), held = delegated(g, "latihan");
  const set = (v: CardKey[] | undefined) => act((d) => { daily(d).drill = v?.length ? v : undefined; }, { save: true });
  const row = (label: string, keys: CardKey[]) => (
    <div className="pc-row"><span className="muted">{label}</span>
      <div className="chips" role="group" aria-label={label}>{keys.map((k) => { const on = cur.includes(k), m = Math.round(masteryOf(t, k)); return (
        <button key={k} type="button" aria-pressed={on} className={on ? "on" : ""} disabled={held || (!on && cur.length >= MAX_DRILL)} title={(isAtkCard(k) ? APPROACHES[k] : SETUPS[k]).help} onClick={() => set(on ? cur.filter((x) => x !== k) : [...cur, k])}><b>{(isAtkCard(k) ? APPROACHES[k] : SETUPS[k]).label}</b><span className={`mono ${m >= 70 ? "good" : m < 50 ? "bad" : "warn"}`}>{m}</span></button>); })}</div></div>
  );
  return (
    <div className="col" style={{ gap: 12 }}>
      {row("Serangan", Object.keys(APPROACHES) as CardKey[])}
      {row("Pertahanan", Object.keys(SETUPS) as CardKey[])}
      <div className="row wrap between"><span className="faint">{cur.length ? "Kartu yang tidak dilatih pelan-pelan turun ke level awalnya." : `Pilih sampai ${MAX_DRILL} kartu. Tanpa pilihan, semua kartu naik merata tapi pelan.`} Angkanya seberapa terlatih, 0 sampai 100.</span>
        {!held && tip.length > 0 && tip.join() !== cur.join() && <button className="btn sm" onClick={() => set(tip)}>Pakai saran staf: {tip.map((k) => (isAtkCard(k) ? APPROACHES[k] : SETUPS[k]).label).join(" dan ")}</button>}</div>
    </div>
  );
}
