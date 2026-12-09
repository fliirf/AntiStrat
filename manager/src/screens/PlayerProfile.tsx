import { playerWageMarket } from "../game/subregions";
import { isImport, playerHome } from "../game/subregions";
import { PromisePanel } from "../components/Promises";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ageOn, fmtDate } from "../game/dates";
import { AGENTS, MAP_NAMES, MAP_POOL, PATCH } from "../game/data/agents";
import { COUNTRIES, LANG_NAMES, REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import {
  ATTR_HELP, ATTR_LABEL, attrRange, CLASS_LABEL, computeCA, fullName, knowledgeOf, marketValue, paEstimate, personality, potentialKnowledge, ROLE_LABEL, stars, wageDemand,
} from "../game/player";
import { useG, useGame } from "../game/store";
import { releasePlayer } from "../game/transfers";
import { ATTR_GROUPS, type TeamRole, type TrainingFocus } from "../game/types";
import { ContractModal } from "../components/ContractModal";
import { formAvg } from "../game/growth";
import { persuade } from "../game/lifecycle";
import { LoanModal } from "../components/LoanModal";
import { SkillTrainingPanel, TraitPanel } from "../components/SkillTraining";
import { Attr, Bar, Crest, Flag, Meter, PageHead, Panel, Portrait, Radar, Spark, Stars } from "../components/ui";
import type { AttrKey, Player } from "../game/types";

const RADAR: [string, AttrKey[]][] = [
  ["Mekanik", ["aim", "reaksi", "spray", "headshot"]], ["Gerak", ["movement", "positioning"]], ["Utility", ["utility", "gameSense", "mapAwareness"]],
  ["Teamplay", ["trading", "teamwork", "komunikasi"]], ["Mental", ["composure", "clutch", "timing"]], ["Fisik", ["stamina", "pergelangan"]],
];
const radarAxes = (a: Record<AttrKey, number>): [string, number][] => RADAR.map(([l, ks]) => [l, ks.reduce((s, k) => s + a[k], 0) / ks.length]);
/** Attributes as the user sees them: exact for own players, the middle of the scouting range otherwise. */
const seenAttrs = (p: Player, own: boolean, k: number) => Object.fromEntries(Object.entries(p.attrs).map(([key, v]) => {
  if (own) return [key, v];
  const [lo, hi] = attrRange(v, k, p.id + key);
  return [key, (lo + hi) / 2];
})) as Record<AttrKey, number>;
import { Credit, playerKeys } from "../components/media";

const FOCUS: [TrainingFocus, string][] = [["umum", "Umum"], ["aim", "Mekanik / aim"], ["utility", "Utility & taktik"], ["komunikasi", "Komunikasi & mental"], ["peran", "Peran utama"], ["istirahat", "Istirahat"]];

export function PlayerProfile() {
  const { id } = useParams();
  const g = useG();
  const act = useGame((s) => s.act);
  const [modal, setModal] = useState(false);
  const [loan, setLoan] = useState(false);
  const p = g.players[id ?? ""];
  if (!p) return <div className="empty">Pemain tidak ditemukan.</div>;
  const team = p.teamId ? g.teams[p.teamId] : null;
  const own = p.teamId === g.userTeamId;
  const k = knowledgeOf(g, p);
  const ca = computeCA(p);
  const age = ageOn(p.birth, g.date);
  const caStars = k >= 60 ? [stars(ca), stars(ca)] as [number, number] : [Math.max(0.5, stars(ca) - 1), Math.min(5, stars(ca) + 0.5)] as [number, number];
  const pa = paEstimate(p, own ? potentialKnowledge(g) : k * 0.8);
  const s = p.stats;
  const shortlisted = g.shortlist.includes(p.id);
  const kpr = s.rounds ? s.k / s.rounds : 0;
  const shown = seenAttrs(p, own, k);
  const mates = team ? team.starters.filter((x) => x !== p.id).map((x) => g.players[x]).filter(Boolean) : [];
  const teamAvg = mates.length && (own || k >= 60) ? radarAxes(Object.fromEntries((Object.keys(p.attrs) as AttrKey[]).map((key) => [key, mates.reduce((a, m) => a + m.attrs[key], 0) / mates.length])) as Record<AttrKey, number>).map(([, v]) => v) : undefined;
  return (
    <>
      <PageHead
        title={<span className="row" style={{ gap: 12 }}><Portrait p={p} size={56} />{team && <Crest team={team} size="lg" />}<span>{p.handle}</span><span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>{fullName(p)}</span></span>}
        sub={<span className="row wrap" style={{ gap: 10 }}>
          <Flag code={p.nationality} name /> <span>· {age} tahun</span> <span>· {CLASS_LABEL[p.cls]}</span> <span>· {ROLE_LABEL[p.primaryRole]}</span>
          <span>· {team ? <Link to={`/team/${team.id}`}>{team.name}</Link> : p.club}</span>
          {g.teams[g.userTeamId] && isImport(g, p, g.teams[g.userTeamId]) && <span className="badge warn">Impor untuk {g.teams[g.userTeamId].short} ({p.residency === g.teams[g.userTeamId].region ? playerHome(p, p.residency) || REGION_NAMES[p.residency] : REGION_NAMES[p.residency]})</span>}
          {!own && <span className="badge info">Pengetahuan scout {Math.round(k)}%</span>}
          {p.loan && <span className="badge warn" title={`Kontrak tetap di klub induk`}>Pinjaman dari {g.teams[p.loan.from]?.short} sampai {p.loan.until}</span>}
          {p.preContract && <span className="badge accent">Pra-kontrak dengan {g.teams[p.preContract.teamId]?.short}</span>}
          {own && p.retireThinking && <span className="badge bad" title="Ajak bicara atau tawarkan kontrak baru untuk menurunkan peluang ia pensiun">Mempertimbangkan pensiun{p.retireTalk === "bujuk" ? " (sudah dibujuk)" : p.retireTalk === "kontrak" ? " (kontrak baru)" : ""}</span>}
          {p.sellOn && <span className="badge" title="Klub ini dapat persentase dari penjualan berikutnya">Sell-on {p.sellOn.pct}% untuk {g.teams[p.sellOn.teamId]?.short}</span>}
        </span>}
        right={own ? (
          <>
            <Link className="btn" to={`/compare?a=${p.id}`}>Bandingkan</Link>
            {p.retireThinking && !p.retireTalk && <button className="btn" onClick={() => { let msg = ""; act((d, rng) => { msg = persuade(d, rng, d.players[p.id]); }, { save: true }); useGame.getState().setToast(msg); }}>Bujuk tetap main</button>}
            {!p.loan && <button className="btn" onClick={() => setModal(true)}>Perpanjang kontrak</button>}
            {!p.loan && <button className="btn" onClick={() => setLoan(true)} title="Pinjamkan ke klub lain sampai akhir musim supaya dapat menit bermain">Pinjamkan</button>}
            {!p.loan && <button className="btn" onClick={() => act((d) => { d.players[p.id].transferListed = !d.players[p.id].transferListed; }, { save: true })}>{p.transferListed ? "Batal jual" : "Daftar jual"}</button>}
            {!p.loan && <button className="btn danger" onClick={() => { if (window.confirm(`Putus kontrak ${p.handle}? Klub membayar pesangon 50% sisa gaji.`)) act((d) => releasePlayer(d, d.players[p.id], true), { save: true }); }}>Putus kontrak</button>}
          </>
        ) : (
          <>
            <Link className="btn" to={`/compare?a=${p.id}`}>Bandingkan</Link>
            <button className="btn" onClick={() => act((d) => { d.shortlist = shortlisted ? d.shortlist.filter((x) => x !== p.id) : [...d.shortlist, p.id]; }, { save: true })}>{shortlisted ? "★ Di shortlist" : "☆ Shortlist"}</button>
            <button className="btn primary" onClick={() => setModal(true)}>{p.teamId ? "Ajukan tawaran" : "Tawarkan kontrak"}</button>
            {p.teamId && !p.loan && <button className="btn" onClick={() => setLoan(true)} title="Pinjam pemain cadangan klub lain sampai akhir musim">Pinjam</button>}
          </>
        )}
      />
      <div className="grid g-side">
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Atribut" right={!own && k < 95 ? <span className="muted" style={{ fontSize: 12 }}>Rentang menyempit seiring laporan scout</span> : null}>
            <div className="grid g4">
              {Object.entries(ATTR_GROUPS).map(([gname, keys]) => (
                <div key={gname} className="col" style={{ gap: 5 }}>
                  <h3>{gname}</h3>
                  {keys.map((key) => (
                    <div key={key} className="row between">
                      <span className="muted tip" style={{ fontSize: 13 }} title={ATTR_HELP[key]}>{ATTR_LABEL[key]}</span>
                      <Attr v={p.attrs[key]} range={own ? undefined : attrRange(p.attrs[key], k, p.id + key)} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="sp" />
            <h3>Peran</h3>
            <div className="row wrap" style={{ gap: 12, marginTop: 6 }}>
              {(Object.keys(p.roles) as TeamRole[]).map((r) => (
                <span key={r} className="row" style={{ gap: 6 }}><span className="muted">{ROLE_LABEL[r]}</span><Attr v={p.roles[r]} range={own ? undefined : attrRange(p.roles[r], k, p.id + r)} /></span>
              ))}
            </div>
          </Panel>
          <div className="grid g2">
            <Panel title="Agent pool">
              <div className="col" style={{ gap: 6 }}>
                {Object.entries(p.agents).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([ag, v]) => (
                  <div key={ag} className="row">
                    <span style={{ width: 90 }}>{ag}</span>
                    <span className="faint" style={{ width: 70, fontSize: 11 }}>{(AGENTS[p.cls] as string[]).includes(ag) ? CLASS_LABEL[p.cls] : "lintas kelas"}</span>
                    <div className="grow"><Bar v={k >= 40 || own ? v : 10} max={20} color={v < 12 ? "var(--warn)" : undefined} /></div>
                    <span className="mono faint" style={{ width: 34, textAlign: "right", fontSize: 12 }}>{own || k >= 40 ? Math.round(v) : "?"}{(PATCH.strength[ag] ?? 1) >= 1.03 ? "↑" : (PATCH.strength[ag] ?? 1) <= 0.96 ? "↓" : ""}</span>
                  </div>
                ))}
              </div>
              <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Di bawah 12 = penalti kinerja. ↑/↓ = kuat/lemah di {PATCH.name}.</div>
            </Panel>
            <Panel title="Kemahiran map">
              <div className="col" style={{ gap: 6 }}>
                {MAP_POOL.map((m) => (
                  <div key={m} className="row"><span style={{ width: 80 }}>{MAP_NAMES[m]}</span><div className="grow"><Bar v={own || k >= 40 ? p.maps[m] : 10} max={20} /></div><span className="mono faint" style={{ width: 26, textAlign: "right", fontSize: 12 }}>{own || k >= 40 ? Math.round(p.maps[m]) : "?"}</span></div>
                ))}
              </div>
            </Panel>
          </div>
          <TraitPanel p={p} />
          <Panel title={`Statistik musim ${g.season}`}>
            {s.maps === 0 ? <div className="muted">Belum main musim ini.</div> : (
              <div className="grid g4">
                <div><h3>Map</h3><div className="mono" style={{ fontSize: 18 }}>{s.maps} <span className="faint" style={{ fontSize: 13 }}>({s.mapsWon} menang)</span></div></div>
                <div><h3>K / D</h3><div className="mono" style={{ fontSize: 18 }}>{s.k} / {s.d} <span className="faint" style={{ fontSize: 13 }}>{(s.k / Math.max(1, s.d)).toFixed(2)}</span></div></div>
                <div><h3>ACS</h3><div className="mono" style={{ fontSize: 18 }}>{Math.round(s.acs ? s.acs / Math.max(1, s.rounds) : 70 + 175 * kpr)}</div></div>
                <div><h3>ADR</h3><div className="mono" style={{ fontSize: 18 }}>{s.dmg ? Math.round(s.dmg / Math.max(1, s.rounds)) : "-"}</div></div>
                <div><h3>APR</h3><div className="mono" style={{ fontSize: 18 }}>{s.a ? (s.a / Math.max(1, s.rounds)).toFixed(2) : "-"}</div></div>
                <div><h3>KAST</h3><div className="mono" style={{ fontSize: 18 }}>{Math.round((s.kast / Math.max(1, s.rounds)) * 100)}%</div></div>
                <div><h3>FK / FD</h3><div className="mono" style={{ fontSize: 18 }}>{s.fk} / {s.fd}</div></div>
                <div><h3>Clutch menang</h3><div className="mono" style={{ fontSize: 18 }}>{s.clutchWon}</div></div>
                <div><h3>KPR</h3><div className="mono" style={{ fontSize: 18 }}>{kpr.toFixed(2)}</div></div>
                <div><h3>Round</h3><div className="mono" style={{ fontSize: 18 }}>{s.rounds}</div></div>
              </div>
            )}
          </Panel>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Profil" right={teamAvg && <span className="faint" style={{ fontSize: 11 }}>garis putus: rata-rata starter lain di timnya</span>}>
            <div className="row" style={{ justifyContent: "center" }}><Radar axes={radarAxes(shown)} cmp={teamAvg} /></div>
          </Panel>
          <Panel title="Ringkasan">
            <div className="kv">
              <span>Kemampuan</span><span><Stars n={caStars[0]} range={caStars} /></span>
              <span>Potensi</span><span><Stars n={pa[0]} range={pa} /></span>
              <span>Kepribadian</span><span>{own || k >= 50 ? personality(p) : "Belum diketahui"}</span>
              <span>Bahasa</span><span>{p.languages.map((l) => LANG_NAMES[l] ?? l).join(", ")}</span>
              <span>Residensi</span><span>{REGION_NAMES[p.residency]} <span className="faint">(warga {COUNTRIES[p.nationality]?.name})</span></span>
              <span>Lahir</span><span>{fmtDate(p.birth)}</span>
              <span>Reputasi</span><span>{p.reputation}/100</span>
              <span>Nilai pasar</span><span className="mono">{money(marketValue(p, g.date))}</span>
            </div>
          </Panel>
          {own && (
            <Panel title="Kondisi & latihan">
              <div className="col" style={{ gap: 8 }}>
                <div className="row between"><span className="muted">Morale</span><Meter v={p.morale} width={140} /></div>
                <div className="row between"><span className="muted">Kebugaran</span><Meter v={100 - p.fatigue} width={140} /></div>
                {p.injuryUntil && p.injuryUntil > g.date && <div className="note bad">{p.injuryNote} · kembali {fmtDate(p.injuryUntil)}</div>}
                {p.visaUntil && p.visaUntil > g.date && <div className="note warn">Visa diproses sampai {fmtDate(p.visaUntil)}</div>}
                <label className="f">Fokus latihan atribut
                  <select value={p.focus ?? "umum"} onChange={(e) => act((d) => { d.players[p.id].focus = e.target.value as TrainingFocus; }, { save: true })}>
                    {FOCUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <div className="faint" style={{ fontSize: 12 }}>Fokus atribut memakai 2 unit perhatian coach (umum 1), fokus skill di bawah menambah 1. Kapasitas tiap coach 5 unit.</div>
                <div className="row between"><span className="muted">Tren CA (bulanan)</span><Spark values={p.caHistory.map((h) => h.ca)} /></div>
                {p.form && p.form.length > 0 && <div className="row between"><span className="muted tip" title="Rating per map resmi, 1.00 = rata-rata tier 1">Form (map terakhir)</span><span className="row" style={{ gap: 8 }}><Spark values={p.form} /><span className="mono">{formAvg(p)?.toFixed(2)}</span></span></div>}
                {p.devNote && (
                  <div className="col" style={{ gap: 3, fontSize: 12 }}>
                    <span className="muted tip" title="Perkembangan mingguan = 50% latihan + 30% pengalaman match (Champions 2.0, Masters 1.6, liga 1.0, Challengers 0.35, scrim 0.2) + 20% performa dibanding ekspektasi dari kemampuannya">Perkembangan minggu lalu ({fmtDate(p.devNote.date)})</span>
                    <span>Latihan ×{p.devNote.train.toFixed(2)} · Pengalaman match ×{p.devNote.xp.toFixed(2)} · Performa ×{p.devNote.perf.toFixed(2)}{p.devNote.result > 1 ? ` · Hasil ×${p.devNote.result.toFixed(2)}` : ""}</span>
                    {p.devNote.perfAvg !== null && <span className={p.devNote.perfAvg >= 0.05 ? "good" : p.devNote.perfAvg <= -0.05 ? "bad" : "faint"}>{p.devNote.perfAvg >= 0.05 ? "Main di atas ekspektasi" : p.devNote.perfAvg <= -0.05 ? "Main di bawah ekspektasi" : "Main sesuai ekspektasi"} ({p.devNote.perfAvg > 0 ? "+" : ""}{p.devNote.perfAvg.toFixed(2)} rating)</span>}
                    {p.devNote.paDelta !== 0 && <span className={p.devNote.paDelta > 0 ? "good" : "bad"}>Staf menilai plafon potensinya {p.devNote.paDelta > 0 ? "naik" : "turun"} karena performa konsisten.</span>}
                  </div>
                )}
              </div>
            </Panel>
          )}
          {own && <PromisePanel p={p} />}
          {own && <SkillTrainingPanel p={p} />}
          <Panel title="Kontrak">
            {p.contract ? (
              <div className="kv">
                <span>Gaji</span><span className="mono">{own || k >= 30 ? `${money(p.contract.wage)}/thn` : "?"}</span>
                <span>Habis</span><span>{fmtDate(p.contract.end)}</span>
                <span>Buyout</span><span className="mono">{money(p.contract.buyout)}</span>
                {p.personalSponsor && <><span>Sponsor personal</span><span>{p.personalSponsor}</span></>}
                {p.promisedStarter && <><span>Janji</span><span>Posisi starter</span></>}
              </div>
            ) : <div className="muted">Tanpa kontrak · minta sekitar {money(wageDemand(p, g.date, 5000, p.tier === "tier1" ? 1 : playerWageMarket(p)))}/thn</div>}
          </Panel>
          {p.story.length > 0 && (
            <Panel title="Asal-usul">
              <div className="col" style={{ gap: 6 }}>{p.story.map((l, i) => <div key={i} className="muted">{l}</div>)}</div>
            </Panel>
          )}
          {(p.career || p.honours?.length || p.photo) && (
            <Panel title="Data karier asli">
              <div className="col" style={{ gap: 8 }}>
                {p.career && (
                  <div className="kv">
                    <span className="tip" title="Rating gabungan VCT dan Challengers, disesuaikan level kompetisi (vlr.gg)">Rating</span><span className="mono">{p.career.rating?.toFixed(2) ?? "-"}</span>
                    <span>ACS</span><span className="mono">{p.career.acs}</span>
                    <span>KAST</span><span className="mono">{p.career.kast != null ? `${Math.round(p.career.kast * (p.career.kast <= 1 ? 100 : 1))}%` : "-"}</span>
                    <span>KPR / DPR</span><span className="mono">{p.career.kpr?.toFixed(2) ?? "-"} / {p.career.dpr?.toFixed(2) ?? "-"}</span>
                    <span>Map tercatat</span><span className="mono">{p.career.maps}</span>
                  </div>
                )}
                {p.mapStats && Object.keys(p.mapStats).length > 0 && (
                  <div className="muted" style={{ fontSize: 12 }}>Per map: {Object.entries(p.mapStats).sort((a, b) => b[1][0] - a[1][0]).map(([m, [rnd, r]]) => `${m} ${r?.toFixed(2) ?? "-"} (${rnd} ronde)`).join(" · ")}</div>
                )}
                {p.honours?.map((h, i) => <div key={i} className="muted" style={{ fontSize: 12 }}>{h}</div>)}
                <div className="muted" style={{ fontSize: 11 }}>Sumber: Liquipedia (CC-BY-SA 3.0), vlr.gg.</div>
                <Credit keys={playerKeys(p.id)} page={p.photo?.[1]} what="Foto" />
              </div>
            </Panel>
          )}
        </div>
      </div>
      {modal && <ContractModal p={p} onClose={() => setModal(false)} />}
      {loan && <LoanModal p={p} onClose={() => setLoan(false)} />}
    </>
  );
}
