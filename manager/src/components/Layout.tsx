import { setMediaOn, useMediaOn } from "./media";
import { downloadSave } from "../game/store";
import { GlobalSearch } from "./GlobalSearch";
import { useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { isRosterLocked } from "../game/calendar";
import { nextUserEvent } from "../game/competition";
import { fmtLong, fmtShort } from "../game/dates";
import { money } from "../game/format";
import { useGame } from "../game/store";
import { Crest } from "./ui";
import { prefetchMaps } from "./useMapGeo";

const NAV: [string, [string, string, string][]][] = [
  ["", [["/home", "⌂", "Home"], ["/inbox", "✉", "Inbox"], ["/press", "🎙", "Pers"], ["/social", "#", "Linimasa"]]],
  ["Tim", [["/roster", "☰", "Roster"], ["/dynamics", "◎", "Dynamics"], ["/tactics", "◆", "Strategi"], ["/training", "⚑", "Training"], ["/academy", "✦", "Akademi"], ["/staff", "♟", "Staf"]]],
  ["Kompetisi", [["/schedule", "▦", "Jadwal"], ["/competitions", "🏆", "Kompetisi"], ["/challengers", "◇", "Challengers"], ["/rankings", "≡", "Power Ranking"], ["/history", "⌛", "Sejarah"], ["/datahub", "▤", "Data Hub"]]],
  ["Organisasi", [["/scouting", "⌕", "Scouting"], ["/compare", "⇔", "Bandingkan"], ["/transfers", "⇄", "Transfer"], ["/finances", "$", "Keuangan"], ["/club", "★", "Organisasi & Owner"], ["/career", "☆", "Karier"]]],
];

export function Layout() {
  const g = useGame((s) => s.game);
  const advance = useGame((s) => s.advance);
  const save = useGame((s) => s.save);
  const exit = useGame((s) => s.exit);
  const toast = useGame((s) => s.toast);
  const setToast = useGame((s) => s.setToast);
  const media = useMediaOn();
  const nav = useNavigate();

  useEffect(() => { if (!g) nav("/"); }, [g, nav]);
  // real minimaps for the current map pool are downloaded and rendered in the background once
  const pool = g?.mapPool?.join(",") ?? "";
  useEffect(() => { if (pool) prefetchMaps(pool.split(",")); }, [pool]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast, setToast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " && e.target === document.body) { e.preventDefault(); document.getElementById("continue-btn")?.click(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("global-search")?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!g) return null;
  const team = g.teams[g.userTeamId];
  const unread = g.inbox.filter((m) => !m.read).length;
  const ne = nextUserEvent(g);
  const nf = ne.fixture;
  const lock = isRosterLocked(g.comps, g.date);

  const onContinue = () => {
    if (g.gameOver) return;
    if (g.pendingMatch) { nav(`/match/${g.pendingMatch}`); return; }
    const stop = advance();
    if (stop === "match") nav(`/match/${useGame.getState().game!.pendingMatch}`);
    else if (stop === "prep") nav(`/match/${useGame.getState().game!.prep!.fixture}`);
    else if (stop === "inbox") nav("/inbox");
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">VM</div><div><b>VM26 Manager</b><small>Musim {g.season} · {g.manager.name}</small></div></div>
        <nav className="nav">
          {NAV.map(([sec, items]) => (
            <div key={sec || "main"} className="col" style={{ gap: 1 }}>
              {sec && <div className="nav-sec">{sec}</div>}
              {items.map(([to, ico, label]) => (
                <NavLink key={to} to={to}>
                  <span className="ico">{ico}</span>{label}
                  {to === "/inbox" && unread > 0 && <span className="count">{unread}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <label className="faint row" style={{ gap: 6, fontSize: 11, padding: "6px 14px" }} title="Foto pemain dan logo tim (thumbnail lokal dari Liquipedia Commons, CC-BY-SA). Kalau berkasnya tidak ada, diganti lambang dan inisial.">
          <input type="checkbox" checked={media} onChange={(e) => setMediaOn(e.target.checked)} /> Foto & logo
        </label>
        <div className="sidebar-foot">
          <button className="btn sm grow" onClick={save}>Simpan</button>
          <button className="btn sm ghost grow" title="Unduh save sebagai file (backup / pindah perangkat)" onClick={() => { save(); const cur = useGame.getState().game; if (cur) downloadSave(cur); }}>Ekspor</button>
          <button className="btn sm ghost grow" onClick={() => { save(); exit(); nav("/"); }}>Menu utama</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="club">
            <Crest team={team} />
            <div className="col" style={{ gap: 0 }}>
              <b className="ellipsis">{team.name}</b>
              <span className="muted" style={{ fontSize: 12 }}>{fmtLong(g.date)}</span>
            </div>
          </div>
          <GlobalSearch />
          <div className="meta">
            {lock && <span className="badge warn hide-sm">Roster lock</span>}
            <div className="hide-sm"><div className="k">Saldo</div><div className={`v mono ${team.balance < 0 ? "bad" : ""}`}>{money(team.balance)}</div></div>
            <div className="hide-sm"><div className="k">Match berikutnya</div><div className="v">{nf ? `${fmtShort(nf.date)} vs ${g.teams[nf.home === team.id ? nf.away : nf.home].short}` : ne.slot ? `${fmtShort(ne.slot.date)} · ${ne.slot.label}` : "–"}</div></div>
            <button id="continue-btn" className={`btn primary continue`} onClick={onContinue} disabled={!!g.gameOver} title="Spasi">
              {g.pendingMatch ? "Ke hari pertandingan ▶" : "Lanjut ▶"}
            </button>
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
      {toast && <div className="toast">{toast}<button className="btn ghost sm" onClick={() => setToast(null)}>✕</button></div>}
    </div>
  );
}
