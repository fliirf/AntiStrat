import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { useG, useGame } from "../game/store";
import { bookTrip, canHomeCamp, HOME_CAMP, jetlagHours, startHomeCamp, TRIPS, upcomingTrips, type TripKind } from "../game/travel";
import { Panel } from "./ui";

const money = (n: number) => `$${(n / 1000).toFixed(0)}k`;

/** Training: trip plans for events abroad, jet lag and the home bootcamp. */
export function TravelPanel() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [err, setErr] = useState<string | null>(null);
  const team = g.teams[g.userTeamId];
  const trips = upcomingTrips(g);
  const lag = jetlagHours(g, team);
  const campBlock = canHomeCamp(g);
  const camp = g.travel?.camp;
  return (
    <Panel title="Perjalanan & bootcamp" right={lag > 0 ? <span className="badge warn">Jet lag ~{Math.round(lag)} jam</span> : undefined}>
      <div className="col" style={{ gap: 10 }}>
        {trips.length === 0 && <div className="faint" style={{ fontSize: 13 }}>Belum ada laga di kota tuan rumah yang jadwalnya sudah keluar.</div>}
        {trips.map((x) => (
          <div key={x.comp.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
            <div className="row between">
              <Link to={`/competitions/${x.comp.id}`}><b>{x.comp.short}</b> · {x.comp.host!.city}</Link>
              <span className="faint" style={{ fontSize: 12 }}>laga pertama {fmtDate(x.first!)} · beda waktu {x.gap} jam</span>
            </div>
            <select style={{ marginTop: 6, width: "100%" }} value={x.plan} disabled={x.locked}
              onChange={(e) => { let msg: string | null = null; act((d) => { msg = bookTrip(d, x.comp.id, e.target.value as TripKind); }, { save: true }); setErr(msg); }}>
              {(Object.keys(TRIPS) as TripKind[]).map((k) => <option key={k} value={k}>{TRIPS[k].label}{TRIPS[k].cost ? ` (${money(TRIPS[k].cost)})` : ""}</option>)}
            </select>
            <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>{x.locked ? "Tim sudah berangkat." : TRIPS[x.plan].help}</div>
          </div>
        ))}
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
          <div className="row between">
            <b>Bootcamp tim di rumah</b>
            <button className="btn sm" disabled={!!campBlock} title={campBlock ?? ""} onClick={() => act((d) => startHomeCamp(d), { save: true })}>Mulai ({money(HOME_CAMP.cost)}, {HOME_CAMP.days} hari)</button>
          </div>
          <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>
            {camp ? `Berjalan sampai ${fmtDate(camp.end)}.` : campBlock ?? "Latihan intensif bersama: chemistry starter dan familiaritas playbook naik, kelelahan sedikit naik. Cocok sebelum stage dimulai."}
          </div>
        </div>
        {err && <div className="note warn">{err}</div>}
      </div>
    </Panel>
  );
}
