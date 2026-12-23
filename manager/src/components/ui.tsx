import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { COUNTRIES } from "../game/data/countries";
import type { Player, Team } from "../game/types";
import { crestColors } from "./clubColor";
import { MediaImg, playerKeys, teamKeys } from "./media";

export function attrColor(v: number): string {
  if (v >= 17) return "var(--a6)";
  if (v >= 15) return "var(--a5)";
  if (v >= 13) return "var(--a4)";
  if (v >= 10) return "var(--a3)";
  if (v >= 7) return "var(--a2)";
  return "var(--a1)";
}

export function Attr({ v, range }: { v: number; range?: [number, number] }) {
  if (range && range[0] !== range[1]) {
    const mid = (range[0] + range[1]) / 2;
    return <span className="attr range" style={{ color: attrColor(mid), background: "rgba(255,255,255,0.04)" }}>{range[0]}-{range[1]}</span>;
  }
  const r = Math.round(v);
  return <span className="attr" style={{ color: attrColor(r), background: "rgba(255,255,255,0.04)" }}>{r}</span>;
}

export function Stars({ n, of = 5, range }: { n: number; of?: number; range?: [number, number] }) {
  if (range && range[0] !== range[1]) return <span className="stars" title="Perkiraan staf">{range[0]}–{range[1]} ★</span>;
  if (range) n = range[0];
  const full = Math.floor(n), half = n - full >= 0.5;
  return (
    <span className="stars" title={`${n} bintang`}>
      {"★".repeat(full)}{half ? "⯪" : ""}<span className="off">{"★".repeat(Math.max(0, of - full - (half ? 1 : 0)))}</span>
    </span>
  );
}

export function Flag({ code, name = false }: { code: string; name?: boolean }) {
  const c = COUNTRIES[code];
  return <span title={c?.name ?? code}>{c?.flag ?? "🏳️"}{name ? ` ${c?.name ?? code}` : ""}</span>;
}

/** Generated crest: a two-tone shield with the club's initials. */
export function CrestMark({ short, colors, size }: { short: string; colors: [string, string]; size?: "sm" | "lg" }) {
  const c = crestColors(colors);
  return <span className={`crest ${size ?? ""}`} style={{ background: `linear-gradient(90deg, ${c.bg} 50%, ${c.shade} 50%)`, color: c.ink }}>{short}</span>;
}

export function Crest({ team, size }: { team: Team; size?: "sm" | "lg" }) {
  const plain = (
    <CrestMark short={team.short} colors={team.colors} size={size} />
  );
  return <MediaImg keys={teamKeys(team.id)} alt={team.short} className={`crest logo ${size ?? ""}`} fallback={plain} />;
}

/** Player photo (local thumbnail of a Liquipedia Commons file) or initials. */
export function Portrait({ p, size = 64 }: { p: Player; size?: number }) {
  const plain = <span className="portrait" style={{ width: size, height: size, fontSize: size / 3 }}>{p.handle.slice(0, 2).toUpperCase()}</span>;
  return <MediaImg keys={playerKeys(p.id)} alt={p.handle} className="portrait" style={{ width: size, height: size }} fallback={plain} />;
}

export function TeamLink({ team, short }: { team: Team; short?: boolean }) {
  return (
    <Link to={`/team/${team.id}`} className="row" style={{ gap: 7, display: "inline-flex" }}>
      <Crest team={team} size="sm" /> <span>{short ? team.short : team.name}</span>
    </Link>
  );
}

export function PlayerLink({ p }: { p: Player }) {
  return <Link to={`/player/${p.id}`} style={{ fontWeight: 600 }}>{p.handle}</Link>;
}

export function Bar({ v, max = 100, color }: { v: number; max?: number; color?: string }) {
  return <div className="bar"><i style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%`, background: color }} /></div>;
}

export function Meter({ v, max = 100, width = 70 }: { v: number; max?: number; width?: number }) {
  const pct = v / max;
  const color = pct > 0.7 ? "var(--good)" : pct > 0.45 ? "var(--warn)" : "var(--bad)";
  return <div style={{ width }}><Bar v={v} max={max} color={color} /></div>;
}

export function Panel({ title, right, children, tight }: { title?: ReactNode; right?: ReactNode; children: ReactNode; tight?: boolean }) {
  return (
    <section className="panel">
      {title !== undefined && <div className="panel-h"><h2>{title}</h2><div style={{ marginLeft: "auto" }} className="row">{right}</div></div>}
      <div className={`panel-b ${tight ? "tight" : ""}`}>{children}</div>
    </section>
  );
}

export function Stat({ k, v, d }: { k: string; v: ReactNode; d?: ReactNode }) {
  return <div className="stat"><div className="k">{k}</div><div className="v">{v}</div>{d && <div className="d">{d}</div>}</div>;
}

export function PageHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div className="grow"><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {right && <div className="row wrap">{right}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs">
      {tabs.map(([k, label]) => <button key={k} className={k === value ? "on" : ""} onClick={() => onChange(k)}>{label}</button>)}
    </div>
  );
}

export function Modal({ title, onClose, children, width }: { title: ReactNode; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" style={width ? { width: `min(${width}px, 100%)` } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="panel-h"><h2>{title}</h2><button className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={onClose}>✕</button></div>
        <div className="panel-b">{children}</div>
      </div>
    </div>
  );
}

export function useSort<T>(rows: T[], init: string, getters: Record<string, (r: T) => number | string>, initDir: 1 | -1 = -1) {
  const [key, setKey] = useState(init);
  const [dir, setDir] = useState<1 | -1>(initDir);
  const g = getters[key];
  const sorted = g ? [...rows].sort((a, b) => {
    const x = g(a), y = g(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  }) : rows;
  const th = (k: string, label: ReactNode, cls = "") => (
    <th className={`sort ${cls}`} onClick={() => { if (k === key) setDir((d) => (d === 1 ? -1 : 1)); else { setKey(k); setDir(-1); } }}>
      {label}{k === key ? (dir === -1 ? " ↓" : " ↑") : ""}
    </th>
  );
  return { sorted, th };
}

export function Spark({ values, w = 120, h = 30 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return <span className="faint">–</span>;
  const lo = Math.min(...values) - 1, hi = Math.max(...values) + 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - lo) / (hi - lo)) * h}`).join(" ");
  return <svg className="spark" width={w} height={h}><polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={1.8} strokeLinejoin="round" /></svg>;
}

/** Hexagon-style attribute profile (values 1-20). `cmp` draws a second outline (e.g. the squad average). */
export function Radar({ axes, cmp, size = 250 }: { axes: [string, number][]; cmp?: number[]; size?: number }) {
  const c = size / 2, r = size / 2 - 46, n = axes.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const k = (Math.max(0, Math.min(20, v)) / 20) * r;
    return [c + Math.cos(a) * k, c + Math.sin(a) * k];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="radar" role="img" aria-label="Profil atribut">
      {[5, 10, 15, 20].map((v) => <polygon key={v} points={poly(axes.map(() => v))} className="ring" />)}
      {axes.map((_, i) => { const [x, y] = pt(i, 20); return <line key={i} x1={c} y1={c} x2={x} y2={y} className="spoke" />; })}
      {cmp && <polygon points={poly(cmp)} className="cmp" />}
      <polygon points={poly(axes.map(([, v]) => v))} className="val" />
      {axes.map(([label, v], i) => {
        const [x, y0] = pt(i, 27.5); const y = y0 - 6;
        return <text key={label} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="lbl">{label}<tspan x={x} dy="12" className="num">{v.toFixed(1)}</tspan></text>;
      })}
    </svg>
  );
}
