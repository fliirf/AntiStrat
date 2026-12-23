import { useState } from "react";
import { missionStaff } from "../game/scoutmissions";
import { MissionPanel } from "../components/Missions";
import { useNavigate } from "react-router-dom";
import { ageOn } from "../game/dates";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import { CLASS_LABEL, computeCA, knowledgeOf, marketValue, paEstimate, ROLE_LABEL, stars } from "../game/player";
import { useG, useGame } from "../game/store";
import type { AgentClass, Player } from "../game/types";
import { Bar, Flag, PageHead, Panel, Stars, Tabs, useSort } from "../components/ui";

export function Scouting() {
  const g = useG();
  const act = useGame((s) => s.act);
  const nav = useNavigate();
  const [tab, setTab] = useState<"kirim" | "search" | "shortlist">(() => (missionStaff(g).free.length && !g.daily?.missions.length ? "kirim" : "search"));
  const [tier, setTier] = useState<"all" | "tier1" | "challengers" | "free">("all");
  const [cls, setCls] = useState<AgentClass | "all">("all");
  const [maxAge, setMaxAge] = useState(30);
  const [q, setQ] = useState("");
  const [localOnly, setLocalOnly] = useState(false);
  const [region, setRegion] = useState<"all" | keyof typeof REGION_NAMES>("all");
  const [role, setRole] = useState<string>("all");
  const [maxVal, setMaxVal] = useState(0);
  const [minPot, setMinPot] = useState(0);
  const [special, setSpecial] = useState<"none" | "expiring" | "bench" | "listed">("none");
  const user = g.teams[g.userTeamId];
  const scouts = user.staffIds.map((id) => g.staff[id]).filter((s) => s.role === "scout");
  const base = Object.values(g.players).filter((p) => p.teamId !== user.id && p.academyOf !== user.id && !p.inactiveUntil);
  // where a player is now: a VCT league team, a tier-2 club, or no club at all (free agent)
  const status = (p: (typeof base)[number]) => { const t = p.teamId ? g.teams[p.teamId] : null; return !t || t.defunct ? "free" : !t.tier ? "tier1" : "challengers"; };
  const rows = (tab === "shortlist" ? base.filter((p) => g.shortlist.includes(p.id)) : base).filter((p) =>
    (tier === "all" || status(p) === tier) && (cls === "all" || p.cls === cls) && ageOn(p.birth, g.date) <= maxAge &&
    (!localOnly || p.residency === g.region) && (!q || p.handle.toLowerCase().includes(q.toLowerCase())) &&
    (region === "all" || p.residency === region) && (role === "all" || p.primaryRole === role) &&
    (!maxVal || marketValue(p, g.date) <= maxVal) && (!minPot || paEstimate(p, knowledgeOf(g, p) * 0.8)[1] >= minPot) &&
    (special === "none" || (special === "expiring" ? !!p.contract && p.contract.end <= `${g.season}-11-30` && !!p.teamId :
      special === "bench" ? !!p.teamId && !g.teams[p.teamId].starters.includes(p.id) && !p.loan : !!p.transferListed)),
  );
  const est = (p: Player) => { const k = knowledgeOf(g, p); return k >= 60 ? stars(computeCA(p)) : Math.round(stars(computeCA(p)) * 2 * (0.6 + k / 150)) / 2; };
  const { sorted, th } = useSort<Player>(rows, "know", {
    name: (p) => p.handle.toLowerCase(), age: (p) => ageOn(p.birth, g.date), know: (p) => knowledgeOf(g, p), ca: est,
    pa: (p) => paEstimate(p, knowledgeOf(g, p) * 0.8)[1], value: (p) => marketValue(p, g.date),
  });
  return (
    <>
      <PageHead title="Scouting" sub={scouts.length ? `${scouts.length} scout aktif: ${scouts.map((s) => `${s.name} (${s.scoutFocus === "challengers" ? "Challengers" : REGION_NAMES[s.scoutFocus as keyof typeof REGION_NAMES] ?? s.scoutFocus})`).join(", ")}` : "Belum ada scout. Rekrut di layar Staf."} />
      <Tabs tabs={[["kirim", "Kirim scout"], ["search", "Cari pemain"], ["shortlist", `Shortlist (${g.shortlist.length})`]]} value={tab} onChange={setTab} />
      {tab === "kirim" ? <MissionPanel /> : <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <input placeholder="Cari handle…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={tier} onChange={(e) => setTier(e.target.value as typeof tier)}><option value="all">Semua status</option><option value="tier1">Tim VCT</option><option value="challengers">Klub tier 2</option><option value="free">Free agent (tanpa klub)</option></select>
        <select value={cls} onChange={(e) => setCls(e.target.value as typeof cls)}><option value="all">Semua kelas</option>{Object.entries(CLASS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="row muted">Umur ≤ <input type="number" min={16} max={35} value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value))} style={{ width: 64 }} /></label>
        <label className="row muted"><input type="checkbox" checked={localOnly} onChange={(e) => setLocalOnly(e.target.checked)} /> Hanya lokal</label>
        <select value={region} onChange={(e) => setRegion(e.target.value as typeof region)} title="Residensi pemain"><option value="all">Semua region</option>{Object.entries(REGION_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={role} onChange={(e) => setRole(e.target.value)}><option value="all">Semua peran</option>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={maxVal} onChange={(e) => setMaxVal(Number(e.target.value))} title="Batas nilai pasar"><option value={0}>Nilai berapa pun</option>{[50000, 150000, 300000, 600000, 1000000].map((v) => <option key={v} value={v}>≤ {money(v)}</option>)}</select>
        <select value={minPot} onChange={(e) => setMinPot(Number(e.target.value))} title="Perkiraan potensi tertinggi menurut scout"><option value={0}>Potensi berapa pun</option>{[3, 3.5, 4, 4.5].map((v) => <option key={v} value={v}>Potensi ≥ {v}★</option>)}</select>
        <select value={special} onChange={(e) => setSpecial(e.target.value as typeof special)}>
          <option value="none">Semua situasi</option><option value="expiring">Kontrak habis musim ini (pra-kontrak)</option>
          <option value="bench">Cadangan klub lain (bisa dipinjam)</option><option value="listed">Didaftarkan jual</option>
        </select>
        <span className="faint" style={{ marginLeft: "auto" }}>{rows.length} pemain</span>
      </div>
      <Panel tight>
        <div className="table-wrap"><table className="t">
          <thead><tr><th></th>{th("name", "Pemain")}<th>Neg.</th>{th("age", "Umur", "num")}<th>Kelas · peran</th><th>Tim / klub</th>{th("know", "Pengetahuan")}{th("ca", "Kemampuan")}{th("pa", "Potensi")}{th("value", "Nilai", "num")}</tr></thead>
          <tbody>
            {sorted.slice(0, 200).map((p) => {
              const k = knowledgeOf(g, p);
              const sl = g.shortlist.includes(p.id);
              return (
                <tr key={p.id} className="click" onClick={() => nav(`/player/${p.id}`)}>
                  <td onClick={(e) => e.stopPropagation()}><button className="btn sm ghost" title="Shortlist" onClick={() => act((d) => { d.shortlist = sl ? d.shortlist.filter((x) => x !== p.id) : [...d.shortlist, p.id]; }, { save: true })}>{sl ? "★" : "☆"}</button></td>
                  <td><b>{p.handle}</b></td>
                  <td><Flag code={p.nationality} /> <span className="faint" style={{ fontSize: 13 }}>{COUNTRIES[p.nationality]?.code}</span></td>
                  <td className="num">{ageOn(p.birth, g.date)}</td>
                  <td className="muted">{CLASS_LABEL[p.cls]} · {ROLE_LABEL[p.primaryRole]}</td>
                  <td className="ellipsis" style={{ maxWidth: 200 }}>{p.teamId ? g.teams[p.teamId].name : p.club}</td>
                  <td style={{ width: 110 }}><div className="row"><div className="grow"><Bar v={k} /></div><span className="mono faint" style={{ fontSize: 13 }}>{Math.round(k)}</span></div></td>
                  <td>{k < 15 ? <span className="faint">?</span> : <Stars n={est(p)} />}</td>
                  <td>{k < 25 ? <span className="faint">?</span> : <Stars n={0} range={paEstimate(p, k * 0.8)} />}</td>
                  <td className="num mono">{k < 15 ? "?" : money(marketValue(p, g.date))}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {rows.length === 0 && <div className="empty">{tab === "shortlist" ? "Shortlist kosong. Tandai pemain dengan ☆." : "Tidak ada pemain yang cocok."}</div>}
      </Panel>
      <div className="faint" style={{ fontSize: 13, marginTop: 10 }}>Pengetahuan naik tiap minggu dari scout (sesuai region tugasnya), shortlist, dan analyst (lawan berikutnya). Atribut tampil sebagai rentang sampai pengetahuan tinggi.</div>
      </>}
    </>
  );
}
