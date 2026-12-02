import { useState } from "react";
import { Link } from "react-router-dom";
import { fanLabel } from "../game/board";
import { fmtShort } from "../game/dates";
import { canClubPost, CLUB_POSTS, clubPost, posts, sentiment, trending, type ClubPost, type PostKind } from "../game/social";
import { useG, useGame } from "../game/store";
import { Meter, PageHead, Panel } from "../components/ui";

const KIND: Record<PostKind, { label: string; color: string }> = {
  fan: { label: "Fans", color: "var(--accent)" }, pundit: { label: "Analis", color: "#7aa2ff" }, player: { label: "Pemain", color: "#5fd39a" },
  club: { label: "Klub", color: "#f2c14e" }, rival: { label: "Rival", color: "#ff6b6b" }, media: { label: "Media", color: "#b48cff" },
};
const FILTERS: [string, PostKind[] | null][] = [["Semua", null], ["Fans", ["fan", "rival"]], ["Analis & media", ["pundit", "media"]], ["Pemain", ["player"]], ["Klub", ["club"]]];
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}rb` : String(n));

export function Social() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [f, setF] = useState(0);
  const team = g.teams[g.userTeamId];
  const filt = FILTERS[f][1];
  const list = posts(g).filter((p) => !filt || filt.includes(p.kind)).slice(0, 60);
  const sent = sentiment(g);
  const mood = g.board?.fanMood ?? 60;
  const tr = trending(g);
  return (
    <>
      <PageHead title="Linimasa" sub="Apa kata fans, analis, rival, dan pemain" />
      <div className="grid g-side">
        <Panel title="Feed" right={<div className="row" style={{ gap: 4 }}>{FILTERS.map(([l], i) => <button key={l} className={`btn sm ${i === f ? "" : "ghost"}`} onClick={() => setF(i)}>{l}</button>)}</div>} tight>
          {list.length === 0 && <div className="empty">Belum ada postingan. Timeline ramai setelah laga, transfer, dan konferensi pers.</div>}
          {list.map((p) => (
            <div key={p.id} className="row" style={{ gap: 10, alignItems: "flex-start", padding: "10px 12px", borderTop: "1px solid var(--line)" }}>
              <span className="crest sm" style={{ background: "var(--panel-2)", color: KIND[p.kind].color, flexShrink: 0, border: `1px solid ${KIND[p.kind].color}` }}>{p.author.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}</span>
              <div className="grow">
                <div style={{ fontSize: 12 }}><b>{p.author}</b> <span className="faint">@{p.handle} · {fmtShort(p.date)}</span> <span style={{ color: KIND[p.kind].color, fontSize: 11, marginLeft: 4 }}>{KIND[p.kind].label}</span></div>
                <div style={{ marginTop: 3, lineHeight: 1.45 }}>{p.text}</div>
                <div className="faint row" style={{ gap: 14, fontSize: 11, marginTop: 4 }}>
                  <span>♥ {short(p.likes)}</span>
                  {p.tags?.map((t) => <span key={t} className="accent">{t}</span>)}
                  {p.link && <Link to={p.link}>lihat</Link>}
                </div>
              </div>
            </div>
          ))}
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Suasana fans">
            <div className="kv">
              <span>Mood fans</span><span>{fanLabel(mood)} ({Math.round(mood)})</span>
              <span>Sentimen 30 hari</span><span className={sent >= 55 ? "good" : sent <= 40 ? "bad" : ""}>{sent}/100</span>
              <span>Jumlah fans</span><span>{team.fans.toLocaleString("id-ID")}</span>
            </div>
            <div className="sp" />
            <Meter v={sent} width={240} />
            <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Sentimen dihitung dari postingan tentang tim, ditimbang dari jumlah like. Mood fans menggerakkan pendapatan merch dan kepercayaan owner.</div>
          </Panel>
          <Panel title="Trending">
            {tr.length === 0 && <div className="faint">Belum ada.</div>}
            {tr.map(([t, n], i) => <div key={t} className="list-item"><span className="faint mono">{i + 1}</span><b className="grow">{t}</b><span className="faint">{short(n)}</span></div>)}
          </Panel>
          <Panel title={`Akun @${team.short.toLowerCase()}`}>
            <div className="col" style={{ gap: 6 }}>
              {(Object.keys(CLUB_POSTS) as ClubPost[]).map((k) => (
                <button key={k} className="btn sm ghost" disabled={!canClubPost(g)} style={{ justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", height: "auto", padding: "6px 10px" }}
                  onClick={() => act((d) => clubPost(d, k), { save: true })}>
                  <span><b>{CLUB_POSTS[k].label}</b><br /><span className="faint" style={{ fontSize: 11 }}>{CLUB_POSTS[k].help}</span></span>
                </button>
              ))}
              {!canClubPost(g) && <div className="faint" style={{ fontSize: 12 }}>Admin sosmed baru bisa unggah lagi minggu depan.</div>}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
