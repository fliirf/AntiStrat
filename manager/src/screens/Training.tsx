import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MAP_NAMES } from "../game/data/agents";
import { BUDGET, budgetCost, daily, isOut, LOAD, log, onLeave, squad, type BudgetLevel, type BudgetLine, type LoadLevel } from "../game/daily";
import { dayName, fmtShort } from "../game/dates";
import { delegated, DUTIES, dutySkill, dutyStaff } from "../game/delegate";
import { money } from "../game/format";
import { computeCA } from "../game/player";
import { matchProgram } from "../game/programs";
import { scrimLog, SCRIM_GOALS } from "../game/scrims";
import { focusLabel } from "../game/skills";
import { useG, useGame } from "../game/store";
import { SESSION_LABEL } from "../game/tactics";
import { campNow } from "../game/travel";
import { canBreak, canPsych, canTeamOff, giveBreak, PSYCH_COST, psychSession, stressLabel, stressOf, teamDayOff } from "../game/wellbeing";
import type { Player, SessionKind, TrainingFocus } from "../game/types";
import { DrillPicker } from "../components/DrillPicker";
import { CampPanel, TripPanel } from "../components/Camp";
import { Seg } from "../components/Choice";
import { fatigueTone, ForecastView, ProgramCards } from "../components/Programs";
import { MapChips, ScrimPicker } from "../components/ScrimPicker";
import { Bar, PageHead, Panel, Portrait, Tabs } from "../components/ui";

const TABS = [["program", "Program"], ["scrim", "Scrim"], ["bootcamp", "Bootcamp & perjalanan"], ["pemain", "Pemain & istirahat"], ["staf", "Staf & anggaran"]] as [string, string][];
const HELP: Record<SessionKind, string> = { scrim: "Main lawan tim lain. Chemistry dan pengalaman.", vod: "Tonton rekaman. Taktik dan mental.", aim: "Aim dan duel. Mekanik.", utility: "Lineup dan skill agent. Taktik.", playbook: "Ulang strategi di map. Familiaritas map.", istirahat: "Tidak ada sesi. Kelelahan turun." };
const SESSIONS = Object.keys(SESSION_LABEL) as SessionKind[];
const FOCUS: [TrainingFocus, string, string][] = [["umum", "Umum", "Semua atribut sedikit demi sedikit"], ["aim", "Mekanik", "Aim, reaksi, spray"], ["utility", "Taktik", "Utility dan pengambilan keputusan"], ["komunikasi", "Komunikasi", "Kerja sama dan komunikasi"], ["peran", "Peran", "Atribut peran utamanya"], ["istirahat", "Istirahat", "Latihan minimal"]];

export function Training() {
  const { tab = "program" } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHead title="Latihan" sub="Atur apa yang dilatih tim, dengan siapa, dan kapan mereka istirahat." />
      <Tabs tabs={TABS} value={tab} onChange={(t) => nav(t === "program" ? "/training" : `/training/${t}`)} />
      {tab === "scrim" ? <ScrimTab /> : tab === "bootcamp" ? <div className="col" style={{ gap: 14 }}><CampPanel /><TripPanel /></div> : tab === "pemain" ? <PlayersTab /> : tab === "staf" ? <StaffTab /> : <ProgramTab />}
    </>
  );
}

function Held({ duty, children }: { duty: "latihan" | "scrim" | "beban"; children: string }) {
  const g = useG();
  const act = useGame((s) => s.act);
  if (!delegated(g, duty)) return null;
  return <div className="note row wrap between"><span><b>{dutyStaff(g, duty)!.name}</b> {children}</span><button className="btn sm" onClick={() => act((d) => { daily(d).delegate[duty] = false; }, { save: true })}>Ambil alih</button></div>;
}

function ProgramTab() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [brush, setBrush] = useState<SessionKind>("scrim");
  const plan = g.teams[g.userTeamId].tactics.training, held = delegated(g, "latihan");
  const set = (day: number, slot: number) => act((d) => { d.teams[d.userTeamId].tactics.training.week[day][slot] = brush; }, { save: true });
  const units = squad(g).reduce((s, p) => s + (p.focus && p.focus !== "umum" ? 2 : 1) + (p.skillFocus ? 1 : 0), 0);
  const cap = g.teams[g.userTeamId].staffIds.map((id) => g.staff[id]).filter((s) => s?.role === "aimCoach" || s?.role === "tacticalCoach").length * 5 + 2;
  return (
    <div className="col" style={{ gap: 14 }}>
      <Held duty="latihan">memilih program latihan tiap Senin.</Held>
      {campNow(g) && <div className="note warn">Tim sedang bootcamp. Jadwal ini dipakai lagi setelah bootcamp selesai.</div>}
      <Panel title="Pilih program minggu ini"><ProgramCards /></Panel>
      <Panel title="Atur sendiri per sesi" right={<span className="muted">{matchProgram(plan)?.label ?? "Jadwal sendiri"}</span>}>
        <div className="col" style={{ gap: 14 }}>
          <div><div className="muted" style={{ marginBottom: 8 }}>Pilih jenis sesi, lalu klik kotak di jadwal.</div>
            <div className="chips" role="group" aria-label="Jenis sesi">{SESSIONS.map((s) => <button key={s} type="button" title={HELP[s]} aria-pressed={brush === s} className={brush === s ? "on" : ""} onClick={() => setBrush(s)}><b>{SESSION_LABEL[s]}</b></button>)}</div>
            <div className="faint" style={{ marginTop: 6 }}>{HELP[brush]}</div></div>
          <div className="plan-wrap"><div className="wplan">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <div key={d}><b>{dayName(d)}</b>{[0, 1].map((slot) => { const s = plan.week[d][slot]; return <button key={slot} type="button" className={`s-${s}`} disabled={held} aria-label={`${dayName(d)} ${slot ? "malam" : "siang"}: ${SESSION_LABEL[s]}`} onClick={() => set(d, slot)}><span>{slot ? "Malam" : "Siang"}</span>{SESSION_LABEL[s]}</button>; })}</div>
            ))}
          </div></div>
          <label className="row" style={{ gap: 14 }}><span className="muted">Intensitas</span>
            <input type="range" min={20} max={100} step={5} disabled={held} value={plan.intensity} className="grow" onChange={(e) => act((d) => { d.teams[d.userTeamId].tactics.training.intensity = Number(e.target.value); })} onPointerUp={() => act(() => undefined, { save: true })} />
            <span className="mono">{plan.intensity}</span></label>
          <div className="wide-fc"><ForecastView week={plan.week} intensity={plan.intensity} /></div>
          {units > cap && <div className="note warn">Pelatih kewalahan: {units} dari {cap} unit perhatian terpakai, jadi latihan individu kurang efektif. Kurangi fokus individu atau <Link to="/staff" style={{ textDecoration: "underline" }}>tambah pelatih</Link>.</div>}
        </div>
      </Panel>
      <Panel title="Kartu strategi yang dilatih" right={<Link className="btn sm ghost" to="/tactics">Buka strategi</Link>}><DrillPicker /></Panel>
      <Panel title="Map yang digarap di sesi playbook">
        <MapChips value={g.daily?.mapFocus ?? "auto"} auto="Semua map" onChange={(m) => act((d) => { const x = daily(d); x.mapFocus = m === "auto" ? undefined : m; x.mapFocusUntil = undefined; }, { save: true })} />
        <div className="faint" style={{ marginTop: 8 }}>Angkanya familiaritas, 0 sampai 100. Fokus satu map naik hampir tiga kali lebih cepat, tapi map lain pelan-pelan dilupakan.</div>
      </Panel>
    </div>
  );
}

function ScrimTab() {
  const g = useG();
  const list = scrimLog(g).slice(0, 12);
  return (
    <div className="col" style={{ gap: 14 }}>
      <Held duty="scrim">mencari partner dan menentukan tujuan scrim tiap minggu.</Held>
      <Panel title="Scrim minggu ini">{campNow(g) ? <div className="muted">Selama bootcamp, scrim diatur bersama tim di lokasi.</div> : <ScrimPicker />}</Panel>
      <Panel title="Hasil scrim" tight>
        {list.length ? <div className="table-wrap"><table className="t">
          <thead><tr><th>Tanggal</th><th>Lawan</th><th>Map</th><th>Skor</th><th>Tujuan</th><th>Catatan</th></tr></thead>
          <tbody>{list.map((s, i) => { const t = g.teams[s.partner]; return (
            <tr key={i}><td className="faint">{fmtShort(s.date)}</td><td>{t ? <Link to={`/team/${t.id}`}>{t.name}</Link> : "?"}</td><td>{MAP_NAMES[s.map] ?? "–"}</td>
              <td className={`mono ${s.map === "-" ? "" : s.score[0] > s.score[1] ? "good" : "bad"}`}>{s.map === "-" ? "Batal" : s.score.join("-")}</td><td className="muted">{SCRIM_GOALS.find((x) => x.key === s.goal)?.label ?? "–"}</td><td className="muted" style={{ whiteSpace: "normal", minWidth: 220 }}>{s.note}</td></tr>); })}</tbody>
        </table></div> : <div className="empty">Belum ada scrim. Hasilnya muncul di sini setelah hari scrim pertama.</div>}
      </Panel>
    </div>
  );
}

function PlayersTab() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId];
  const ps = [...squad(g)].sort((a, b) => Number(t.starters.includes(b.id)) - Number(t.starters.includes(a.id)) || b.fatigue - a.fatigue);
  return (
    <div className="col" style={{ gap: 14 }}>
      <Held duty="beban">mengatur beban dan libur pemain.</Held>
      <div className="row wrap between"><span className="muted">Kelelahan di atas 55 menurunkan kualitas latihan dan performa. Beban mental di atas 85 bisa berujung burnout.</span>
        <button className="btn" disabled={!canTeamOff(g)} title="Semua pemain: beban mental -10, kelelahan -10, familiaritas map -1,5. Sekali tiap dua minggu." onClick={() => act((d) => { teamDayOff(d); log(d, "Seluruh tim diliburkan."); }, { save: true })}>Liburkan seluruh tim</button></div>
      <div className="tcards">{ps.map((p) => <PlayerCard key={p.id} p={p} starter={t.starters.includes(p.id)} />)}</div>
    </div>
  );
}

function PlayerCard({ p, starter }: { p: Player; starter: boolean }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const st = Math.round(stressOf(p)), f = Math.round(p.fatigue), r = g.daily?.lastRate[p.id], h = p.caHistory, held = delegated(g, "beban");
  const d3 = h.length >= 2 ? computeCA(p) - h[Math.max(0, h.length - 4)].ca : 0;
  const psych = g.teams[g.userTeamId].staffIds.some((id) => g.staff[id]?.role === "psychologist");
  const state = isOut(g, p) ? <span className="badge bad">{p.injuryNote ?? "Cedera"} sampai {fmtShort(p.injuryUntil!)}</span> : onLeave(g, p) ? <span className="badge info">Libur sampai {fmtShort(g.daily!.rest[p.id])}</span> : starter ? <span className="badge">Starter</span> : <span className="badge">Cadangan</span>;
  return (
    <article className="tcard">
      <header><Portrait p={p} size={42} /><span className="grow"><Link to={`/player/${p.id}`}><b>{p.handle}</b></Link><span className="faint">CA {computeCA(p)}{d3 ? <span className={d3 > 0 ? "good" : "bad"}> ({d3 > 0 ? "+" : ""}{d3} dalam 3 bulan)</span> : ""}</span></span>{state}</header>
      <div className="pc-stats">
        <span>Kelelahan</span><span style={{ width: 80 }}><Bar v={f} color={`var(--${fatigueTone(f)})`} /></span><span className={`mono ${fatigueTone(f)}`}>{f}</span>
        <span>Beban mental</span><span style={{ width: 80 }}><Bar v={st} color={`var(--${st >= 70 ? "bad" : st >= 50 ? "warn" : "good"})`} /></span><span className={st >= 70 ? "bad" : st >= 50 ? "warn" : "good"}>{stressLabel(st)}</span>
        <span>Latihan minggu lalu</span><span style={{ width: 80 }}><Bar v={(r ?? 0) * 10} /></span><span className={`mono ${r === undefined ? "faint" : r >= 7 ? "good" : r < 6 ? "bad" : ""}`}>{r === undefined ? "–" : r.toFixed(1)}</span>
      </div>
      <div className="pc-row"><span className="muted">Beban</span><Seg label={`Beban ${p.handle}`} value={p.load ?? "normal"} onChange={(v) => { if (!held) act((d) => { d.players[p.id].load = v; }, { save: true }); }} options={(Object.keys(LOAD) as LoadLevel[]).map((k) => [k, LOAD[k].label, LOAD[k].help])} /></div>
      <div className="pc-row"><span className="muted">Fokus</span><Seg label={`Fokus ${p.handle}`} value={p.focus ?? "umum"} onChange={(v) => act((d) => { d.players[p.id].focus = v; }, { save: true })} options={FOCUS} /></div>
      <footer>
        <button className="btn sm" disabled={!canBreak(g, p)} title="Beban mental -25, kelelahan -15, morale +3. Sekali tiap tiga minggu." onClick={() => act((d) => { giveBreak(d, p.id); log(d, `${p.handle} diberi libur.`); }, { save: true })}>Beri libur</button>
        <button className="btn sm" disabled={!canPsych(g, p)} title={psych ? "Sekali seminggu." : `Tidak ada psikolog di staf, jadi sesi luar ${money(PSYCH_COST)}.`} onClick={() => act((d) => psychSession(d, p.id), { save: true })}>Sesi psikolog</button>
        <Link className="btn sm ghost" to={`/player/${p.id}`}>{p.skillFocus ? `Skill: ${focusLabel(p.skillFocus)}` : "Latih skill khusus"}</Link>
      </footer>
    </article>
  );
}

function StaffTab() {
  const g = useG();
  const act = useGame((s) => s.act);
  const t = g.teams[g.userTeamId], b = g.daily?.budget ?? { fisik: 1, scrim: 1, scouting: 1 }, c = budgetCost(t, b as Record<BudgetLine, BudgetLevel>);
  return (
    <div className="col" style={{ gap: 14 }}>
      <Panel title="Siapa yang mengerjakan" tight right={<button className="btn sm ghost" onClick={() => act((d) => { const all = DUTIES.every((x) => delegated(d, x.key) || !dutyStaff(d, x.key)); for (const x of DUTIES) daily(d).delegate[x.key] = !all; }, { save: true })}>{DUTIES.every((x) => delegated(g, x.key) || !dutyStaff(g, x.key)) ? "Pegang semua sendiri" : "Serahkan semua"}</button>}>
        {DUTIES.map((x) => { const s = dutyStaff(g, x.key), on = delegated(g, x.key), v = s ? Math.round(dutySkill(s, x.key)) : 0; return (
          <div key={x.key} className="duty">
            <span><b>{x.label}</b><span className="muted">{on ? x.help : x.you}</span></span>
            <span className="duty-s">{s ? <><span>{s.name}</span><span className={v >= 14 ? "good" : v >= 9 ? "warn" : "bad"}>Kemampuan {v} dari 20</span></> : <Link to="/staff" style={{ textDecoration: "underline" }}>Belum ada stafnya, rekrut dulu</Link>}</span>
            <Seg label={x.label} value={on ? "staf" : "aku"} onChange={(k) => act((d) => { daily(d).delegate[x.key] = k === "staf" && !!s; }, { save: true })} options={[["aku", "Aku"], ["staf", "Staf"]]} />
          </div>); })}
      </Panel>
      <Panel title="Anggaran operasional" right={<span className={c > 0 ? "warn" : c < 0 ? "good" : "muted"}>{c > 0 ? `Tambahan ${money(c)}` : c < 0 ? `Hemat ${money(-c)}` : "Biaya standar"}{c ? " per bulan" : ""}</span>} tight>
        {(Object.keys(BUDGET) as BudgetLine[]).map((k) => (
          <div key={k} className="duty"><span><b>{BUDGET[k].label}</b><span className="muted">{BUDGET[k].levels[b[k]]}.</span></span><span />
            <Seg label={BUDGET[k].label} value={b[k]} onChange={(v) => act((d) => { daily(d).budget[k] = v; }, { save: true })} options={[[0, "Hemat"], [1, "Normal"], [2, "Tambah"]] as [BudgetLevel, string][]} /></div>
        ))}
        <div className="faint" style={{ padding: "10px 16px" }}>Ditagih tiap tanggal 1 dan masuk ke Keuangan.</div>
      </Panel>
    </div>
  );
}
