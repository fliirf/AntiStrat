import { useState } from "react";
import { Link } from "react-router-dom";
import { REGION_NAMES } from "../game/data/countries";
import { daysBetween, fmtDate } from "../game/dates";
import { delegated } from "../game/delegate";
import { money } from "../game/format";
import { CLASS_LABEL } from "../game/player";
import { BRIEFS, missionCost, missionDays, missionStaff, recallScout, sendScout, squadNeed, type Area, type Brief } from "../game/scoutmissions";
import { useG, useGame } from "../game/store";
import type { AgentClass, RegionId } from "../game/types";
import { ChoiceCard, Seg } from "./Choice";
import { Bar, Panel } from "./ui";

const areaName = (a: Area) => (a === "tier2" ? "Tier 2 region kita" : REGION_NAMES[a as RegionId]);

/** Send a scout: what to look for, where, and how thorough. */
export function MissionPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const { free, busy } = missionStaff(g);
  const need = squadNeed(g);
  const [brief, setBrief] = useState<Brief>("kebutuhan");
  const [area, setArea] = useState<Area>(g.region);
  const [cls, setCls] = useState<AgentClass | "semua">(need?.cls ?? "semua");
  const [deep, setDeep] = useState<"cepat" | "dalam">("cepat");
  const [who, setWho] = useState<string>("");
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const s = free.find((x) => x.id === who) ?? free[0];
  const cost = missionCost(g, area, deep === "dalam"), days = missionDays(g, deep === "dalam", s);
  const send = () => { let e: string | null = null; act((d) => { e = sendScout(d, s!.id, { brief, area, cls: brief === "shortlist" || cls === "semua" ? undefined : cls, deep: deep === "dalam" }); }, { save: true }); setMsg(e ? { t: e, ok: false } : { t: `${s!.name} berangkat. Laporannya masuk Agenda sekitar ${days} hari lagi.`, ok: true }); };
  return (
    <div className="col" style={{ gap: 14 }}>
      {msg && <div className={`note ${msg.ok ? "good" : "warn"}`} role="status">{msg.t}</div>}
      {busy.length > 0 && (
        <Panel title="Sedang bertugas" tight>
          {busy.map(({ s: x, m }) => { const all = Math.max(1, daysBetween(m.start, m.end)), left = Math.max(0, daysBetween(g.date, m.end)); return (
            <div key={m.id} className="list-item"><span className="grow"><b>{x.name}</b><br /><span className="muted">{BRIEFS[m.brief].label}, {areaName(m.area)}{m.cls ? `, ${CLASS_LABEL[m.cls]}` : ""}. Pulang {fmtDate(m.end)}.</span></span><span style={{ width: 110 }}><Bar v={((all - left) / all) * 100} /></span><button className="btn sm ghost" title="Biaya tidak kembali" onClick={() => act((d) => recallScout(d, m.id), { save: true })}>Panggil pulang</button></div>); })}
        </Panel>
      )}
      <Panel title="Kirim scout">
        {!free.length ? <div className="muted">{busy.length ? "Semua scout sedang bertugas." : <>Belum ada yang bisa dikirim. <Link to="/staff" style={{ textDecoration: "underline" }}>Rekrut scout di layar Staf.</Link></>}</div> : (
          <div className="col" style={{ gap: 18 }}>
            {delegated(g, "scouting") && <div className="note">Scouting sedang dipegang staf, jadi mereka juga mengirim misi sendiri tiap Senin.</div>}
            <section><h3 className="step">1. Cari apa?</h3><div className="choices four">
              {(Object.keys(BRIEFS) as Brief[]).map((k) => <ChoiceCard key={k} title={BRIEFS[k].label} on={brief === k} disabled={k === "shortlist" && !g.shortlist.length} onClick={() => setBrief(k)}><span className="choice-t">{BRIEFS[k].help}</span></ChoiceCard>)}
            </div></section>
            {brief !== "shortlist" && <>
              <section><h3 className="step">2. Ke mana?</h3><div className="chips" role="group" aria-label="Wilayah">
                {([g.region, "tier2", ...(Object.keys(REGION_NAMES) as RegionId[]).filter((r) => r !== g.region)] as Area[]).map((a) => <button key={a} type="button" aria-pressed={area === a} className={area === a ? "on" : ""} onClick={() => setArea(a)}><b>{areaName(a)}</b><span className="faint">{money(missionCost(g, a, deep === "dalam"))}</span></button>)}
              </div></section>
              <section><h3 className="step">3. Posisi apa?</h3>
                <Seg label="Posisi" value={cls} onChange={setCls} options={[["semua", "Semua"], ...(Object.entries(CLASS_LABEL) as [AgentClass, string][])]} />
                {need && <div className="faint" style={{ marginTop: 6 }}>Starter terlemah sekarang {need.player.handle}, {CLASS_LABEL[need.cls]}.</div>}</section>
            </>}
            <section className="row wrap" style={{ gap: 18 }}>
              <Seg label="Kedalaman" value={deep} onChange={setDeep} options={[["cepat", "Cepat", "Daftar pendek, atribut masih kira-kira"], ["dalam", "Mendalam", "Dua kali biaya dan waktu, nama lebih banyak dan atribut lebih jelas"]]} />
              {free.length > 1 && <Seg label="Scout" value={s!.id} onChange={setWho} options={free.map((x) => [x.id, x.name] as [string, string])} />}
            </section>
            <div className="row wrap between">
              <span className="muted">{s!.name}{s!.role === "gm" ? " (GM, lebih lambat dari scout)" : `, menilai kemampuan ${Math.round(s!.attrs.nilaiKemampuan ?? 8)} dan potensi ${Math.round(s!.attrs.nilaiPotensi ?? 8)} dari 20`}. Sekitar {days} hari.</span>
              <button className="btn primary" onClick={send}>Kirim ({money(cost)})</button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
