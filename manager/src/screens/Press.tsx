import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtShort } from "../game/dates";
import { J_STYLES, journalistById, pressRoom, relLabel, relOf } from "../game/journalists";
import { answerPress, delegatePress, mediaStyle, PRESS_TONES, pressDeputy, skip, toneWorn, type PressConf, type PressQ, type PressTone } from "../game/press";
import type { PressAnswer } from "../game/presstypes";
import { useG, useGame } from "../game/store";
import type { GameState } from "../game/types";
import { Meter, PageHead, Panel, Portrait } from "../components/ui";

const initials = (n: string) => n.split(" ").map((x) => x[0]).join("").slice(0, 2);
const relTone = (v: number) => (v >= 58 ? "good" : v < 42 ? "bad" : "muted");

/** Who an answer is likely to touch, in words a new player understands. No numbers on purpose. */
function hints(g: GameState, conf: PressConf, q: PressQ, a: PressAnswer): { text: string; tone: string }[] {
  const out: { text: string; tone: string }[] = [], fx = a.fx;
  const add = (who: string, d?: number) => { if (d) out.push({ text: `${who} ${d > 0 ? "▲" : "▼"}`, tone: d > 0 ? "good" : "bad" }); };
  const p = q.playerId ? g.players[q.playerId] : undefined;
  add("Tim", fx.team);
  if (p?.teamId === g.userTeamId) add(p.handle, fx.player);
  add("Fans", fx.fans && Math.abs(fx.fans) >= 500 ? fx.fans : 0);
  add("Owner", fx.trust);
  if (fx.pro) out.push({ text: "Menuntut pemain", tone: "warn" });
  if (fx.mind) out.push({ text: "Memancing lawan", tone: "warn" });
  if ((fx.claim && conf.kind === "pre") || fx.stance) out.push({ text: "Akan ditagih", tone: "warn" });
  if (fx.promise) out.push({ text: "Jadi janji", tone: "warn" });
  if (!out.length) out.push({ text: "Aman", tone: "" });
  return out;
}

/** The journalist asking, with how the two of you get on. */
function Asker({ q }: { q: PressQ }) {
  const g = useG();
  const j = journalistById(q.jid);
  const rel = j ? relOf(g, j.id) : 50;
  return (
    <div className="press-asker">
      <span className="avatar">{initials(q.journalist ?? "?")}</span>
      <div><b>{q.journalist}</b>{q.follow && <span className="badge warn">Pertanyaan susulan</span>}<br />
        <span className="muted">{q.outlet}{j && <> · <span title={J_STYLES[j.style].help}>{J_STYLES[j.style].label}</span> · <span className={relTone(rel)}>{relLabel(rel)}</span></>}</span></div>
    </div>
  );
}

/** One question with the answer given and what came of it. */
function Said({ q }: { q: PressQ }) {
  const g = useG();
  const a = q.picked !== undefined ? q.answers[q.picked] : undefined;
  return (
    <div className="press-said">
      <div className="muted"><b>{q.journalist}</b>: {q.text}</div>
      {a ? <p><span className="badge">{q.by ? q.by : PRESS_TONES[a.tone].label}</span> {a.text}</p> : <p className="faint">{q.by ? `Dijawab ${q.by}.` : "Tidak dijawab."}</p>}
      {(q.reaction || !!q.moves?.length || !!q.taste) && a && !q.by && (
        <div className="press-react">
          {q.moves?.map((m) => g.players[m.id] && <Link key={m.id} to={`/player/${m.id}`} className={`badge ${m.d > 0 ? "good" : "bad"}`} title={`Morale ${m.d > 0 ? "+" : ""}${m.d}`}>{g.players[m.id].handle} {m.d > 0 ? "▲" : "▼"}</Link>)}
          {q.taste ? <span className={q.taste > 0.5 ? "good" : q.taste < 0 ? "bad" : "muted"}>{q.taste > 0.5 ? `${q.journalist} puas dengan jawabanmu.` : q.taste < 0 ? `${q.journalist} tidak puas.` : ""}</span> : null}
          <span className="muted">{q.reaction}</span>
        </div>
      )}
    </div>
  );
}

function Live({ c }: { c: PressConf }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const cur = c.questions.findIndex((q) => q.picked === undefined);
  const q = c.questions[cur];
  const dep = pressDeputy(g);
  const p = q?.playerId ? g.players[q.playerId] : undefined;
  if (!q) return null;
  return (
    <section className="panel press-live" aria-live="polite">
      <header className="press-stage">
        <div className="grow"><h2>{c.title}</h2><span>Pertanyaan {cur + 1} dari {c.questions.length}</span></div>
        <div className="press-dots" aria-hidden="true">{c.questions.map((_x, i) => <i key={i} className={i < cur ? "done" : i === cur ? "now" : ""} />)}</div>
      </header>
      <div className="press-q">
        <div className="row between wrap" style={{ gap: 12 }}>
          <Asker q={q} />
          {p && <Link to={`/player/${p.id}`} className="press-about"><Portrait p={p} size={40} /><span><span className="muted">Tentang</span><br /><b>{p.handle}</b></span></Link>}
        </div>
        <blockquote>{q.text}</blockquote>
        <div className="press-answers">
          {q.answers.map((a, i) => (
            <button key={`${cur}-${i}`} onClick={() => act((d) => answerPress(d, cur, i), { save: true })}>
              <span className="tone">{PRESS_TONES[a.tone].label}{toneWorn(c, a.tone) && <em title="Nada ini sudah dipakai dua kali, efek baiknya tinggal separuh"> · mulai basi</em>}</span>
              <span className="say">{a.text}</span>
              <span className="fx">{hints(g, c, q, a).map((h) => <span key={h.text} className={h.tone || "faint"}>{h.text}</span>)}</span>
            </button>
          ))}
        </div>
      </div>
      <footer className="press-foot">
        <span className="muted grow">{c.jid ? `Berlaku sampai ${fmtShort(c.deadline)}. ` : ""}{dep.name} bisa menggantikanmu: aman, tapi pengaruhnya kecil.</span>
        <button className="btn sm" onClick={() => act((d) => delegatePress(d), { save: true })}>{cur > 0 ? "Serahkan sisanya" : "Serahkan"} ke {dep.name}</button>
        <button className="btn sm ghost" title="Wartawan yang belum dapat jawaban akan kesal" onClick={() => act((d) => skip(d, "user"), { save: true })}>{cur > 0 ? "Tinggalkan ruangan" : "Tolak"}</button>
      </footer>
      {cur > 0 && <div className="press-log">{c.questions.slice(0, cur).reverse().map((x) => <Said key={x.topic} q={x} />)}</div>}
    </section>
  );
}

const word = (n: number, up: string, down: string, flat: string) => (n >= 1 ? <span className="good">{up}</span> : n <= -1 ? <span className="bad">{down}</span> : <span className="muted">{flat}</span>);

/** What came out of a conference: the papers first, then the transcript. */
function Result({ c, fresh }: { c: PressConf; fresh?: boolean }) {
  const s = c.sum;
  const body = (
    <>
      {!!c.articles?.length && (
        <div className="press-papers">
          {c.articles.map((x, i) => (
            <article key={i}>
              <span className="muted">{x.outlet} · {x.author}{x.slant !== 0 && <> · <span className={x.slant > 0 ? "good" : "bad"}>{x.slant > 0 ? "Bernada positif" : "Bernada kritis"}</span></>}</span>
              <h3>{x.title}</h3>
              <p>{x.lead}</p>
            </article>
          ))}
        </div>
      )}
      {fresh && s && c.status === "done" && (
        <div className="press-sum">
          <span>Ruang ganti<b>{word(s.team, "Senang", "Tegang", "Biasa saja")}</b></span>
          <span>Owner<b>{word(s.trust, "Puas", "Kurang senang", "Biasa saja")}</b></span>
          <span>Fans<b>{word(s.fans / 1000, "Antusias", "Kecewa", "Biasa saja")}</b></span>
          <span>Citramu<b>{word(s.rep, "Membaik", "Tercoreng", "Tetap")}</b></span>
        </div>
      )}
      <div className="press-log">{c.questions.map((q, i) => <Said key={i} q={q} />)}</div>
    </>
  );
  const when = `${fmtShort(c.date)}${c.status === "skipped" ? ` · ${c.by ? `diwakili ${c.by}` : "tidak dijawab"}` : ""}`;
  if (fresh) return <Panel title={c.title} tight right={<span className="faint">{when}</span>}>{body}</Panel>;
  return (
    <details className="panel press-old">
      <summary><span className="grow"><b>{c.headline ?? c.title}</b><br /><span className="muted">{c.title}</span></span><span className="faint nowrap">{when}</span></summary>
      {body}
    </details>
  );
}

const STANCE: Record<string, string> = { keep: "Pemain ini tidak pergi", starter: "Main di laga berikutnya", title: "Harus juara", nosign: "Tidak ada pemain baru", signing: "Pemain baru datang" };

export function Press() {
  const g = useG();
  const s = g.press ?? { log: [], tones: {} as Partial<Record<PressTone, number>> };
  const style = mediaStyle(g);
  const [showAll, setShowAll] = useState(false);
  const tones = (Object.keys(PRESS_TONES) as PressTone[]).map((k) => [k, s.tones[k] ?? 0] as const);
  const total = tones.reduce((a, [, n]) => a + n, 0);
  const fresh = !s.open && s.log[0]?.date === g.date ? s.log[0] : undefined;
  const old = s.log.filter((c) => c !== fresh);
  const log = showAll ? old : old.slice(0, 6);
  const room = pressRoom(g).sort((a, b) => relOf(g, b.id) - relOf(g, a.id));
  const record = [...(s.claim ? [{ text: s.claim.text, note: `Harus menang atas ${g.teams[s.claim.oppId]?.short ?? "lawan"}` }] : []),
    ...(s.stances ?? []).map((x) => ({ text: x.text, note: `${STANCE[x.kind]}${x.playerId && g.players[x.playerId] ? ` (${g.players[x.playerId].handle})` : ""} · sampai ${fmtShort(x.due)}` }))];
  return (
    <>
      <PageHead title="Ruang pers" sub="Wartawan bertanya soal hal yang benar-benar terjadi di timmu. Pilih jawaban: tanda di jawaban menunjukkan siapa yang akan senang (▲) atau kesal (▼)." />
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          {s.open && <Live key={s.open.id} c={s.open} />}
          {fresh && <Result c={fresh} fresh />}
          {!s.open && !fresh && <div className="panel empty">Tidak ada yang menunggu hari ini. Wartawan datang sehari sebelum match, setelah match, saat ada pemain masuk atau pergi, dan kadang meminta wawancara khusus.</div>}
          {log.length > 0 && <h2 style={{ marginTop: 6 }}>Sebelumnya</h2>}
          {log.map((c) => <Result key={c.id} c={c} />)}
          {old.length > 6 && !showAll && <button className="btn sm ghost" onClick={() => setShowAll(true)}>Tampilkan semua ({old.length})</button>}
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Ucapanmu yang dicatat" tight>
            {record.length === 0 ? <div className="empty">Belum ada. Jawaban bertanda "Akan ditagih" masuk ke sini.</div>
              : record.map((x) => <div key={x.text + x.note} className="list-item"><div><div>"{x.text}"</div><span className="faint">{x.note}</span></div></div>)}
          </Panel>
          <Panel title="Wartawan yang meliput" tight>
            {room.map((j) => {
              const v = relOf(g, j.id);
              return (
                <div key={j.id} className="list-item press-j" title={J_STYLES[j.style].help}>
                  <span className="avatar">{initials(j.name)}</span>
                  <div className="grow"><b>{j.name}</b><br /><span className="faint">{j.outlet} · {J_STYLES[j.style].label}</span></div>
                  <div className="right"><span className={relTone(v)}>{relLabel(v)}</span><Meter v={v} width={64} /></div>
                </div>
              );
            })}
          </Panel>
          <Panel title="Gaya bicaramu">
            <div className="press-style">{style.label}</div>
            <div className="faint" style={{ marginBottom: 8 }}>{total < 6 ? `Terbentuk setelah enam jawaban (baru ${total}).` : `Dari ${total} jawaban.`}</div>
            {tones.map(([k, n]) => (
              <div key={k} className="press-tone"><span>{PRESS_TONES[k].label}</span><div className="bar"><i style={{ width: `${total ? (100 * n) / total : 0}%` }} /></div><span className="mono right">{n}</span></div>
            ))}
          </Panel>
        </div>
      </div>
    </>
  );
}
