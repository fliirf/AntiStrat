// One tactic as a card: picture, name, what it does, what it beats, how well we have drilled it.
// Used to call rounds live (MatchDay) and to build the deck per map (Strategi).
import type { ReactNode } from "react";
import { APPROACHES, atkCallLabel, defCallLabel, SETUPS, type AtkCall, type DefCall } from "../game/gameplan";
import { CardDiagram } from "./CardDiagram";

export function RoundCard({ mapId, atk, def, on, off, onPick, mastery, record, tip, children }: {
  mapId: string; atk?: AtkCall; def?: DefCall; on?: boolean; off?: boolean; onPick?: () => void; mastery?: number; record?: [number, number]; tip?: string; children?: ReactNode;
}) {
  const info = atk ? APPROACHES[atk.approach] : SETUPS[def!.setup];
  const name = atk ? atkCallLabel(atk) : defCallLabel(def!);
  const body = (
    <>
      <CardDiagram mapId={mapId} atk={atk} def={def} />
      <span className="rc-name">{name}</span>
      <span className="rc-help">{info.help}</span>
      <span className="rc-vs"><i className="good">Kuat</i> {info.beats}</span>
      <span className="rc-vs"><i className="bad">Lemah</i> {info.loses}</span>
      {mastery !== undefined && <span className="rc-drill" title="Penguasaan: naik lewat latihan dan scrim. Makin tinggi, makin rapi eksekusinya.">Terlatih <span className="bar"><i style={{ width: `${mastery}%` }} /></span>{Math.round(mastery)}</span>}
      {record && record[1] > 0 && <span className="rc-rec">Menang {record[0]} dari {record[1]} ronde</span>}
    </>
  );
  return (
    <div className={`rc ${on ? "on" : ""} ${off ? "off" : ""}`}>
      {onPick ? <button type="button" className="rc-b" aria-pressed={!!on} onClick={onPick}>{body}</button> : <div className="rc-b">{body}</div>}
      {tip && <span className="rc-tip">{tip}</span>}
      {children}
    </div>
  );
}

/** A row of mutually exclusive choices, for everything that used to be a dropdown. */
export function Choice<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <span className="choice" role="group" aria-label={label}>
      {options.map(([v, l]) => <button type="button" key={String(v)} className={v === value ? "on" : ""} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  );
}
