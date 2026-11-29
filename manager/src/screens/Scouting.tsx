import { useState } from "react";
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
  const [tab, setTab] = useState<"search" | "shortlist">("search");
  const [tier, setTier] = useState<"all" | "tier1" | "challengers" | "free">("all");
  const [cls, setCls] = useState<AgentClass | "all">("all");
  const [maxAge, setMaxAge] = useState(30);
  const [q, setQ] = useState("");
  const [localOnly, setLocalOnly] = useState(false);
  const user = g.teams[g.userTeamId];
  const scouts = user.staffIds.map((id) => g.staff[id]).filter((s) => s.role === "scout");
  const base = Object.values(g.players).filter((p) => p.teamId !== user.id);
  const rows = (tab === "shortlist" ? base.filter((p) => g.shortlist.includes(p.id)) : base).filter((p) =>
    (tier === "all" || p.tier === tier) && (cls === "all" || p.cls === cls) && ageOn(p.birth, g.date) <= maxAge &&
    (!localOnly || p.residency === g.region) && (!q || p.handle.toLowerCase().includes(q.toLowerCase())),
  );
  const est = (p: Player) => { const k = knowledgeOf(g, p); return k >= 60 ? stars(computeCA(p)) : Math.round(stars(computeCA(p)) * 2 * (0.6 + k / 150)) / 2; };
  const { sorted, th } = useSort<Player>(rows, "know", {
    name: (p) => p.handle.toLowerCase(), age: (p) => ageOn(p.birth, g.date), know: (p) => knowledgeOf(g, p), ca: est,
    pa: (p) => paEstimate(p, knowledgeOf(g, p) * 0.8)[1], value: (p) => marketValue(p, g.date),
  });
  return (
    <>
      <PageHead title="Scouting" sub={scouts.length ? `${scouts.length} scout aktif: ${scouts.map((s) => `${s.name} (${s.scoutFocus === "challengers" ? "Challengers" : REGION_NAMES[s.scoutFocus as keyof typeof REGION_NAMES] ?? s.scoutFocus})`).join(", ")}` : "Belum ada scout. Rekrut di layar Staf."} />
      <Tabs tabs={[["search", "Cari pemain"], ["shortlist", `Shortlist (${g.shortlist.length})`]]} value={tab} onChange={setTab} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <input placeholder="Cari handle…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={tier} onChange={(e) => setTier(e.target.value as typeof tier)}><option value="all">Semua status</option><option value="tier1">Tim partner</option><option value="challengers">Challengers / Premier</option><option value="free">Agen bebas</option></select>
        <select value={cls} onChange={(e) => setCls(e.target.value as typeof cls)}><option value="all">Semua kelas</option>{Object.entries(CLASS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="row muted">Umur ≤ <input type="number" min={16} max={35} value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value))} style={{ width: 64 }} /></label>
        <label className="row muted"><input type="checkbox" checked={localOnly} onChange={(e) => setLocalOnly(e.target.checked)} /> Hanya lokal</label>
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
                  <td><Flag code={p.nationality} /> <span className="faint" style={{ fontSize: 12 }}>{COUNTRIES[p.nationality]?.code}</span></td>
                  <td className="num">{ageOn(p.birth, g.date)}</td>
                  <td className="muted">{CLASS_LABEL[p.cls]} · {ROLE_LABEL[p.primaryRole]}</td>
                  <td className="ellipsis" style={{ maxWidth: 200 }}>{p.teamId ? g.teams[p.teamId].name : p.club}</td>
                  <td style={{ width: 110 }}><div className="row"><div className="grow"><Bar v={k} /></div><span className="mono faint" style={{ fontSize: 11 }}>{Math.round(k)}</span></div></td>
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
      <div className="faint" style={{ fontSize: 12, marginTop: 10 }}>Pengetahuan naik tiap minggu dari scout (sesuai region tugasnya), shortlist, dan analyst (lawan berikutnya). Atribut tampil sebagai rentang sampai pengetahuan tinggi.</div>
    </>
  );
}
