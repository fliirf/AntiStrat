import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ContractModal } from "../components/ContractModal";
import { Flag, PageHead, Panel, Stars, Tabs, useSort } from "../components/ui";
import { academyOpen, joinAcademy } from "../game/academy";
import { REGION_NAMES } from "../game/data/countries";
import { ageOn } from "../game/dates";
import { money } from "../game/format";
import { academyMarket, freeAgents, isLocal, LEVEL_LABEL, levelOf, onYouthSide, type Level } from "../game/freeagents";
import { caSeen, CLASS_LABEL, knowledgeOf, marketValue, paEstimate, ROLE_LABEL } from "../game/player";
import { useG, useGame } from "../game/store";
import { teamHome } from "../game/subregions";
import { demandFor, playerDecision } from "../game/transfers";
import type { AgentClass, Player, RegionId } from "../game/types";

const SHOWN = 150;

/** Everyone the club can sign without a transfer war: free agents, and academy, youth and campus players. */
export function FreeAgents() {
  const g = useG();
  const act = useGame((s) => s.act);
  const setToast = useGame((s) => s.setToast);
  const nav = useNavigate();
  const [tab, setTab] = useState<"free" | "youth">("free");
  const [q, setQ] = useState("");
  const [region, setRegion] = useState<RegionId | "all">(g.region);
  const [level, setLevel] = useState<Level | "all">("all");
  const [cls, setCls] = useState<AgentClass | "all">("all");
  const [maxAge, setMaxAge] = useState(35);
  const [local, setLocal] = useState(false);
  const [offer, setOffer] = useState<Player | null>(null);
  const team = g.teams[g.userTeamId];
  const know = (p: Player) => knowledgeOf(g, p);
  const lists = useMemo(() => ({ free: freeAgents(g), youth: academyMarket(g) }), [g]);
  const rows = lists[tab].filter((p) =>
    (region === "all" || p.residency === region) && (cls === "all" || p.cls === cls) && ageOn(p.birth, g.date) <= maxAge &&
    (!local || isLocal(g, p)) && (level === "all" || (know(p) >= 15 && levelOf(p) === level)) &&
    (!q || p.handle.toLowerCase().includes(q.toLowerCase())));
  const ask = (p: Player) => demandFor(g, p, team);
  const seen = (p: Player) => (know(p) < 15 ? 0 : caSeen(p, know(p)));
  const { sorted, th } = useSort<Player>(rows, "ca", {
    name: (p) => p.handle.toLowerCase(), age: (p) => ageOn(p.birth, g.date), ca: seen,
    pa: (p) => (know(p) < 25 ? 0 : paEstimate(p, know(p) * 0.8)[1]), wage: ask,
  });
  const mood = (p: Player) => {
    const d = playerDecision(g, p, team, { wage: ask(p), years: 2, signingBonus: 0, buyout: marketValue(p, g.date) * 2, starter: true, streaming: false });
    return d.ok ? <span className="badge good">Tertarik</span> : <span className="muted" style={{ fontSize: 13, display: "inline-block", maxWidth: 190, whiteSpace: "normal" }}>{d.reasons[0] ?? "Butuh tawaran lebih tinggi"}</span>;
  };
  const toAcademy = (p: Player) => {
    let msg = "";
    act((d) => { msg = joinAcademy(d, d.players[p.id]); }, { save: true });
    setToast(msg);
  };
  return (
    <>
      <PageHead title="Agen bebas" sub={`Pemain tanpa klub dan pemain muda dari akademi, tim youth, dan kampus. Pemain lokal klubmu: ${teamHome(team)}.`} />
      <Tabs tabs={[["free", `Agen bebas (${lists.free.length})`], ["youth", `Akademi, youth & kampus (${lists.youth.length})`]]} value={tab} onChange={setTab} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <input placeholder="Cari handle…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value as typeof region)}><option value="all">Semua region</option>{Object.entries(REGION_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}><option value="all">Semua level</option>{Object.entries(LEVEL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Kelas" value={cls} onChange={(e) => setCls(e.target.value as typeof cls)}><option value="all">Semua kelas</option>{Object.entries(CLASS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="row muted">Umur ≤ <input type="number" min={15} max={40} value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value))} style={{ width: 64 }} /></label>
        <label className="row muted"><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> Hanya lokal (bukan impor)</label>
        <span className="faint" style={{ marginLeft: "auto" }}>{rows.length} pemain{rows.length > SHOWN ? `, ${SHOWN} teratas tampil` : ""}</span>
      </div>
      <Panel tight>
        <div className="table-wrap"><table className="t">
          <thead><tr>{th("name", "Pemain")}<th>Neg.</th>{th("age", "Umur", "num")}<th>Kelas · peran</th><th>{tab === "free" ? "Status" : "Tim"}</th>{th("ca", "Kemampuan")}{th("pa", "Potensi")}{th("wage", "Minta gaji", "num")}<th>Minat</th><th></th></tr></thead>
          <tbody>
            {sorted.slice(0, SHOWN).map((p) => {
              const k = know(p), age = ageOn(p.birth, g.date);
              const free = !p.teamId || onYouthSide(g, p);
              return (
                <tr key={p.id} className="click" onClick={() => nav(`/player/${p.id}`)}>
                  <td><b>{p.handle}</b>{!isLocal(g, p) && <span className="badge warn" style={{ marginLeft: 6 }}>Impor</span>}</td>
                  <td><Flag code={p.nationality} /></td>
                  <td className="num">{age}</td>
                  <td className="muted">{CLASS_LABEL[p.cls]} · {ROLE_LABEL[p.primaryRole]}</td>
                  <td className="ellipsis" style={{ maxWidth: 200 }} title={p.teamId ? undefined : p.club}>{p.teamId ? g.teams[p.teamId].name : p.club}</td>
                  <td>{k < 15 ? <span className="faint">Belum dipantau</span> : <Stars n={seen(p)} />}</td>
                  <td>{k < 25 ? <span className="faint">?</span> : <Stars n={0} range={paEstimate(p, k * 0.8)} />}</td>
                  <td className="num mono">{k < 15 ? "?" : money(ask(p))}</td>
                  <td>{age < 18 ? <span className="muted" style={{ fontSize: 13 }}>Di bawah 18, khusus akademi</span> : mood(p)}</td>
                  <td className="right" onClick={(e) => e.stopPropagation()}><span className="row" style={{ justifyContent: "flex-end" }}>
                    {age >= 18 && <button className="btn sm primary" onClick={() => setOffer(p)}>{free ? "Tawarkan" : "Tawar"}</button>}
                    {free && age <= 20 && academyOpen(g) && <button className="btn sm" onClick={() => toAcademy(p)}>Ke akademi</button>}
                  </span></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {rows.length === 0 && <div className="empty">Tidak ada pemain yang cocok. Longgarkan filternya.</div>}
      </Panel>
      <div className="faint" style={{ fontSize: 13, marginTop: 10 }}>Pemain tim youth dan kampus tidak punya kontrak pro, jadi tanpa biaya transfer. Pemain akademi klub lain dibeli dari klubnya. Kirim scout untuk melihat kemampuan dan potensi lebih tepat.</div>
      {offer && <ContractModal p={g.players[offer.id]} onClose={() => setOffer(null)} />}
    </>
  );
}
