import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { fmtDate, fmtShort } from "../game/dates";
import { useG, useGame } from "../game/store";
import type { InboxKind } from "../game/types";
import { PageHead } from "../components/ui";

const KIND: Record<InboxKind, [string, string]> = {
  board: ["Owner", "accent"], transfer: ["Transfer", "warn"], player: ["Pemain", "info"], staff: ["Staf", ""],
  riot: ["Riot", "info"], match: ["Match", "good"], scout: ["Scout", "accent"], finance: ["Keuangan", ""], news: ["Berita", ""],
};

export function Inbox() {
  const g = useG();
  const act = useGame((s) => s.act);
  const answer = useGame((s) => s.answer);
  const loc = useLocation() as { state?: { id?: string } };
  const [sel, setSel] = useState<string | null>(loc.state?.id ?? g.inbox[0]?.id ?? null);
  const [filter, setFilter] = useState<"all" | "unread" | InboxKind>("all");
  const msg = g.inbox.find((m) => m.id === sel);
  useEffect(() => {
    if (msg && !msg.read) act((d) => { const m = d.inbox.find((x) => x.id === msg.id); if (m) m.read = true; });
  }, [msg, act]);
  const list = g.inbox.filter((m) => filter === "all" || (filter === "unread" ? !m.read : m.kind === filter));
  return (
    <>
      <PageHead title="Inbox" sub={`${g.inbox.filter((m) => !m.read).length} belum dibaca`} right={
        <>
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">Semua</option><option value="unread">Belum dibaca</option>
            {Object.entries(KIND).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn" onClick={() => act((d) => d.inbox.forEach((m) => (m.read = true)))}>Tandai semua dibaca</button>
        </>
      } />
      <section className="panel inbox">
        <div className="inbox-list">
          {list.length === 0 && <div className="empty">Tidak ada pesan.</div>}
          {list.map((m) => (
            <div key={m.id} className={`msg ${m.id === sel ? "on" : ""} ${m.read ? "" : "unread"}`} onClick={() => setSel(m.id)}>
              <span className={`dot ${m.read ? "off" : ""}`} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="subj ellipsis">{m.subject}</div>
                <div className="row from"><span className={`badge ${KIND[m.kind][1]}`} style={{ height: 17, fontSize: 10.5 }}>{KIND[m.kind][0]}</span><span className="ellipsis">{m.from}</span><span style={{ marginLeft: "auto" }}>{fmtShort(m.date)}</span></div>
              </div>
            </div>
          ))}
        </div>
        <div className="msg-body">
          {msg ? (
            <div className="col" style={{ gap: 12 }}>
              <div className="row wrap"><span className={`badge ${KIND[msg.kind][1]}`}>{KIND[msg.kind][0]}</span><span className="muted">{msg.from} · {fmtDate(msg.date)}</span></div>
              <h2 style={{ fontSize: 19 }}>{msg.subject}</h2>
              <div style={{ lineHeight: 1.6 }}>{msg.body}</div>
              {msg.action && msg.action.type !== "none" && msg.action.type !== "contractRequest" && (
                msg.resolved ? <div className="note">{msg.resolved}</div> : msg.action.type === "press" ? (
                  <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
                    {msg.action.choices!.map((c, i) => <button key={i} className={`btn ${i === 0 ? "primary" : ""}`} onClick={() => answer(msg.id, i)}>{c}</button>)}
                  </div>
                ) : (
                  <div className="row">
                    <button className="btn primary" onClick={() => answer(msg.id, 0)}>{msg.action.type === "sponsorOffer" ? "Tanda tangani" : msg.action.type === "jobOffer" ? "Terima pekerjaan" : "Terima tawaran"}</button>
                    <button className="btn" onClick={() => answer(msg.id, 1)}>Tolak</button>
                  </div>
                )
              )}
              {msg.link && <div><Link className="btn" to={msg.link}>Buka detail →</Link></div>}
            </div>
          ) : <div className="empty">Pilih pesan.</div>}
        </div>
      </section>
    </>
  );
}
