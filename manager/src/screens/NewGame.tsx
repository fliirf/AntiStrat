import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { useGame } from "../game/store";
import type { RegionId } from "../game/types";
import { listTeams } from "../game/world";
import { CrestMark } from "../components/ui";
import { clubVars } from "../components/clubColor";
import { REAL_META, realLeagueTeams, realTier2Teams } from "../game/realworld";
import { countryHome, HOME_POOLS } from "../game/subregions";

const REGIONS: RegionId[] = ["pacific", "emea", "americas", "china"];

export function NewGame() {
  const nav = useNavigate();
  const start = useGame((s) => s.start);
  const [name, setName] = useState("");
  const [nat, setNat] = useState("ID");
  const [region, setRegion] = useState<RegionId>("pacific");
  const [team, setTeam] = useState(0);
  const [world, setWorld] = useState<"asli" | "fiksi">("asli");
  const [path, setPath] = useState<"vct" | "t2" | "baru">("vct");
  const [t2, setT2] = useState<string | null>(null);
  const [org, setOrg] = useState({ name: "", short: "", c1: "#e63946", c2: "#f1faee" });
  const [home, setHome] = useState<string | null>(null);
  const homePool = home && HOME_POOLS[region].includes(home) ? home : (HOME_POOLS[region].includes(countryHome(nat, region)) ? countryHome(nat, region) : HOME_POOLS[region][0]);
  const teams = world === "asli" ? realLeagueTeams(region) : listTeams(region).map((t) => ({ ...t, partner: true, players: 6 }));
  const t2teams = world === "asli" ? realTier2Teams(region) : [];
  const mode = world === "asli" ? path : "vct";
  const t2Pick = t2 && t2teams.some((t) => t.id === t2) ? t2 : t2teams[0]?.id ?? null;
  const ready = !!name.trim() && (mode !== "baru" || (org.name.trim().length >= 3 && org.short.trim().length >= 2));
  const go = () => {
    start({ managerName: name.trim(), nationality: nat, region, teamIndex: team, world,
      ...(mode === "t2" && t2Pick ? { tier2Team: t2Pick } : {}),
      ...(mode === "baru" ? { newOrg: { name: org.name.trim(), short: org.short.trim(), colors: [org.c1, org.c2] as [string, string], homePool } } : {}) });
    nav("/home");
  };
  const picked = teams.find((t) => t.index === team) ?? teams[0];
  const sel = mode === "baru" ? { name: org.name.trim() || "Organisasi barumu", short: org.short || "NEW", colors: [org.c1, org.c2] as [string, string] }
    : mode === "t2" ? t2teams.find((t) => t.id === t2Pick) ?? picked : picked;
  const why = !name.trim() ? "Isi nama manajer dulu." : !ready ? "Isi nama dan singkatan organisasi dulu." : null;
  return (
    <div className="start" style={clubVars(sel)}>
      <div className="start-card col" style={{ gap: 16 }}>
        <button className="btn ghost" style={{ alignSelf: "flex-start", marginLeft: -13 }} onClick={() => nav("/")}>← Kembali</button>
        <div className="poster solo">
          <div className="ghost-name" aria-hidden="true">{sel.short}</div>
          <div className="poster-side" style={{ minHeight: 210 }}>
            <h2>{sel.name}</h2>
            <div>Mulai 1 Desember 2026, pramusim musim 2027. {world === "asli" ? "Format VCT 2027." : "Format 2026."}</div>
            <div className="row wrap"><button className="btn primary lg" disabled={!ready} onClick={go}>Mulai karier</button>{why && <span>{why}</span>}</div>
          </div>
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
          <div className="panel-h"><h2>Pilih organisasi</h2>
            <div className="seg" style={{ marginLeft: "auto" }}>
              <button className={`btn sm ${world === "asli" ? "primary" : "ghost"}`} onClick={() => { setWorld("asli"); setTeam(0); }}>Dunia asli 2027</button>
              <button className={`btn sm ${world === "fiksi" ? "primary" : "ghost"}`} onClick={() => { setWorld("fiksi"); setTeam(0); }}>Dunia fiktif</button>
            </div>
          </div>
          <div className="muted" style={{ fontSize: 13, padding: "0 16px" }}>{world === "asli"
            ? `Tim, pemain, staf, kontrak, dan keuangan dari database ${REAL_META.dibuat}. Sumber: ${REAL_META.atribusi.join("; ")}.`
            : "Organisasi fiktif. Kekuatan tim diacak tiap save."}</div>
          {world === "asli" && (
            <div className="seg" style={{ padding: "10px 16px 0" }}>
              <button className={`btn sm ${mode === "vct" ? "primary" : "ghost"}`} onClick={() => setPath("vct")}>Tim VCT</button>
              <button className={`btn sm ${mode === "t2" ? "primary" : "ghost"}`} onClick={() => setPath("t2")}>Tim tier 2</button>
              <button className={`btn sm ${mode === "baru" ? "primary" : "ghost"}`} onClick={() => setPath("baru")}>Organisasi baru</button>
            </div>
          )}
          {mode === "t2" && (
            <>
              <div className="muted" style={{ fontSize: 13, padding: "8px 16px 0" }}>Mulai dari bawah: liga Challengers, cup pihak ketiga, dan Opens untuk merebut tempat di VCT. Uang tipis, backer cuma menutup sekitar separuh gaji. Skuad yang kurang dari enam diisi pemain tier 3.</div>
              <div className="panel-b team-pick">
                {t2teams.map((t) => (
                  <button key={t.id} className={`team-opt ${t.id === t2Pick ? "on" : ""}`} onClick={() => setT2(t.id)}>
                    <CrestMark short={t.short} colors={t.colors} />
                    <span className="col" style={{ gap: 0 }}><b>{t.name}</b><span className="muted" style={{ fontSize: 13 }}>Tier 2{t.sub ? ` · ${t.sub}` : ""} · reputasi {Math.round(t.rep / 100)}</span></span>
                  </button>
                ))}
              </div>
            </>
          )}
          {mode === "baru" && (
            <div className="panel-b col" style={{ gap: 12 }}>
              <div className="muted" style={{ fontSize: 13 }}>Organisasi baru tanpa sejarah: modal $250rb, fasilitas seadanya, enam pemain acak level tier 3 dari subregion kandangmu. Pemain yang lebih bagus bisa kamu rekrut sendiri dari agen bebas dan akademi. Mulai di tier 2.</div>
              <div className="grid g3">
                <label className="f">Nama organisasi<input value={org.name} maxLength={32} onChange={(e) => setOrg({ ...org, name: e.target.value })} placeholder="mis. Garuda Esports" /></label>
                <label className="f">Singkatan (2-4 huruf)<input value={org.short} maxLength={4} onChange={(e) => setOrg({ ...org, short: e.target.value.toUpperCase() })} placeholder="GRD" /></label>
                <label className="f">Warna<span className="row" style={{ gap: 8 }}>
                  <input type="color" value={org.c1} onChange={(e) => setOrg({ ...org, c1: e.target.value })} />
                  <input type="color" value={org.c2} onChange={(e) => setOrg({ ...org, c2: e.target.value })} />
                  <CrestMark short={org.short || "NEW"} colors={[org.c1, org.c2]} size="lg" />
                </span></label>
              </div>
              {region !== "china" && (
                <label className="f">Subregion kandang (Opens)
                  <select value={homePool} onChange={(e) => setHome(e.target.value)}>
                    {HOME_POOLS[region].map((p) => <option key={p} value={p}>{p}{region === "pacific" && (p === "South Asia" || p === "Oceania") ? " (lewat LCQ)" : ""}</option>)}
                  </select>
                  <span className="faint" style={{ fontSize: 13 }}>Kamu main Opens di subregion ini. Minimal 3 dari 5 starter harus residen subregion ini (maksimal 2 import). Hanya bisa diganti di offseason.</span>
                </label>
              )}
            </div>
          )}
          {mode === "vct" && <div className="panel-b team-pick">
            {teams.map((t) => (
              <button key={t.index} className={`team-opt ${t.index === team ? "on" : ""}`} onClick={() => setTeam(t.index)}>
                <CrestMark short={t.short} colors={t.colors} />
                <span className="col" style={{ gap: 0 }}><b>{t.name}</b><span className="muted" style={{ fontSize: 13 }}>{t.partner ? `Tim partner VCT ${REGION_NAMES[region]}` : "Mengisi slot liga 2027"} · reputasi {Math.round(t.rep / 100)}{t.players < 6 ? ` · ${6 - t.players} kursi roster diisi pemain tier 3` : ""}</span></span>
              </button>
            ))}
          </div>}
        </section>
      </div>
    </div>
  );
}
