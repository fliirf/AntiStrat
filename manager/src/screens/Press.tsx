import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtShort } from "../game/dates";
import { answerPress, mediaStyle, PRESS_TONES, skip, type PressConf, type PressQ, type PressTone } from "../game/press";
import { useG, useGame } from "../game/store";
import { PageHead, Panel } from "../components/ui";

const initials = (n: string) => n.split(" ").map((x) => x[0]).join("").slice(0, 2);

function QA({ q, live, onPick }: { q: PressQ; live?: boolean; onPick?: (i: number) => void }) {
  const g = useG();
  const p = q.playerId ? g.players[q.playerId] : undefined;
  return (
    <div className="col" style={{ gap: 8, padding: 12, borderTop: "1px solid var(--line)" }}>
      <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
        <span className="crest sm" style={{ background: "var(--panel-2)", color: "var(--text)", flexShrink: 0 }}>{initials(q.journalist)}</span>
        <div className="grow">
          <div className="faint" style={{ fontSize: 12 }}>{q.journalist} · {q.outlet}{p ? <> · tentang <Link to={`/player/${p.id}`}>{p.handle}</Link></> : null}</div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>"{q.text}"</div>
        </div>
      </div>
      {q.picked !== undefined ? (
        <div style={{ marginLeft: 38 }}>
          <div><span className="badge">{PRESS_TONES[q.answers[q.picked].tone].label}</span> "{q.answers[q.picked].text}"</div>
          {q.reaction && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{q.reaction}</div>}
        </div>
      ) : live ? (
        <div className="col" style={{ gap: 6, marginLeft: 38 }}>
          {q.answers.map((a, i) => (
            <button key={i} className="btn ghost" style={{ justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", height: "auto", padding: "8px 10px" }} onClick={() => onPick?.(i)}>
              <span className="badge" style={{ marginRight: 8, flexShrink: 0 }}>{PRESS_TONES[a.tone].label}</span>{a.text}
            </button>
          ))}
        </div>
      ) : <div className="faint" style={{ marginLeft: 38, fontSize: 12 }}>Dijawab asisten.</div>}
    </div>
  );
}

function ConfPanel({ c, live }: { c: PressConf; live?: boolean }) {
  const act = useGame((s) => s.act);
  const cur = c.questions.findIndex((q) => q.picked === undefined);
  const shown = live ? c.questions.slice(0, cur + 1) : c.questions;
  return (
    <Panel title={c.title} tight right={<span className="faint" style={{ fontSize: 12 }}>
      {live ? `Pertanyaan ${cur + 1} dari ${c.questions.length} · batas ${fmtShort(c.deadline)}` : c.status === "skipped" ? "Diwakili asisten" : fmtShort(c.date)}
    </span>}>
      {c.headline && !live && <div className="note" style={{ margin: 10 }}>📰 {c.headline}</div>}
      {shown.map((q, i) => <QA key={i} q={q} live={live && i === cur} onPick={(ai) => act((g) => answerPress(g, i, ai), { save: true })} />)}
      {live && (
        <div className="row" style={{ padding: 12, gap: 8, borderTop: "1px solid var(--line)" }}>
          <span className="faint grow" style={{ fontSize: 12 }}>Nada jawaban memengaruhi moral tim, pemain yang ditanyakan, fans, owner, dan bisa memanaskan lawan.</span>
          <button className="btn sm ghost" onClick={() => act((g) => skip(g, "user"), { save: true })}>{cur > 0 ? "Akhiri konferensi" : "Kirim asisten"}</button>
        </div>
      )}
    </Panel>
  );
}

export function Press() {
  const g = useG();
  const s = g.press ?? { log: [], tones: {} as Partial<Record<PressTone, number>> };
  const style = mediaStyle(g);
  const [showAll, setShowAll] = useState(false);
  const tones = (Object.keys(PRESS_TONES) as PressTone[]).map((k) => [k, s.tones[k] ?? 0] as const);
  const total = tones.reduce((a, [, n]) => a + n, 0);
  const log = showAll ? s.log : s.log.slice(0, 5);
  return (
    <>
      <PageHead title="Konferensi pers" sub="Sebelum dan sesudah laga, wartawan menunggu. Jawabanmu jadi berita, memengaruhi ruang ganti dan lawan, dan klaim berani akan ditagih." />
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          {s.open ? <ConfPanel c={s.open} live /> : <div className="empty">Tidak ada konferensi pers yang menunggu. Konferensi diadakan sehari sebelum laga dan setelah laga.</div>}
          {log.map((c) => <ConfPanel key={c.id} c={c} />)}
          {s.log.length > 5 && !showAll && <button className="btn sm ghost" onClick={() => setShowAll(true)}>Tampilkan semua ({s.log.length})</button>}
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Gaya media">
            <div style={{ fontSize: 18, fontWeight: 700 }}>{style.label}</div>
            <div className="faint" style={{ fontSize: 12, marginBottom: 8 }}>Dari {style.total} jawaban. Terbentuk setelah enam jawaban.</div>
            {tones.map(([k, n]) => (
              <div key={k} className="row" style={{ gap: 8, fontSize: 12, marginTop: 4 }}>
                <span style={{ width: 70 }}>{PRESS_TONES[k].label}</span>
                <div className="grow" style={{ background: "var(--line)", height: 6, borderRadius: 3 }}><div style={{ width: `${total ? (100 * n) / total : 0}%`, background: "var(--accent)", height: 6, borderRadius: 3 }} /></div>
                <span className="mono" style={{ width: 20, textAlign: "right" }}>{n}</span>
              </div>
            ))}
          </Panel>
          {s.claim && <Panel title="Klaim yang diingat media"><div className="muted" style={{ fontSize: 13 }}>"{s.claim.text}" (vs {g.teams[s.claim.oppId]?.name})</div></Panel>}
          <Panel title="Berita utama">
            {s.log.filter((c) => c.headline).length === 0 ? <div className="empty">Belum ada.</div> :
              s.log.filter((c) => c.headline).slice(0, 8).map((c) => <div key={c.id} className="list-item" style={{ fontSize: 13 }}>📰 {c.headline}</div>)}
          </Panel>
        </div>
      </div>
    </>
  );
}
