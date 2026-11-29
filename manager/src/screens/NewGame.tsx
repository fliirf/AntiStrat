import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { useGame } from "../game/store";
import type { RegionId } from "../game/types";
import { listTeams } from "../game/world";

const REGIONS: RegionId[] = ["pacific", "emea", "americas", "china"];

export function NewGame() {
  const nav = useNavigate();
  const start = useGame((s) => s.start);
  const [name, setName] = useState("");
  const [nat, setNat] = useState("ID");
  const [region, setRegion] = useState<RegionId>("pacific");
  const [team, setTeam] = useState(0);
  const teams = listTeams(region);
  return (
    <div className="start">
      <div className="start-card col" style={{ gap: 16 }}>
        <div className="row between">
          <h1>Karier baru</h1>
          <button className="btn ghost" onClick={() => nav("/")}>← Kembali</button>
        </div>
        <section className="panel"><div className="panel-b grid g3">
          <label className="f">Nama manajer<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama kamu" maxLength={40} /></label>
          <label className="f">Kewarganegaraan<select value={nat} onChange={(e) => setNat(e.target.value)}>
            {Object.values(COUNTRIES).map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
          </select></label>
          <label className="f">Liga<select value={region} onChange={(e) => { setRegion(e.target.value as RegionId); setTeam(0); }}>
            {REGIONS.map((r) => <option key={r} value={r}>VCT {REGION_NAMES[r]}</option>)}
          </select></label>
        </div></section>
        <section className="panel">
          <div className="panel-h"><h2>Pilih organisasi</h2><span className="muted" style={{ marginLeft: "auto", fontSize: 12 }}>Organisasi fiktif. Kekuatan tim diacak tiap save.</span></div>
          <div className="panel-b team-pick">
            {teams.map((t) => (
              <button key={t.index} className={`team-opt ${t.index === team ? "on" : ""}`} onClick={() => setTeam(t.index)}>
                <span className="crest" style={{ background: t.colors[0], color: t.colors[1] }}>{t.short}</span>
                <span className="col" style={{ gap: 0 }}><b>{t.name}</b><span className="muted" style={{ fontSize: 12 }}>Tim partner VCT {REGION_NAMES[region]}</span></span>
              </button>
            ))}
          </div>
        </section>
        <div className="row between">
          <span className="muted">Mulai 1 Desember 2026, pramusim musim 2027. Ruleset A (format 2026).</span>
          <button className="btn primary lg" disabled={!name.trim()} onClick={() => { start({ managerName: name.trim(), nationality: nat, region, teamIndex: team }); nav("/home"); }}>
            Mulai karier ▶
          </button>
        </div>
      </div>
    </div>
  );
}
