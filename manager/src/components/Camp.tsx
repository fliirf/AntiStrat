import { useState } from "react";
import { Link } from "react-router-dom";
import { daysBetween, fmtDate } from "../game/dates";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { bookTrip, CAMP_FOCUS, CAMP_PLACES, campBlock, campCost, campNow, homeTz, jetlagHours, startCamp, TRIPS, upcomingTrips, type CampFocus, type CampPlace, type TripKind } from "../game/travel";
import { ChoiceCard, Seg } from "./Choice";
import { Panel } from "./ui";

const FOCUS = Object.keys(CAMP_FOCUS) as CampFocus[], PLACES = Object.keys(CAMP_PLACES) as CampPlace[];

/** Plan a bootcamp: what it is for, where, and how long. */
export function CampPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [focus, setFocus] = useState<CampFocus>("strategi");
  const [place, setPlace] = useState<CampPlace>("markas");
  const [days, setDays] = useState(7);
  const team = g.teams[g.userTeamId], now = campNow(g);
  if (now) return (
    <Panel title="Bootcamp sedang berjalan">
      <b>{now.place ? CAMP_PLACES[now.place].label : "Bootcamp tim"}, fokus {CAMP_FOCUS[now.focus ?? "kompak"].label.toLowerCase()}</b>
      <div className="muted">Hari ke-{daysBetween(now.start, g.date) + 1} dari {daysBetween(now.start, now.end) + 1}, selesai {fmtDate(now.end)}. Jadwal mingguan diganti program bootcamp sampai selesai.</div>
    </Panel>
  );
  const block = campBlock(g, place, days), cost = campCost(g, place, days);
  const gap = (p: CampPlace) => { const tz = CAMP_PLACES[p].tz; if (tz === undefined) return 0; const d = Math.abs(homeTz(team) - tz); return Math.min(d, 24 - d); };
  return (
    <Panel title="Rencanakan bootcamp">
      <div className="col" style={{ gap: 18 }}>
        <section><h3 className="step">1. Fokus</h3><div className="choices four">
          {FOCUS.map((k) => <ChoiceCard key={k} title={CAMP_FOCUS[k].label} on={focus === k} onClick={() => setFocus(k)}><span className="choice-t">{CAMP_FOCUS[k].help}</span></ChoiceCard>)}
        </div></section>
        <section><h3 className="step">2. Tempat</h3><div className="choices">
          {PLACES.map((k) => <ChoiceCard key={k} title={CAMP_PLACES[k].label} on={place === k} onClick={() => setPlace(k)} tag={CAMP_PLACES[k].good === focus && <span className="badge good">Cocok buat {CAMP_FOCUS[focus].label.toLowerCase()}</span>}>
            <span className="choice-t">{CAMP_PLACES[k].help}</span>
            <span className="choice-fx"><span>{money(campCost(g, k, days))}</span>{gap(k) >= 1 && <span className="warn">Beda waktu {gap(k)} jam, kelelahan +{Math.round(gap(k) * 0.8)}</span>}</span>
          </ChoiceCard>)}
        </div></section>
        <section className="row wrap between">
          <span className="row wrap"><h3>3. Lama</h3><Seg label="Lama bootcamp" value={days} options={[[5, "5 hari"], [7, "7 hari"], [10, "10 hari"], [14, "14 hari"]]} onChange={setDays} /></span>
          <button className="btn primary" disabled={!!block} onClick={() => act((d) => { startCamp(d, place, focus, days); }, { save: true })}>Mulai hari ini ({money(cost)})</button>
        </section>
        {block && <div className="note warn">{block}</div>}
      </div>
    </Panel>
  );
}

/** When to fly out for events in another city. */
export function TripPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [err, setErr] = useState<string | null>(null);
  const trips = upcomingTrips(g), lag = jetlagHours(g, g.teams[g.userTeamId]);
  const book = (id: string, k: TripKind) => { let msg: string | null = null; act((d) => { msg = bookTrip(d, id, k); }, { save: true }); setErr(msg); };
  return (
    <Panel title="Keberangkatan turnamen" right={lag > 0 ? <span className="badge warn">Jet lag sekitar {Math.round(lag)} jam</span> : undefined}>
      {!trips.length && <div className="muted">Belum ada match di kota lain yang jadwalnya sudah keluar.</div>}
      <div className="col" style={{ gap: 18 }}>
        {trips.map((x) => (
          <section key={x.comp.id}>
            <div className="row wrap between" style={{ marginBottom: 8 }}>
              <Link to={`/competitions/${x.comp.id}`}><b>{x.comp.short}, {x.comp.host!.city}</b></Link>
              <span className="muted">Match pertama {fmtDate(x.first!)}, beda waktu {x.gap} jam</span>
            </div>
            <div className="choices">
              {(Object.keys(TRIPS) as TripKind[]).map((k) => <ChoiceCard key={k} title={TRIPS[k].label} on={x.plan === k} disabled={x.locked} onClick={() => book(x.comp.id, k)} tag={<span className="faint">{TRIPS[k].cost ? money(TRIPS[k].cost) : "Gratis"}</span>}><span className="choice-t">{TRIPS[k].help}</span></ChoiceCard>)}
            </div>
            {x.locked && <div className="faint" style={{ marginTop: 6 }}>Tim sudah berangkat.</div>}
          </section>
        ))}
        {err && <div className="note warn">{err}</div>}
      </div>
    </Panel>
  );
}
