// Building blocks for decisions: cards instead of drop-downs.
import type { ReactNode } from "react";

/** One option as a card. The staff's pick carries a tag; `on` marks the current choice. */
export function ChoiceCard({ title, tag, rec, on, disabled, onClick, children }: { title: ReactNode; tag?: ReactNode; rec?: boolean; on?: boolean; disabled?: boolean; onClick?: () => void; children?: ReactNode }) {
  return (
    <button type="button" className={`choice ${on ? "on" : ""} ${rec ? "rec" : ""}`} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <span className="choice-h"><b>{title}</b>{on ? <span className="badge accent">Dipilih</span> : rec ? <span className="badge accent">Saran staf</span> : tag}</span>
      {children}
    </button>
  );
}

/** A small set of levels to pick from. */
export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <span className="segs" role="group" aria-label={label}>
      {options.map(([k, l, help]) => <button key={k} type="button" title={help} aria-pressed={k === value} className={k === value ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}
    </span>
  );
}

/** Zero to five in half steps. */
export function Dots({ label, v }: { label: string; v: number }) {
  return (
    <span className="dots" title={`${label} ${v} dari 5`}>
      <span>{label}</span>
      <span aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={v >= i ? "on" : v >= i - 0.5 ? "half" : ""} />)}</span>
    </span>
  );
}
