import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useG } from "../game/store";
import { Crest } from "./ui";

/** Top-bar search over players (handle or real name), teams and staff. Ctrl+K focuses it. */
export function GlobalSearch() {
  const g = useG();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const res = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const players = Object.values(g.players).filter((p) => p.handle.toLowerCase().includes(s) || `${p.firstName} ${p.lastName}`.toLowerCase().includes(s))
      .sort((a, b) => Number(!a.handle.toLowerCase().startsWith(s)) - Number(!b.handle.toLowerCase().startsWith(s)))
      .slice(0, 8).map((p) => ({ key: p.id, to: `/player/${p.id}`, label: p.handle, sub: p.teamId ? g.teams[p.teamId]?.name : p.club ?? "", team: p.teamId ? g.teams[p.teamId] : null }));
    const teams = Object.values(g.teams).filter((t) => t.name.toLowerCase().includes(s) || t.short.toLowerCase() === s)
      .slice(0, 5).map((t) => ({ key: t.id, to: `/team/${t.id}`, label: t.name, sub: `Tim · ${t.region.toUpperCase()}`, team: t }));
    return [...teams, ...players];
  }, [q, g]);
  const go = (to: string) => { nav(to); setQ(""); setOpen(false); };
  return (
    <div className="gsearch hide-sm" onBlur={() => setTimeout(() => setOpen(false), 150)}>
      <input id="global-search" placeholder="Cari pemain atau tim… (Ctrl+K)" value={q} onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === "Enter" && res[0]) go(res[0].to); if (e.key === "Escape") { setQ(""); (e.target as HTMLInputElement).blur(); } }} />
      {open && res.length > 0 && (
        <div className="gsearch-pop">
          {res.map((r) => (
            <button key={r.key} className="gsearch-item" onMouseDown={(e) => { e.preventDefault(); go(r.to); }}>
              {r.team ? <Crest team={r.team} size="sm" /> : <span style={{ width: 18 }} />}
              <b>{r.label}</b><span className="faint ellipsis" style={{ fontSize: 12 }}>{r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
