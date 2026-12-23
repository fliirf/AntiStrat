import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { mustSee, openItems, nextStop } from "../game/agenda";
import { daily } from "../game/daily";
import { GUIDE_PAGES } from "../game/phase";
import { isRosterLocked } from "../game/calendar";
import { nextUserEvent } from "../game/competition";
import { dayName, fmtLong, fmtShort, weekday } from "../game/dates";
import { money } from "../game/format";
import { downloadSave, useGame } from "../game/store";
import { clubVars } from "./clubColor";
import { GlobalSearch } from "./GlobalSearch";
import { Icon } from "./icons";
import { setMediaOn, useMediaOn } from "./media";
import { entryOf, remember, SECTIONS, sectionOf } from "./nav";
import { Crest } from "./ui";
import { prefetchMaps } from "./useMapGeo";

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, select, textarea, [contenteditable]");

export function Layout() {
  const g = useGame((s) => s.game);
  const advance = useGame((s) => s.advance);
  const toast = useGame((s) => s.toast);
  const setToast = useGame((s) => s.setToast);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLElement>(null);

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
    remember(pathname); main.current?.scrollTo(0, 0);
    // the beginner's guide ticks off pages once they have been opened
    const d = useGame.getState().game?.daily;
    if (d && !d.guideOff && GUIDE_PAGES.includes(pathname) && !d.seen?.includes(pathname)) useGame.getState().act((x) => { (daily(x).seen ??= []).push(pathname); });
  }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " && e.target === document.body) { e.preventDefault(); document.getElementById("continue-btn")?.click(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("global-search")?.focus(); }
      const s = SECTIONS[Number(e.key) - 1];
      if (s && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target) && !document.querySelector(".modal")) nav(entryOf(s));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav]);
  if (!g) return null;
  const team = g.teams[g.userTeamId];
  const unread = g.inbox.filter((m) => !m.read).length;
  const { fixture: nf, slot } = nextUserEvent(g);
  const lock = isRosterLocked(g.comps, g.date);
  const section = sectionOf(pathname, g);

  const open = openItems(g).length;
  const waiting = mustSee(g).length;
  const stop = nextStop(g);

  const onContinue = () => {
    if (g.gameOver || busy) return;
    if (g.pendingMatch) { nav(`/match/${g.pendingMatch}`); return; }
    // open decisions first; pressing Lanjut on the agenda itself leaves them to the staff
    if (waiting && pathname !== "/agenda") { nav("/agenda"); return; }
    setBusy(true);
    // let the button repaint first: simulating several weeks blocks the page for a moment
    setTimeout(() => {
      try {
        const stop = advance();
        const now = useGame.getState().game!;
        if (stop === "match") nav(`/match/${now.pendingMatch}`);
        else if (stop === "prep") nav(`/match/${now.prep!.fixture}`);
        else if (stop === "agenda") nav("/agenda");
        else if (stop === "inbox") nav("/inbox");
      } finally { setBusy(false); }
    }, 30);
  };

  return (
    <div className="shell" style={clubVars(team)}>
      <nav className="rail" aria-label="Bagian utama">
        <Link to="/home" className="rail-crest" title={team.name}><Crest team={team} size="lg" /></Link>
        {SECTIONS.map((s, i) => (
          <Link key={s.key} to={entryOf(s)} className={`rail-item ${s === section ? "on" : ""}`} aria-current={s === section ? "true" : undefined} title={`${s.label} (${i + 1})`}>
            <Icon name={s.icon} size={22} /><span>{s.label}</span>
            {s.key === "home" && unread > 0 && <i className="count">{unread > 99 ? "99+" : unread}</i>}
          </Link>
        ))}
        <GameMenu />
      </nav>
      <div className="main">
        <header className="topbar">
          <div className="club">
            <b className="ellipsis">{team.name}</b>
            <span className="muted">{fmtLong(g.date)}</span>
          </div>
          <GlobalSearch />
          <div className="meta">
            {lock && <span className="badge warn hide-sm" title={`${lock.short}, sampai ${fmtShort(lock.rosterLock![1])}`}><Icon name="lock" size={12} /> Roster lock</span>}
            <Link to="/finances" className="hide-sm fact"><span className="k">Saldo</span><span className={`v ${team.balance < 0 ? "bad" : ""}`}>{money(team.balance)}</span></Link>
            {(nf || slot) && <Link to={nf ? `/match/${nf.id}` : `/competitions/${slot!.compId}`} className="hide-md fact"><span className="k">Berikutnya</span><span className="v">{nf ? `${fmtShort(nf.date)} vs ${g.teams[nf.home === team.id ? nf.away : nf.home].short}` : `${fmtShort(slot!.date)} · ${slot!.label}`}</span></Link>}
            <button id="continue-btn" className="btn primary continue" onClick={onContinue} disabled={!!g.gameOver || busy} title="Spasi">
              <b>{busy ? "Memproses…" : g.pendingMatch ? "Ke match" : waiting && pathname !== "/agenda" ? "Ke agenda" : "Lanjut"}</b>
              {!busy && !g.pendingMatch && !g.unemployed && <span className="hide-sm">{waiting ? (pathname === "/agenda" ? `${waiting} keputusan jadi urusan staf` : `${waiting} keputusan`) : `${dayName(weekday(stop.date))} ${fmtShort(stop.date)}, ${stop.label}`}</span>}
              <Icon name="next" size={15} />
            </button>
          </div>
        </header>
        <nav className="subnav" aria-label={section.label}>
          {section.pages.map(([to, label]) => (
            <NavLink key={to} to={to}>{label}{to === "/agenda" && open > 0 && <i className="count">{open}</i>}{to === "/inbox" && unread > 0 && <i className="count">{unread}</i>}</NavLink>
          ))}
        </nav>
        <main className="content" ref={main}><Outlet /></main>
      </div>
      {toast && <div className="toast" role="status">{toast}<button className="btn ghost sm" aria-label="Tutup" onClick={() => setToast(null)}>✕</button></div>}
    </div>
  );
}

/** Save, export, media switch and exit. */
function GameMenu() {
  const save = useGame((s) => s.save);
  const exit = useGame((s) => s.exit);
  const media = useMediaOn();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", away); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  const run = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div className="rail-menu" ref={box}>
      <button className={`rail-item ${open ? "on" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}><Icon name="menu" size={22} /><span>Menu</span></button>
      {open && (
        <div className="menu-pop">
          <button onClick={run(save)}>Simpan game</button>
          <button title="Backup atau pindah perangkat" onClick={run(() => { save(); const cur = useGame.getState().game; if (cur) downloadSave(cur); })}>Ekspor save ke file</button>
          <label title="Thumbnail lokal dari Liquipedia Commons, CC-BY-SA. Kalau berkasnya tidak ada, diganti lambang dan inisial."><input type="checkbox" checked={media} onChange={(e) => setMediaOn(e.target.checked)} /> Foto pemain & logo</label>
          <button onClick={run(() => { save(); exit(); nav("/"); })}>Simpan & ke menu utama</button>
        </div>
      )}
    </div>
  );
}
