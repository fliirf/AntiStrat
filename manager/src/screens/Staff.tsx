import { useMemo, useState } from "react";
import { addDays, ageOn, fmtDate } from "../game/dates";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { canHire, fireStaff } from "../game/transfers";
import { hireStaffFor, staffRespond } from "../game/loans";
import { staffRegion } from "../game/staffmarket";
import { isRealStaff, STAFF_MOOD_LABEL, STAFF_TIER_LABEL, staffAsk, staffCompensation, staffInterest, staffLevel, staffTier, type StaffMood, type StaffTier } from "../game/staffing";
import type { RegionId, Staff, StaffAttr, StaffRole } from "../game/types";
import { STAFF_ROLE_LABEL } from "../game/world";
import { Attr, Flag, Modal, PageHead, Panel, Tabs, useSort } from "../components/ui";

const ROLES = Object.keys(STAFF_ROLE_LABEL) as StaffRole[];

export const STAFF_ATTR_LABEL: Record<StaffAttr, string> = {
  taktik: "Taktik", manManagement: "Man-management", motivasi: "Motivasi", bacaLawan: "Membaca lawan", latihMekanik: "Melatih mekanik",
  latihTaktik: "Melatih taktik", latihMuda: "Melatih pemain muda", analisis: "Analisis", ketelitian: "Ketelitian", meta: "Pengetahuan meta",
  kebugaran: "Kebugaran", cegahCedera: "Pencegahan cedera", psikologi: "Psikologi", empati: "Empati", nilaiKemampuan: "Menilai kemampuan",
  nilaiPotensi: "Menilai potensi", negosiasi: "Negosiasi", jaringan: "Jaringan",
};

const ROLE_HELP: Record<StaffRole, string> = {
  headCoach: "Kualitas rencana, morale skuad, adaptasi antar-map", aimCoach: "Perkembangan atribut mekanik (5 unit perhatian)",
  tacticalCoach: "Perkembangan atribut taktik, lineup baru (5 unit)", analyst: "Laporan lawan, pengetahuan pemain lawan",
  performanceCoach: "Fatigue, risiko cedera RSI", psychologist: "Tilt, burnout, konflik", scout: "Laporan pemain di satu region; jaringan luas menemukan lebih banyak",
  gm: "Biaya transfer, membaca permintaan gaji",
};

/** Staff wages run from a few thousand dollars, so small amounts keep one decimal. */
const pay = (n: number) => (n < 100000 ? `$${(n / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb` : money(n));
const TIER_TONE: Record<StaffTier, string> = { 1: "accent", 2: "info", 3: "" };
const MOOD_TONE: Record<StaffMood, string> = { antusias: "good", tertarik: "good", ragu: "warn", berat: "warn", tolak: "bad" };
const PAGE = 60;

const TierBadge = ({ s }: { s: Staff }) => { const t = staffTier(s); return <span className={`badge ${TIER_TONE[t]}`} title={STAFF_TIER_LABEL[t]}>Tier {t}</span>; };

function Attrs({ s }: { s: Staff }) {
  return <>{Object.entries(s.attrs).map(([k, v]) => (
    <span key={k} className="row" style={{ display: "inline-flex", marginRight: 12, gap: 4 }}><span className="muted" style={{ fontSize: 13 }}>{STAFF_ATTR_LABEL[k as StaffAttr]}</span><Attr v={v ?? 0} /></span>
  ))}</>;
}

function Who({ s, date }: { s: Staff; date: string }) {
  return <><b>{s.name}</b>{isRealStaff(s) && <span className="badge" style={{ marginLeft: 6 }} title="Staf dari dunia nyata">Asli</span>}
    <div className="faint" style={{ fontSize: 13 }}>{STAFF_ROLE_LABEL[s.role]} · {ageOn(s.birth, date)} th · <Flag code={s.nationality} /></div></>;
}

function OwnRow({ s, onTalk }: { s: Staff; onTalk: () => void }) {
  const g = useG();
  const act = useGame((st) => st.act);
  return (
    <tr>
      <td><Who s={s} date={g.date} /></td>
      <td className="attrs"><TierBadge s={s} /> <Attrs s={s} /></td>
      <td className="num mono">{pay(s.wage)}</td>
      <td>{fmtDate(s.contractEnd)}</td>
      <td className="right">
        {s.role === "scout" && (
          <select value={s.scoutFocus} onChange={(e) => act((d) => { d.staff[s.id].scoutFocus = e.target.value; }, { save: true })} style={{ marginRight: 6 }}>
            {(["pacific", "emea", "americas", "china"] as const).map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}
            <option value="challengers">Challengers (liga sendiri)</option>
          </select>
        )}
        {s.contractEnd <= addDays(g.date, 180) && <button className="btn sm" style={{ marginRight: 6 }} onClick={onTalk}>Perpanjang</button>}
        <button className="btn sm danger" onClick={() => { if (window.confirm(`Pecat ${s.name}? Pesangon 3 bulan gaji.`)) act((d) => fireStaff(d, d.staff[s.id]), { save: true }); }}>Pecat</button>
      </td>
    </tr>
  );
}

function Market({ role, setRole, onTalk }: { role: StaffRole | "all"; setRole: (r: StaffRole | "all") => void; onTalk: (s: Staff) => void }) {
  const g = useG();
  const [src, setSrc] = useState<"free" | "club" | "all">("free");
  const [tier, setTier] = useState<"all" | "1" | "2" | "3">("all");
  const [region, setRegion] = useState<RegionId | "all">("all");
  const [nat, setNat] = useState("all");
  const [q, setQ] = useState("");
  const [maxPay, setMaxPay] = useState(0);
  const [willing, setWilling] = useState(true);
  const [realOnly, setRealOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  // asking wage, interest and compensation for everyone on the market
  const all = useMemo(() => Object.values(g.staff).filter((s) => s.teamId !== g.userTeamId && (!s.teamId || (g.teams[s.teamId] && !g.teams[s.teamId].defunct)))
    .map((s) => ({ s, tier: staffTier(s), lvl: staffLevel(s), it: staffInterest(g, s), ask: staffAsk(g, s), fee: staffCompensation(g, s) })), [g]);
  type Row = (typeof all)[number];
  const rows = all.filter(({ s, tier: t, it, ask }) =>
    (src === "all" || (src === "free") === !s.teamId) && (role === "all" || s.role === role) && (tier === "all" || String(t) === tier) &&
    (region === "all" || staffRegion(s) === region) && (nat === "all" || s.nationality === nat) && (!q || s.name.toLowerCase().includes(q.toLowerCase())) &&
    (!maxPay || ask <= maxPay) && (!willing || it.mood !== "tolak") && (!realOnly || isRealStaff(s)));
  const { sorted, th } = useSort<Row>(rows, "lvl", {
    name: (r) => r.s.name.toLowerCase(), lvl: (r) => r.lvl, rep: (r) => r.s.reputation, mood: (r) => -r.it.gap, ask: (r) => r.ask, fee: (r) => r.fee, age: (r) => ageOn(r.s.birth, g.date),
  });
  const nats = [...new Set(all.map((r) => r.s.nationality))].filter((c) => COUNTRIES[c] && (region === "all" || COUNTRIES[c].region === region)).sort((a, b) => COUNTRIES[a].name.localeCompare(COUNTRIES[b].name));
  const more = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShown(PAGE); };
  return (
    <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <input placeholder="Cari nama…" value={q} onChange={(e) => more(setQ)(e.target.value)} />
        <select value={role} onChange={(e) => more(setRole)(e.target.value as StaffRole | "all")}><option value="all">Semua peran</option>{ROLES.map((r) => <option key={r} value={r}>{STAFF_ROLE_LABEL[r]}</option>)}</select>
        <select value={src} onChange={(e) => more(setSrc)(e.target.value as typeof src)}><option value="free">Tanpa klub</option><option value="club">Dikontrak klub lain</option><option value="all">Semua status</option></select>
        <select value={tier} onChange={(e) => more(setTier)(e.target.value as typeof tier)}><option value="all">Semua tier</option>{([1, 2, 3] as const).map((t) => <option key={t} value={t}>{STAFF_TIER_LABEL[t]}</option>)}</select>
        <select value={region} onChange={(e) => { more(setRegion)(e.target.value as typeof region); setNat("all"); }}><option value="all">Semua region</option>{Object.entries(REGION_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={nat} onChange={(e) => more(setNat)(e.target.value)}><option value="all">Semua negara</option>{nats.map((c) => <option key={c} value={c}>{COUNTRIES[c].name}</option>)}</select>
        <select value={maxPay} onChange={(e) => more(setMaxPay)(Number(e.target.value))}><option value={0}>Gaji berapa pun</option>{[5000, 10000, 20000, 40000, 80000].map((v) => <option key={v} value={v}>≤ {pay(v)}/tahun</option>)}</select>
        <label className="row muted"><input type="checkbox" checked={willing} onChange={(e) => more(setWilling)(e.target.checked)} /> Mau bergabung</label>
        <label className="row muted"><input type="checkbox" checked={realOnly} onChange={(e) => more(setRealOnly)(e.target.checked)} /> Staf asli saja</label>
        <span className="faint" style={{ marginLeft: "auto" }}>{rows.length} staf</span>
      </div>
      <Panel tight>
        {rows.length === 0 ? <div className="empty" style={{ padding: 18 }}>Tidak ada staf yang cocok. Longgarkan filternya{willing ? ", misalnya matikan \"Mau bergabung\"" : ""}.</div> : (
          <div className="table-wrap"><table className="t staff-market">
            <thead><tr>{th("name", "Nama")}{th("lvl", "Kemampuan")}<th>Atribut</th>{th("rep", "Reputasi", "num")}<th>Status</th>{th("mood", "Minat")}{th("ask", "Minta gaji", "num")}{src !== "free" && th("fee", "Kompensasi", "num")}</tr></thead>
            <tbody>{sorted.slice(0, shown).map(({ s, lvl, it, ask, fee }) => (
              <tr key={s.id} className="click" onClick={() => onTalk(s)}>
                <td><button className="link-plain" onClick={(e) => { e.stopPropagation(); onTalk(s); }}><Who s={s} date={g.date} /></button></td>
                <td><Attr v={Math.round(lvl)} /> <TierBadge s={s} /></td>
                <td className="attrs"><Attrs s={s} /></td>
                <td className="num mono">{s.reputation}</td>
                <td className="ellipsis" style={{ maxWidth: 170 }}>{s.teamId ? g.teams[s.teamId].name : <span className="muted">Tanpa klub</span>}</td>
                <td><span className={`badge ${MOOD_TONE[it.mood]}`} title={it.reasons.join(" · ")}>{STAFF_MOOD_LABEL[it.mood]}</span></td>
                <td className="num mono">{pay(ask)}</td>
                {src !== "free" && <td className="num mono">{fee ? pay(fee) : "–"}</td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {shown < rows.length && <div style={{ padding: 12, textAlign: "center" }}><button className="btn sm" onClick={() => setShown((n) => n + PAGE)}>Tampilkan {Math.min(PAGE, rows.length - shown)} lagi</button></div>}
      </Panel>
    </>
  );
}

/** Profile and contract talks in one place. */
function TalkModal({ s, onClose }: { s: Staff; onClose: () => void }) {
  const g = useG();
  const act = useGame((st) => st.act);
  const ask = staffAsk(g, s);
  const [wage, setWage] = useState(ask);
  const [years, setYears] = useState(2);
  const [patience, setPatience] = useState(3);
  const [log, setLog] = useState<string[]>([]);
  const team = g.teams[g.userTeamId];
  const renewing = s.teamId === team.id;
  const it = staffInterest(g, s);
  const fee = staffCompensation(g, s);
  const from = !renewing && s.teamId ? g.teams[s.teamId] : null;
  const cur = renewing ? undefined : team.staffIds.map((id) => g.staff[id]).filter((x) => x?.role === s.role).sort((a, b) => staffLevel(b) - staffLevel(a))[0];
  const err = s.negoBlockUntil && s.negoBlockUntil > g.date ? `${s.name} tidak mau bicara sampai ${fmtDate(s.negoBlockUntil)}.` : patience <= 0 ? "Negosiasi sudah putus." : renewing ? null : canHire(g, s);
  const room = (s.pot ?? 0) - staffLevel(s);
  const offer = () => {
    const r = staffRespond(g, s, wage, years, patience);
    setLog((l) => [...l, r.text]);
    if (r.accept) { act((d, rng) => hireStaffFor(d, rng, d.staff[s.id], wage, years), { save: true }); useGame.getState().setToast(r.text); onClose(); return; }
    setPatience((x) => x - 1);
    if (r.counter) setWage(r.counter);
    if (r.walked) { setPatience(0); act((d) => { d.staff[s.id].negoBlockUntil = addDays(d.date, 30); }, { save: true }); }
  };
  return (
    <Modal title={renewing ? `Perpanjang ${s.name}` : s.name} onClose={onClose} width={640}>
      <div className="col" style={{ gap: 12 }}>
        <div className="row wrap muted">
          <TierBadge s={s} />{isRealStaff(s) && <span className="badge">Asli</span>}
          <span>{STAFF_ROLE_LABEL[s.role]} · {ageOn(s.birth, g.date)} th · <Flag code={s.nationality} name /> · reputasi {s.reputation}</span>
        </div>
        <div className="faint" style={{ fontSize: 13.5 }}>{ROLE_HELP[s.role]}</div>
        <table className="t"><thead><tr><th>Atribut</th><th className="num">{s.name.split(" ")[0]}</th>{cur && <th className="num">{cur.name.split(" ")[0]} (sekarang)</th>}</tr></thead>
          <tbody>{(Object.keys(s.attrs) as StaffAttr[]).map((k) => (
            <tr key={k}><td>{STAFF_ATTR_LABEL[k]}</td><td className="num"><Attr v={s.attrs[k] ?? 0} /></td>{cur && <td className="num">{cur.attrs[k] ? <Attr v={cur.attrs[k]!} /> : "–"}</td>}</tr>
          ))}</tbody></table>
        <div style={{ fontSize: 14 }}>
          {s.bio && <div>{s.bio}.</div>}
          {!!s.past?.length && <div>Klub sebelumnya: {s.past.join(", ")}.</div>}
          {from && <div>Kontrak di {from.name} sampai {fmtDate(s.contractEnd)}. Kompensasi {pay(fee)} dibayar saat ia bergabung.</div>}
          <div className="muted">{room >= 2 ? "Masih bisa berkembang banyak." : room >= 0.8 ? "Masih bisa berkembang sedikit." : "Sudah di puncak kemampuannya."}</div>
        </div>
        {!renewing && <div className="row wrap"><span className={`badge ${MOOD_TONE[it.mood]}`}>{STAFF_MOOD_LABEL[it.mood]}</span><span className="muted" style={{ fontSize: 13.5 }}>{it.reasons.join(" · ")}</span></div>}
        {err ? <div className="note bad">{err}</div> : (
          <>
            <div className="muted">Minta sekitar {pay(ask)}/tahun · kesabaran {"●".repeat(Math.max(0, patience))}{"○".repeat(Math.max(0, 3 - patience))}</div>
            <div className="grid g2">
              <label className="f">Gaji per tahun<input type="number" min={0} step={500} value={wage} onChange={(e) => setWage(Number(e.target.value))} /></label>
              <label className="f">Durasi<select value={years} onChange={(e) => setYears(Number(e.target.value))} title="Staf senior menghargai kontrak panjang; kontrak 1 musim kurang menarik">{[1, 2, 3].map((y) => <option key={y} value={y}>{y} musim</option>)}</select></label>
            </div>
            <button className="btn primary" onClick={offer}>{fee ? `Ajukan tawaran (+ kompensasi ${pay(fee)})` : "Ajukan tawaran"}</button>
          </>
        )}
        {log.map((l, i) => <div key={i} className="note">{l}</div>)}
      </div>
    </Modal>
  );
}

export function StaffScreen() {
  const g = useG();
  const [tab, setTab] = useState<"own" | "market">("own");
  const [talk, setTalk] = useState<string | null>(null);
  const [role, setRole] = useState<StaffRole | "all">("all");
  const mine = g.teams[g.userTeamId].staffIds.map((id) => g.staff[id]).filter(Boolean);
  const free = Object.values(g.staff).filter((s) => !s.teamId).length;
  return (
    <>
      <PageHead title="Staf" sub={`${mine.length} staf · gaji total ${pay(mine.reduce((s, x) => s + x.wage, 0))}/tahun · aturan liga: 1 GM, 1–3 coach resmi`} />
      <Tabs tabs={[["own", "Staf kita"], ["market", `Bursa staf (${free} tanpa klub)`]]} value={tab} onChange={setTab} />
      {tab === "own" && (
        <div className="col" style={{ gap: 14 }}>
          {ROLES.map((r) => {
            const list = mine.filter((s) => s.role === r);
            return (
              <Panel key={r} title={STAFF_ROLE_LABEL[r]} right={<span className="muted" style={{ fontSize: 13 }}>{ROLE_HELP[r]}</span>} tight>
                {list.length === 0 ? <div className="empty" style={{ padding: 14 }}>Belum ada. <button className="btn sm" onClick={() => { setRole(r); setTab("market"); }}>Cari di bursa</button></div> : (
                  <table className="t staff"><tbody>{list.map((s) => <OwnRow key={s.id} s={s} onTalk={() => setTalk(s.id)} />)}</tbody></table>
                )}
              </Panel>
            );
          })}
        </div>
      )}
      {tab === "market" && <Market role={role} setRole={setRole} onTalk={(s) => setTalk(s.id)} />}
      {talk && g.staff[talk] && <TalkModal key={talk} s={g.staff[talk]} onClose={() => setTalk(null)} />}
    </>
  );
}
