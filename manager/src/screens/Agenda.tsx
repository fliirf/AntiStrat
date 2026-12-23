// The manager's desk: what came up today, one decision at a time, plus what the team is doing.
import { useState } from "react";
import { Link } from "react-router-dom";
import { answerItem, KIND, nextStop, openItems, staffAnswer, type WorkItem } from "../game/agenda";
import { MAP_NAMES } from "../game/data/agents";
import { daily, playsOn, sessionsOn, type DayLog } from "../game/daily";
import { dayName, daysBetween, fmtLong, fmtShort, weekday } from "../game/dates";
import { delegated, dutyOf, dutyStaff } from "../game/delegate";
import { cardLabel } from "../game/gameplan";
import { money } from "../game/format";
import { computeCA, knowledgeOf, marketValue, paEstimate, stars } from "../game/player";
import { useG, useGame } from "../game/store";
import { SESSION_LABEL } from "../game/tactics";
import { campNow } from "../game/travel";
import type { GameState } from "../game/types";
import { ChoiceCard, Seg } from "../components/Choice";
import { Icon } from "../components/icons";
import { GuidePanel, PhasePanel } from "../components/PhasePanel";
import { ProgramCards } from "../components/Programs";
import { ScrimPicker } from "../components/ScrimPicker";
import { PageHead, Panel, Stars } from "../components/ui";

export function Agenda() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [pick, setPick] = useState<string | null>(null);
  const open = [...openItems(g)].reverse();
  const cur = open.find((x) => x.id === pick) ?? open[0];
  const done = (g.daily?.items ?? []).filter((x) => x.chosen !== undefined && x.closed === g.date);
  const stop = nextStop(g);
  if (g.unemployed) return <><PageHead title="Agenda" /><Panel><div className="empty">Kamu belum pegang tim. <Link to="/career" style={{ textDecoration: "underline" }}>Lihat lowongan</Link></div></Panel></>;
  return (
    <>
      <PageHead title="Agenda" sub={`${fmtLong(g.date)}. ${open.length ? `${open.length} keputusan menunggu. Yang tidak kamu jawab sampai tenggatnya diputuskan staf.` : "Semua urusan hari ini beres."}`}
        right={open.length > 1 ? <button className="btn" onClick={() => act((d, rng) => { for (const x of open) staffAnswer(d, rng, x.id); }, { save: true })}>Serahkan semua ke staf</button> : undefined} />
      <div className="agenda">
        <div className="col" style={{ gap: 14 }}>
          {open.length > 1 && (
            <div className="queue" role="tablist" aria-label="Keputusan menunggu">
              {open.map((x) => <button key={x.id} role="tab" aria-selected={x === cur} className={x === cur ? "on" : ""} onClick={() => setPick(x.id)}><Icon name={KIND[x.kind].icon} size={17} /><span>{KIND[x.kind].label}</span></button>)}
            </div>
          )}
          {cur ? <Item key={cur.id} g={g} x={cur} /> : (
            <Panel>
              <div className="clear">
                <h2>Tidak ada yang menunggu</h2>
                <p className="muted">Tekan Lanjut untuk memajukan waktu. Pemberhentian berikutnya {stop.label}, {dayName(weekday(stop.date))} {fmtShort(stop.date)}.</p>
                <div className="row wrap"><button className="btn primary" onClick={() => document.getElementById("continue-btn")?.click()}>Lanjut</button><Link className="btn" to="/training">Ubah latihan</Link><Link className="btn" to="/tactics">Atur strategi</Link></div>
              </div>
            </Panel>
          )}
          {done.length > 0 && (
            <Panel title="Diputuskan hari ini" tight>
              {done.map((x) => <div key={x.id} className="list-item"><Icon name="check" size={16} /><span className="grow"><b>{x.title}</b><br /><span className="muted">{x.outcome}</span></span>{x.auto && <span className="badge">Oleh staf</span>}</div>)}
            </Panel>
          )}
          <LogPanel log={g.daily?.log ?? []} today={g.date} />
        </div>
        <div className="col" style={{ gap: 14 }}>
          <GuidePanel />
          <TodayPanel g={g} />
          <PhasePanel />
          <Panel title="Kapan Lanjut berhenti?">
            <Seg label="Kapan Lanjut berhenti" value={g.daily?.pace ?? "kerja"} onChange={(v) => act((d) => { daily(d).pace = v; }, { save: true })} options={[["harian", "Tiap hari"], ["kerja", "Ada kerjaan"], ["penting", "Penting saja"]]} />
            <div className="faint" style={{ marginTop: 8 }}>{{ harian: "Waktu maju sehari demi sehari.", kerja: "Berhenti tiap ada keputusan, laporan, atau match.", penting: "Hanya match dan pesan penting. Agenda diputuskan staf kalau kamu lewati." }[g.daily?.pace ?? "kerja"]}</div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Item({ g, x }: { g: GameState; x: WorkItem }) {
  const act = useGame((s) => s.act);
  const k = KIND[x.kind], s = x.by ? g.staff[x.by] : undefined, left = daysBetween(g.date, x.due);
  const duty = k.duty, holder = duty ? dutyStaff(g, duty) : null;
  const answer = (i: number) => act((d, rng) => { answerItem(d, rng, x.id, i); }, { save: true });
  return (
    <section className="work">
      <header>
        <span className="work-k"><Icon name={k.icon} size={18} />{k.label}{left > 0 && <span className="faint">bisa dijawab sampai {fmtShort(x.due)}</span>}</span>
        <h2>{x.title}</h2>
        <p>{x.body}</p>
      </header>
      {!!x.facts?.length && <dl className={`facts ${x.kind === "evaluasi" || x.kind === "hasilscrim" ? "long" : ""}`}>{x.facts.map(([a, b, tone], i) => <div key={i}><dt>{a}</dt><dd className={tone ?? ""}>{b}</dd></div>)}</dl>}
      {!!x.d.leads?.length && <Leads g={g} x={x} />}
      <div className="advice"><b>{s ? s.name : "Staf pelatih"}:</b> {x.why}</div>
      {x.kind === "rapat" ? <><ProgramCards agenda />{x.d.keys?.includes("tetap") && <div className="row"><button className="btn" onClick={() => answer(x.d.keys!.indexOf("tetap"))}>Pakai jadwal yang kuubah sendiri</button></div>}</>
        : x.kind === "scrim" ? <ScrimPicker />
        : <div className={`choices ${x.options.length === 4 ? "four" : ""}`}>{x.options.map((o, i) => <ChoiceCard key={i} title={o.label} rec={i === x.rec} onClick={() => answer(i)}><span className="choice-t">{o.help}</span></ChoiceCard>)}</div>}
      <footer>
        <button className="btn sm" onClick={() => act((d, rng) => { staffAnswer(d, rng, x.id); }, { save: true })}>Kali ini biar staf</button>
        {duty && holder && !delegated(g, duty) && <button className="btn sm ghost" title={dutyOf(duty).help} onClick={() => act((d, rng) => { daily(d).delegate[duty] = true; staffAnswer(d, rng, x.id); }, { save: true })}>Selalu serahkan {dutyOf(duty).label.toLowerCase()} ke {holder.name}</button>}
      </footer>
    </section>
  );
}

function Leads({ g, x }: { g: GameState; x: WorkItem }) {
  return (
    <div className="table-wrap"><table className="t">
      <thead><tr><th>Pemain</th><th>Kemampuan</th><th>Potensi</th><th className="num">Nilai</th><th>Catatan</th></tr></thead>
      <tbody>{x.d.leads!.map((l) => { const p = g.players[l.id]; if (!p) return null; const kn = knowledgeOf(g, p); return (
        <tr key={l.id}><td><Link to={`/player/${l.id}`}><b>{p.handle}</b></Link></td><td><Stars n={stars(computeCA(p))} /></td><td><Stars n={0} range={paEstimate(p, kn * 0.8)} /></td><td className="num mono">{money(marketValue(p, g.date))}</td><td className="muted" style={{ whiteSpace: "normal" }}>{l.note}</td></tr>); })}</tbody>
    </table></div>
  );
}

function TodayPanel({ g }: { g: GameState }) {
  const match = playsOn(g, g.date), camp = campNow(g), slots = sessionsOn(g, g.date), d = g.daily;
  const rest = slots.every((s) => s === "istirahat");
  return (
    <Panel title="Tim hari ini" right={<Link className="btn sm ghost" to="/training">Ubah</Link>}>
      {match ? <b>Hari match</b> : rest ? <b>Istirahat penuh</b> : <div className="nowday">{slots.map((s, i) => <div key={i}><span className="faint">{i ? "Malam" : "Siang"}</span><b>{SESSION_LABEL[s]}</b></div>)}</div>}
      {camp && <div className="faint" style={{ marginTop: 6 }}>Jadwal bootcamp.</div>}
      {d?.mapFocus && <div className="muted" style={{ marginTop: 8 }}>Playbook fokus ke {MAP_NAMES[d.mapFocus]}{d.mapFocusUntil ? ` sampai ${fmtShort(d.mapFocusUntil)}` : ""}.</div>}
      {!!d?.drill?.length && <div className="muted" style={{ marginTop: 4 }}>Kartu yang dilatih: {d.drill.map((k) => cardLabel(k)).join(", ")}.</div>}
      {d?.fix && d.fix.until >= g.date && <div className="muted" style={{ marginTop: 4 }}>Dibenahi minggu ini: {d.fix.label.toLowerCase()}.</div>}
    </Panel>
  );
}

function LogPanel({ log, today }: { log: DayLog[]; today: string }) {
  const [all, setAll] = useState(false);
  const days = [...new Set(log.map((l) => l.date))].slice(0, all ? 14 : 4);
  if (!days.length) return null;
  return (
    <Panel title="Catatan harian tim" tight>
      {days.map((x) => <div key={x} className="daylog"><b>{x === today ? "Hari ini" : `${dayName(weekday(x))}, ${fmtShort(x)}`}</b><div>{log.filter((l) => l.date === x).reverse().map((l, i) => <p key={i} className={l.tone ?? ""}>{l.text}</p>)}</div></div>)}
      {!all && new Set(log.map((l) => l.date)).size > 4 && <button className="btn ghost sm" style={{ margin: 8 }} onClick={() => setAll(true)}>Lihat lebih lama</button>}
    </Panel>
  );
}
