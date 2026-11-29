import { useState } from "react";
import { ageOn, fmtDate } from "../game/dates";
import { REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { canHire, fireStaff, hireStaff, staffDemand } from "../game/transfers";
import type { Staff, StaffAttr, StaffRole } from "../game/types";
import { STAFF_ROLE_LABEL } from "../game/world";
import { Attr, Flag, Modal, PageHead, Panel, Tabs } from "../components/ui";

export const STAFF_ATTR_LABEL: Record<StaffAttr, string> = {
  taktik: "Taktik", manManagement: "Man-management", motivasi: "Motivasi", bacaLawan: "Membaca lawan", latihMekanik: "Melatih mekanik",
  latihTaktik: "Melatih taktik", latihMuda: "Melatih pemain muda", analisis: "Analisis", ketelitian: "Ketelitian", meta: "Pengetahuan meta",
  kebugaran: "Kebugaran", cegahCedera: "Pencegahan cedera", psikologi: "Psikologi", empati: "Empati", nilaiKemampuan: "Menilai kemampuan",
  nilaiPotensi: "Menilai potensi", negosiasi: "Negosiasi", jaringan: "Jaringan",
};

const ROLE_HELP: Record<StaffRole, string> = {
  headCoach: "Kualitas rencana, morale, adaptasi antar-map", aimCoach: "Perkembangan atribut mekanik (5 unit perhatian)",
  tacticalCoach: "Perkembangan atribut taktik, lineup baru (5 unit)", analyst: "Laporan lawan, pengetahuan pemain lawan",
  performanceCoach: "Fatigue, risiko cedera RSI", psychologist: "Tilt, burnout, konflik", scout: "Laporan pemain di satu region",
  gm: "Biaya transfer, membaca permintaan gaji",
};

function StaffRow({ s, own, onHire }: { s: Staff; own: boolean; onHire?: () => void }) {
  const g = useG();
  const act = useGame((st) => st.act);
  return (
    <tr>
      <td><b>{s.name}</b><div className="faint" style={{ fontSize: 12 }}>{STAFF_ROLE_LABEL[s.role]} · {ageOn(s.birth, g.date)} th · <Flag code={s.nationality} /></div></td>
      <td>{Object.entries(s.attrs).map(([k, v]) => <span key={k} className="row" style={{ display: "inline-flex", marginRight: 10, gap: 4 }}><span className="muted" style={{ fontSize: 12 }}>{STAFF_ATTR_LABEL[k as StaffAttr]}</span><Attr v={v ?? 0} /></span>)}</td>
      <td className="num mono">{money(s.wage)}</td>
      <td>{own ? fmtDate(s.contractEnd) : `Rep ${s.reputation}`}</td>
      <td className="right">
        {own && s.role === "scout" && (
          <select value={s.scoutFocus} onChange={(e) => act((d) => { d.staff[s.id].scoutFocus = e.target.value; }, { save: true })} style={{ marginRight: 6 }}>
            {(["pacific", "emea", "americas", "china"] as const).map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}
            <option value="challengers">Challengers (liga sendiri)</option>
          </select>
        )}
        {own ? <button className="btn sm danger" onClick={() => { if (window.confirm(`Pecat ${s.name}? Pesangon 3 bulan gaji.`)) act((d) => fireStaff(d, d.staff[s.id]), { save: true }); }}>Pecat</button>
          : <button className="btn sm primary" onClick={onHire}>Rekrut</button>}
      </td>
    </tr>
  );
}

export function StaffScreen() {
  const g = useG();
  const act = useGame((s) => s.act);
  const [tab, setTab] = useState<"own" | "market">("own");
  const [hire, setHire] = useState<Staff | null>(null);
  const [wage, setWage] = useState(0);
  const [roleF, setRoleF] = useState<StaffRole | "all">("all");
  const team = g.teams[g.userTeamId];
  const mine = team.staffIds.map((id) => g.staff[id]);
  const market = Object.values(g.staff).filter((s) => !s.teamId && (roleF === "all" || s.role === roleF));
  const roles = Object.keys(STAFF_ROLE_LABEL) as StaffRole[];
  const err = hire ? canHire(g, hire) : null;
  return (
    <>
      <PageHead title="Staf" sub={`${mine.length} staf · gaji total ${money(mine.reduce((s, x) => s + x.wage, 0))}/tahun · aturan liga: 1 GM, 1–3 coach resmi`} />
      <Tabs tabs={[["own", "Staf kita"], ["market", "Pasar staf"]]} value={tab} onChange={setTab} />
      {tab === "own" && (
        <div className="col" style={{ gap: 14 }}>
          {roles.map((r) => {
            const list = mine.filter((s) => s.role === r);
            return (
              <Panel key={r} title={STAFF_ROLE_LABEL[r]} right={<span className="muted" style={{ fontSize: 12 }}>{ROLE_HELP[r]}</span>} tight>
                {list.length === 0 ? <div className="empty" style={{ padding: 14 }}>Belum ada. <button className="btn sm" onClick={() => { setRoleF(r); setTab("market"); }}>Cari di pasar</button></div> : (
                  <table className="t"><tbody>{list.map((s) => <StaffRow key={s.id} s={s} own />)}</tbody></table>
                )}
              </Panel>
            );
          })}
        </div>
      )}
      {tab === "market" && (
        <Panel title="Pasar staf" right={<select value={roleF} onChange={(e) => setRoleF(e.target.value as StaffRole | "all")}><option value="all">Semua peran</option>{roles.map((r) => <option key={r} value={r}>{STAFF_ROLE_LABEL[r]}</option>)}</select>} tight>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Nama</th><th>Atribut</th><th className="num">Gaji</th><th>Reputasi</th><th></th></tr></thead>
            <tbody>{market.map((s) => <StaffRow key={s.id} s={s} own={false} onHire={() => { setHire(s); setWage(staffDemand(s)); }} />)}</tbody>
          </table></div>
        </Panel>
      )}
      {hire && (
        <Modal title={`Rekrut ${hire.name}`} onClose={() => setHire(null)}>
          <div className="col" style={{ gap: 10 }}>
            <div className="muted">{STAFF_ROLE_LABEL[hire.role]} · minta sekitar {money(staffDemand(hire))}/tahun</div>
            {err && <div className="note bad">{err}</div>}
            <label className="f">Gaji per tahun<input type="number" step={1000} value={wage} onChange={(e) => setWage(Number(e.target.value))} /></label>
            <button className="btn primary" disabled={!!err} onClick={() => {
              if (wage < staffDemand(hire) * 0.95) { alertNote(`${hire.name} menolak: gaji terlalu rendah.`); return; }
              act((d) => hireStaff(d, d.staff[hire.id], wage), { save: true });
              setHire(null);
            }}>Tawarkan kontrak 2 musim</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function alertNote(t: string) { useGame.getState().setToast(t); }
