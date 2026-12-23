import { useState } from "react";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { chooseScrim, openItems } from "../game/agenda";
import { delegated } from "../game/delegate";
import { booking, bookingView, partners, SCRIM_GOALS, scrimSessions } from "../game/scrims";
import { useG, useGame } from "../game/store";
import { ChoiceCard } from "./Choice";
import { Crest } from "./ui";

const chanceTone = (c: number) => (c >= 0.7 ? "good" : c >= 0.4 ? "warn" : "bad");

/** Maps as chips with how well the team knows each one. */
export function MapChips({ value, onChange, auto }: { value: string; onChange: (m: string) => void; auto: string }) {
  const g = useG();
  const fam = g.teams[g.userTeamId].tactics.familiarity;
  return (
    <div className="chips" role="group" aria-label="Map">
      <button type="button" aria-pressed={value === "auto"} className={value === "auto" ? "on" : ""} onClick={() => onChange("auto")}><b>{auto}</b></button>
      {(MAP_POOL as readonly string[]).map((m) => { const f = Math.round(fam[m] ?? 50); return (
        <button key={m} type="button" aria-pressed={value === m} className={value === m ? "on" : ""} title={`Familiaritas ${f} dari 100`} onClick={() => onChange(m)}><b>{MAP_NAMES[m]}</b><span className={`mono ${f >= 70 ? "good" : f < 50 ? "bad" : "warn"}`}>{f}</span></button>); })}
    </div>
  );
}

/** Book this week's scrims: what for, on which map, against whom. */
export function ScrimPicker() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const b = bookingView(g), staff = delegated(g, "scrim");
  const list = partners(g), item = openItems(g).find((x) => x.kind === "scrim");
  const rec = item ? item.d.keys?.[item.rec] : undefined;
  const n = scrimSessions(g, g.date), booked = b.partner ? g.teams[b.partner] : undefined;
  const ask = (key: string) => { let t = "", ok = false; act((d, rng) => { t = chooseScrim(d, rng, key); ok = !!booking(d).partner; }, { save: true }); setMsg({ t, ok }); };
  return (
    <div className="col" style={{ gap: 18 }}>
      <section>
        <h3 className="step">1. Tujuan scrim</h3>
        <div className="choices four">
          {SCRIM_GOALS.map((x) => (
            <ChoiceCard key={x.key} title={x.label} on={b.goal === x.key} disabled={staff} onClick={() => act((d) => { booking(d).goal = x.key; }, { save: true })}>
              <span className="choice-t">{x.help}</span>
              <span className="choice-fx"><span className="good">{x.plus}</span>{x.minus && <span className="warn">{x.minus}</span>}</span>
            </ChoiceCard>
          ))}
        </div>
      </section>
      <section>
        <h3 className="step">2. Map yang dimainkan</h3>
        <MapChips value={b.map} auto="Gilir 3 map andalan" onChange={(m) => act((d) => { booking(d).map = m; }, { save: true })} />
      </section>
      <section>
        <h3 className="step">3. Partner minggu ini</h3>
        {msg && <div className={`note ${msg.ok ? "good" : "warn"}`} role="status" style={{ marginBottom: 10 }}>{msg.t}{msg.ok ? "" : " Coba tim lain."}</div>}
        {booked ? (
          <div className="booked"><Crest team={booked} /><span className="grow"><b>{booked.name}</b><br /><span className="muted">{n ? `Sudah setuju. ${n} map lagi minggu ini.` : "Sudah setuju, tapi tidak ada sesi scrim tersisa di jadwal minggu ini."}</span></span></div>
        ) : (
          <div className="choices four">
            {list.map((p) => { const no = b.refused.includes(p.team.id); return (
              <ChoiceCard key={p.team.id} title={<span className="row"><Crest team={p.team} size="sm" />{p.team.name}</span>} rec={rec === p.team.id && !no} disabled={no || staff} onClick={() => ask(p.team.id)}
                tag={<span className="faint">{p.label}</span>}>
                <span className="choice-t">{p.help}</span>
                <span className="choice-fx">{no ? <span className="bad">Menolak minggu ini</span> : <span>Peluang mau <span className={`mono ${chanceTone(p.chance)}`}>{Math.round(p.chance * 100)}%</span></span>}</span>
              </ChoiceCard>); })}
            <ChoiceCard title="Biar staf yang cari" disabled={staff} onClick={() => ask("auto")}><span className="choice-t">Staf menghubungi beberapa tim sampai ada yang mau. Biasanya dapat lawan setara.</span></ChoiceCard>
          </div>
        )}
        {!n && !booked && <div className="note warn" style={{ marginTop: 10 }}>Program latihan sekarang tidak punya sesi scrim tersisa minggu ini.</div>}
      </section>
    </div>
  );
}
