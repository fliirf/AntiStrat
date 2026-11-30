import { useState } from "react";
import { AGENTS, ALL_AGENTS, MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { focusBlock, focusLabel, profGain, setFocus, traitWeeks } from "../game/skills";
import { useG, useGame } from "../game/store";
import { GROUP_LABEL, MAX_TRAITS, traitDef, trainOptions } from "../game/traits";
import type { Player, SkillFocus } from "../game/types";
import { Bar, Panel } from "./ui";

/** Trait chips with descriptions (any player). */
export function TraitPanel({ p }: { p: Player }) {
  const list = (p.traits ?? []).map((t) => traitDef(t.id)).filter(Boolean);
  return (
    <Panel title="Trait" right={<span className="faint" style={{ fontSize: 12 }}>{list.length}/{MAX_TRAITS}</span>}>
      {!list.length ? <div className="muted">Belum ada trait menonjol.</div> : (
        <div className="col" style={{ gap: 8 }}>
          {list.map((d) => (
            <div key={d!.id} className="row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className={`badge ${d!.negative ? "bad" : d!.trainable ? "" : "accent"}`} style={{ minWidth: 120, justifyContent: "center" }}>{d!.name}</span>
              <span className="muted" style={{ fontSize: 12 }}>{d!.desc}{!d!.trainable && <span className="faint"> · dari statistik, dinilai ulang tiap musim</span>}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

const KIND_LABEL: Record<SkillFocus["kind"], string> = { agent: "Agent", map: "Map", trait: "Trait" };

/** Individual skill focus for one of your players: an agent, a map, or a trait (one at a time). */
export function SkillTrainingPanel({ p }: { p: Player }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const [kind, setKind] = useState<SkillFocus["kind"]>(p.skillFocus?.kind ?? "agent");
  const f = p.skillFocus;
  const coach = 1;
  const opts = trainOptions(p);
  const agentList = [...AGENTS[p.cls], ...ALL_AGENTS.filter((a) => !(AGENTS[p.cls] as string[]).includes(a))];
  const start = (k: SkillFocus["kind"], id: string) => act((d) => setFocus(d, d.players[p.id], k, id), { save: true });
  return (
    <Panel title="Latihan skill individual" right={f && <button className="btn sm ghost" onClick={() => act((d) => setFocus(d, d.players[p.id], null), { save: true })}>Hentikan</button>}>
      {f ? (
        <div className="col" style={{ gap: 6 }}>
          <div className="row between"><b>{focusLabel(f)}</b><span className="faint" style={{ fontSize: 12 }}>sejak {f.since}</span></div>
          {f.kind === "trait" ? (
            <>
              <Bar v={f.prog} max={100} />
              <span className="faint" style={{ fontSize: 12 }}>{Math.round(f.prog)}% · perkiraan total {Math.max(4, traitWeeks(g, p, f.id, coach, f.unlearn))} minggu. Setelah 100%, berhasil atau tidaknya tergantung profesionalisme dan atribut dasar.</span>
            </>
          ) : (
            <>
              <Bar v={(f.kind === "agent" ? p.agents[f.id] : p.maps[f.id]) ?? 0} max={20} />
              <span className="faint" style={{ fontSize: 12 }}>Sekarang {((f.kind === "agent" ? p.agents[f.id] : p.maps[f.id]) ?? 0).toFixed(1)} · naik sekitar +{profGain(g, p, f.kind, f.id, coach).toFixed(2)} per minggu (lebih lambat di atas 15).</span>
            </>
          )}
        </div>
      ) : (
        <div className="col" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            {(["agent", "map", "trait"] as const).map((k) => <button key={k} className={`btn sm ${kind === k ? "primary" : "ghost"}`} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}
          </div>
          {kind === "agent" && (
            <table className="t"><tbody>
              {agentList.slice(0, 12).map((a) => {
                const v = p.agents[a] ?? 0, block = focusBlock(p, "agent", a);
                return (
                  <tr key={a}><td>{a}</td><td className="faint" style={{ fontSize: 11 }}>{(AGENTS[p.cls] as string[]).includes(a) ? "kelas sendiri" : "lintas kelas"}</td>
                    <td className="num mono">{v ? v.toFixed(1) : "-"}</td><td className="num faint" style={{ fontSize: 11 }}>+{profGain(g, p, "agent", a, coach).toFixed(2)}/mg</td>
                    <td className="right"><button className="btn sm" disabled={!!block} title={block ?? ""} onClick={() => start("agent", a)}>Latih</button></td></tr>
                );
              })}
            </tbody></table>
          )}
          {kind === "map" && (
            <table className="t"><tbody>
              {MAP_POOL.map((m) => (
                <tr key={m}><td>{MAP_NAMES[m]}</td><td className="num mono">{(p.maps[m] ?? 0).toFixed(1)}</td><td className="num faint" style={{ fontSize: 11 }}>+{profGain(g, p, "map", m, coach).toFixed(2)}/mg</td>
                  <td className="right"><button className="btn sm" disabled={!!focusBlock(p, "map", m)} onClick={() => start("map", m)}>Latih</button></td></tr>
              ))}
            </tbody></table>
          )}
          {kind === "trait" && (
            <div style={{ maxHeight: 340, overflowY: "auto" }}><table className="t"><tbody>
              {[...opts].sort((a, b) => Number(b.unlearn) - Number(a.unlearn) || a.missing.length - b.missing.length).map(({ def, unlearn, missing }) => {
                const block = focusBlock(p, "trait", def.id);
                return (
                  <tr key={def.id} title={def.desc}>
                    <td><span className={unlearn ? "bad" : ""}>{unlearn ? `Hilangkan: ${def.name}` : def.name}</span><div className="faint" style={{ fontSize: 11 }}>{GROUP_LABEL[def.group] ?? def.group}{missing.length ? ` · butuh ${missing.join(", ")}` : ""}</div></td>
                    <td className="num faint" style={{ fontSize: 11 }}>~{Math.max(4, traitWeeks(g, p, def.id, coach, unlearn))} mg</td>
                    <td className="right"><button className="btn sm" disabled={!!block} title={block ?? ""} onClick={() => start("trait", def.id)}>Latih</button></td>
                  </tr>
                );
              })}
            </tbody></table></div>
          )}
          <div className="faint" style={{ fontSize: 12 }}>Satu fokus skill per pemain, memakai 1 unit perhatian coach. Agent sekelas lebih cepat dikuasai; agent yang lama tidak dimainkan pelan-pelan turun (minimal 6).</div>
        </div>
      )}
    </Panel>
  );
}
