import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isAcademyTeam } from "../game/challengers";
import { chDates, leagueRank } from "../game/challengers";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { answerInvite, applyCup, autoSignUp, circuitDates, userCircuitEligible, userEntry, withdrawCup, type CircuitCup } from "../game/circuit";
import { fmtShort } from "../game/dates";
import { opensDates, type OpenBracket } from "../game/opens";
import { HOME_POOLS, isHomeResident, teamHome } from "../game/subregions";
import { computeCA } from "../game/player";
import { useG, useGame } from "../game/store";
import type { ChLeague, ChSeries, GameState, RegionId } from "../game/types";
import { PageHead, Panel, TeamLink } from "../components/ui";

const REGIONS: RegionId[] = ["pacific", "emea", "americas", "china"];

function SeriesRow({ s }: { s: ChSeries }) {
  const g = useG();
  const a = g.teams[s.a], b = g.teams[s.b];
  if (!a || !b) return null;
  return (
    <tr>
      <td className="faint" style={{ fontSize: 13 }}>{fmtShort(s.date)}</td>
      <td className="faint" style={{ fontSize: 13 }}>{s.round.replace(/^Split \d · /, "")}</td>
      <td className="right"><span className={s.winner && s.winner !== a.id ? "muted" : ""}><TeamLink team={a} short /></span></td>
      <td className="center mono" style={{ width: 56 }}>{s.score ? s.score.join(" - ") : "vs"}</td>
      <td><span className={s.winner && s.winner !== b.id ? "muted" : ""}><TeamLink team={b} short /></span></td>
    </tr>
  );
}

export function Challengers() {
  const g = useG();
  const { tab } = useParams();
  const nav = useNavigate();
  const ch = g.challengers;
  const [region, setRegion] = useState<RegionId>(g.region);
  const home = COUNTRIES[g.manager.nationality]?.name;
  const leagues = (ch?.leagues ?? []).filter((l) => l.region === region).sort((a, b) => Number(b.name === home) - Number(a.name === home) || b.teams.length - a.teams.length);
  const [lid, setLid] = useState<string | null>(null);
  const lg = leagues.find((l) => l.id === lid) ?? leagues[0];
  if (!ch || !ch.leagues.length) return (<><PageHead title="Challengers" /><div className="empty">Tier 2 hanya ada di dunia asli (database 2027).</div></>);
  const split = (lg && (lg.split === 2 || g.date > chDates(g.season).split1F) ? 1 : 0) as 0 | 1;
  const asc = ch.ascension[region];
  const avgCA = (id: string) => {
    const t = g.teams[id];
    const c = t.starters.map((p) => computeCA(g.players[p])).filter(Boolean);
    return c.length ? Math.round(c.reduce((s, x) => s + x, 0) / c.length) : 0;
  };
  const tabs = (
    <div className="row" style={{ gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
      {(g.ruleset === "2027" ? [["", "Opens"], ["sirkuit", "Sirkuit"], ["arsip", "Arsip"]] as const : [["", "Liga"], ["ascension", "Ascension"], ["sirkuit", "Sirkuit"], ["arsip", "Arsip"]] as const).map(([k, l]) => (
        <button key={k} className={`btn sm ${(tab ?? "") === k ? "primary" : "ghost"}`} onClick={() => nav(k ? `/challengers/${k}` : "/challengers")}>{l}</button>
      ))}
    </div>
  );
  const head = (
    <PageHead title="Challengers" sub={g.ruleset === "2027"
      ? `Tier 2 musim ${g.season} (VCT 2027): tidak ada liga Challengers dan Ascension lagi. Jalur resmi = Opens per subregion (Open Qualifier, Qualifier Playoffs, LCQ) sebelum Kickoff, Cup 1, dan Cup 2. Di luar itu klub tier 2 main cup pihak ketiga (Sirkuit).`
      : `Tier 2 musim ${g.season}: dua split per liga, juara dan poin terbaik lanjut ke Ascension, juara Ascension promosi ke liga VCT. Tim akademi ikut liga tapi tidak bisa promosi.`}
      right={<select value={region} onChange={(e) => { setRegion(e.target.value as RegionId); setLid(null); }}>{REGIONS.map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}</select>} />
  );
  if (tab === "ascension") return (<>{head}{tabs}<AscensionView region={region} /></>);
  if (tab === "opens" || (g.ruleset === "2027" && !tab)) return (<>{head}{tabs}<OpensView region={region} /></>);
  if (tab === "arsip") return (<>{head}{tabs}<ArchiveView region={region} /></>);
  if (tab === "sirkuit") return (<>{head}{tabs}<CircuitView region={region} /></>);
  return (
    <>
      {head}
      {tabs}
      <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        {leagues.map((l) => <button key={l.id} className={`btn sm ${l.id === lg?.id ? "primary" : "ghost"}`} onClick={() => setLid(l.id)}>{l.name}</button>)}
      </div>
      {lg && (
        <div className="grid g-side">
          <Panel title={`${lg.name} · Split ${split + 1}`} tight right={lg.champions.length ? <span className="muted" style={{ fontSize: 13 }}>Juara: {lg.champions.map((c, i) => c ? `S${i + 1} ${g.teams[c]?.short}` : null).filter(Boolean).join(" · ")}</span> : undefined}>
            <table className="t">
              <thead><tr><th>#</th><th>Tim</th><th className="num">M-K</th><th className="num">Map</th><th className="num">Poin Asc.</th><th className="num">Rata CA</th></tr></thead>
              <tbody>
                {leagueRank(lg, split).map((id, i) => {
                  const r = lg.tables[split][id];
                  const t = g.teams[id];
                  if (!t) return null;
                  return (
                    <tr key={id} className={i < 4 ? "" : "faint"}>
                      <td>{i + 1}</td><td><TeamLink team={t} /></td><td className="num">{r.w}-{r.l}</td>
                      <td className="num">{r.mw}-{r.ml}</td><td className="num">{lg.points[id] ?? 0}</td><td className="num">{avgCA(id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="muted" style={{ fontSize: 13, padding: "8px 12px" }}>Empat besar tiap split main playoff (semifinal Bo3, final Bo5). Poin Ascension: juara 4, runner-up 3, semifinalis 2.</div>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
            {g.ruleset === "2027" ? (
              <Panel title={`Opens ${REGION_NAMES[region]}`} tight right={<Link to="/challengers/opens" style={{ fontSize: 13 }}>Detail →</Link>}>
                <div className="muted" style={{ fontSize: 13, padding: 10 }}>
                  {nextOpens(g, region) ?? "Semua Open musim ini sudah selesai."}
                </div>
              </Panel>
            ) : (
            <Panel title={`Ascension ${REGION_NAMES[region]}`} tight right={<Link to="/challengers/ascension" style={{ fontSize: 13 }}>Detail →</Link>}>
              {!asc ? <div className="empty">Mulai {fmtShort(chDates(g.season).ascQf)}. Satu tiket promosi ke liga VCT.</div> : (
                <table className="t"><tbody>{asc.series.map((s, i) => <SeriesRow key={i} s={s} />)}</tbody></table>
              )}
              {asc?.champion && <div className="note" style={{ margin: 10 }}>{g.teams[asc.champion]?.name} promosi ke VCT {REGION_NAMES[region]} musim {g.season + 1}.</div>}
            </Panel>
            )}
            <Panel title="Pertandingan terakhir dan berikutnya" tight>
              <table className="t"><tbody>
                {[...lg.series.filter((s) => s.winner).slice(-6), ...lg.series.filter((s) => !s.winner).slice(0, 5)].map((s, i) => <SeriesRow key={i} s={s} />)}
              </tbody></table>
            </Panel>
            {ch.history && ch.history.length > 0 && (
              <Panel title="Riwayat promosi">
                <div className="col" style={{ gap: 4 }}>{ch.history.map((h, i) => <div key={i} className="muted" style={{ fontSize: 13 }}>{h}</div>)}</div>
              </Panel>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Teams that would enter Ascension if it started today: each league's best eligible team by
 * points, then the best remaining by points (academies excluded), up to eight. */
function projectedField(g: GameState, lgs: ChLeague[]) {
  const pts = (l: ChLeague, id: string) => (l.points[id] ?? 0) * 100 + (l.tables[0][id]?.w ?? 0) + (l.tables[1][id]?.w ?? 0);
  const ok = (id: string) => !isAcademyTeam(g.teams[id]);
  const best = lgs.map((l) => [...l.teams].filter(ok).sort((a, b) => pts(l, b) - pts(l, a))[0]).filter(Boolean);
  const rest = lgs.flatMap((l) => l.teams.filter((id) => ok(id) && !best.includes(id)).map((id) => ({ id, p: pts(l, id) }))).sort((a, b) => b.p - a.p).map((x) => x.id);
  const via: Record<string, string> = {};
  for (const id of [...best, ...rest]) { const l = lgs.find((x) => x.teams.includes(id))!; via[id] = `${best.includes(id) ? "Terbaik" : "Poin"} ${l.name} (${l.points[id] ?? 0} poin)`; }
  return { teams: [...best, ...rest].slice(0, 8), via };
}

function AscensionView({ region }: { region: RegionId }) {
  const g = useG();
  const ch = g.challengers;
  const asc = ch?.ascension[region];
  const d = chDates(g.season);
  const lgs = (ch?.leagues ?? []).filter((l) => l.region === region);
  const proj = asc ? { teams: asc.teams, via: asc.via ?? {} } : projectedField(g, lgs);
  const rounds: [string, string][] = [["Perempat final", d.ascQf], ["Semifinal", d.ascSf], ["Final", d.ascF]];
  const academies = lgs.flatMap((l) => l.teams).filter((id) => isAcademyTeam(g.teams[id]));
  return (
    <div className="grid g-side">
      <Panel title={`Ascension ${REGION_NAMES[region]} ${g.season}`} tight right={<span className="faint" style={{ fontSize: 13 }}>Gugur · Bo3, final Bo5 · 1 tiket promosi</span>}>
        <div className="bracket" style={{ padding: 10 }}>
          {rounds.map(([r, date]) => {
            const ss = asc?.series.filter((s) => s.round === r) ?? [];
            return (
              <div key={r} className="col" style={{ gap: 10, justifyContent: "space-around", minWidth: 170 }}>
                <div className="faint" style={{ fontSize: 13, fontWeight: 600 }}>{r} · {fmtShort(date)}</div>
                {ss.map((s, i) => (
                  <div key={i} className="bm">
                    {[s.a, s.b].map((id, k) => (
                      <div key={id} className={`row ${s.winner && s.winner !== id ? "muted" : ""}`} style={{ gap: 8 }}>
                        <span className="grow">{g.teams[id] ? <TeamLink team={g.teams[id]} short /> : id}</span><span className="mono">{s.score ? s.score[k] : ""}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {ss.length === 0 && <div className="faint" style={{ fontSize: 13 }}>{asc ? "Menunggu babak sebelumnya" : "Belum dimulai"}</div>}
              </div>
            );
          })}
        </div>
        {asc?.champion && <div className="note" style={{ margin: 10 }}>🏆 {g.teams[asc.champion]?.name} promosi ke VCT {REGION_NAMES[region]} musim {g.season + 1}.</div>}
      </Panel>
      <div className="col" style={{ gap: 14 }}>
        <Panel title={asc ? "Peserta" : "Proyeksi peserta (kalau dimulai hari ini)"} tight>
          <table className="t dense"><tbody>
            {proj.teams.map((id, i) => <tr key={id}><td className="faint">{i + 1}</td><td>{g.teams[id] ? <TeamLink team={g.teams[id]} /> : id}</td><td className="faint" style={{ fontSize: 13 }}>{proj.via[id] ?? ""}</td></tr>)}
            {proj.teams.length === 0 && <tr><td className="empty">Belum ada tim yang mengumpulkan poin.</td></tr>}
          </tbody></table>
        </Panel>
        <Panel title="Aturan">
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            Dimulai {fmtShort(d.ascQf)}. Tim terbaik tiap liga Challengers di region ini masuk lebih dulu, sisanya diisi poin Ascension terbanyak sampai delapan tim. Poin per split: juara 4, runner-up 3, semifinalis 2.
            Juara Ascension menggantikan tim non-partner terlemah di liga VCT. Tim akademi ({academies.length} di region ini) tidak boleh ikut Ascension.
          </div>
        </Panel>
      </div>
    </div>
  );
}

function nextOpens(g: GameState, _region: RegionId): string | null {
  const d = opensDates(g.season).find((x) => x.lcq >= g.date);
  if (!d) return null;
  const n = d.cycle === "kickoff" ? "Kickoff" : d.cycle === "cup1" ? "Cup 1" : "Cup 2";
  return `Berikutnya: Opens ${n}. Open Qualifier ${fmtShort(d.oq)}${d.pi ? `, Play-Ins ${fmtShort(d.pi)}` : ""}, Playoffs ${fmtShort(d.po)}, Last Chance Qualifier ${fmtShort(d.lcq)}.`;
}

function BracketBox({ b }: { b: OpenBracket }) {
  const g = useG();
  const rounds = [...new Set(b.series.map((s) => s.round))];
  return (
    <Panel title={b.name} tight right={<span className="faint" style={{ fontSize: 13 }}>{fmtShort(b.date)} · {b.entrants.length} tim · {b.qualified.length} tiket</span>}>
      <div className="bracket" style={{ padding: 10 }}>
        {rounds.map((r) => (
          <div key={r} className="col" style={{ gap: 8, justifyContent: "space-around", minWidth: 170 }}>
            <div className="faint" style={{ fontSize: 13, fontWeight: 600 }}>{r}</div>
            {b.series.filter((s) => s.round === r).map((s, i) => (
              <div key={i} className="bm">
                {[s.a, s.b].map((id, k) => (
                  <div key={id} className={`row ${s.winner && s.winner !== id ? "muted" : ""}`} style={{ gap: 8 }}>
                    <span className="grow">{g.teams[id] ? <TeamLink team={g.teams[id]} short /> : id}</span><span className="mono">{s.score ? s.score[k] : ""}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="note" style={{ margin: 10 }}>Lolos: {b.qualified.map((id) => g.teams[id]?.name ?? id).join(", ") || "-"}</div>
    </Panel>
  );
}

/** The user's home sub-region in the Opens; a non-partner may change it between seasons (1 Oct to the Kickoff OQ), once a season. */
function HomePoolPanel({ region }: { region: RegionId }) {
  const g = useG();
  const act = useGame((x) => x.act);
  const t = g.teams[g.userTeamId];
  if (!t || g.unemployed || t.region !== region || region === "china") return null;
  const y = g.date.slice(0, 4);
  const inWindow = g.date >= `${y}-10-01` && g.date < `${y}-11-08`;
  const can = !t.partner && inWindow && t.homePoolSeason !== g.season;
  const home = teamHome(t);
  const res = t.playerIds.filter((id) => g.players[id] && isHomeResident(g.players[id], t)).length;
  return (
    <Panel title="Subregion kandang">
      <div className="col" style={{ gap: 8, fontSize: 13 }}>
        {can ? (
          <select value={home} onChange={(e) => { const v = e.target.value; act((d) => { const x = d.teams[d.userTeamId]; x.homePool = v; x.homePoolSeason = d.season; }, { save: true }); }}>
            {HOME_POOLS[region].map((p) => <option key={p} value={p}>{p}{region === "pacific" && (p === "South Asia" || p === "Oceania") ? " (lewat LCQ)" : ""}</option>)}
          </select>
        ) : <b>{home}</b>}
        <div className="muted">Residen {home} di roster: {res} (minimal 3 di starting five, maksimal 2 import).</div>
        <div className="faint">{t.partner ? "Tim partner main di subregion asalnya." : can ? "Bisa diganti sekali musim ini, sampai Open Qualifier Kickoff dimulai." : "Hanya bisa diganti di offseason (1 Oktober sampai Open Qualifier Kickoff), sekali per musim."}</div>
      </div>
    </Panel>
  );
}

function OpensView({ region }: { region: RegionId }) {
  const g = useG();
  if (g.ruleset !== "2027") return <div className="empty">Opens hanya ada di aturan VCT 2027.</div>;
  const comps = g.comps.filter((c) => c.tier2 && c.tier2.kind !== "circuit" && c.tier2.kind !== "youth" && c.region === region);
  const cycles = [["kickoff", "Kickoff"], ["cup1", "Cup 1"], ["cup2", "Cup 2"]] as const;
  const instant = (g.opens?.[g.season] ?? []).filter((b) => b.region === region && b.id.startsWith("oq-"));
  const nxt = nextOpens(g, region);
  const KIND = { oq: "Open Qualifier", pi: "Play-Ins", po: "Playoffs", lcq: "Last Chance Qualifier", circuit: "", youth: "" } as const;
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 14 }}>
        {cycles.map(([cy, label]) => {
          const cs = comps.filter((c) => c.tier2!.cycle === cy);
          const oq = instant.filter((b) => b.id.startsWith(`oq-${cy}:`));
          const q = g.opensState?.season === g.season ? g.opensState.qualified?.[`${cy}:${region}`] : undefined;
          if (!cs.length && !oq.length) return null;
          return (
            <Panel key={cy} title={`Opens ${label} ${REGION_NAMES[region]}`} tight right={q ? <span className="faint" style={{ fontSize: 13 }}>Lolos: {q.map((id) => g.teams[id]?.short).join(", ")}</span> : undefined}>
              <table className="tbl"><tbody>
                {cs.map((c) => (
                  <tr key={c.id} className={c.seeds?.includes(g.userTeamId) ? "me" : ""}>
                    <td className="muted" style={{ width: 70 }}>{fmtShort(c.start)}</td>
                    <td><Link to={`/competitions/${c.id}`}>{KIND[c.tier2!.kind]}{c.tier2!.pool && c.tier2!.pool !== "LCQ" ? ` · ${c.tier2!.pool}` : ""}</Link></td>
                    <td className="num">{c.seeds?.length} tim</td>
                    <td>{c.status === "done" ? (c.champion ? <>🏆 <TeamLink team={g.teams[c.champion]} short /></> : "selesai") : c.status === "running" ? "berjalan" : "akan datang"}</td>
                  </tr>
                ))}
                {oq.map((b) => (
                  <tr key={b.id}>
                    <td className="muted nowrap">{fmtShort(b.date)}</td>
                    <td>{b.name.replace(/^VCT \d+ \S+ Opens · /, "")}</td>
                    <td className="num">{b.entrants.length} tim</td>
                    <td className="faint" style={{ fontSize: 13 }}>Lolos: {b.qualified.map((id) => g.teams[id]?.short).join(", ")}</td>
                  </tr>
                ))}
              </tbody></table>
              {oq.length > 0 && (
                <details style={{ margin: 10 }}>
                  <summary className="faint" style={{ cursor: "pointer", fontSize: 13 }}>Lihat bagan Open Qualifier subregion lain</summary>
                  <div className="col" style={{ gap: 10, marginTop: 8, overflowX: "auto" }}>{oq.map((b) => <BracketBox key={b.id} b={b} />)}</div>
                </details>
              )}
            </Panel>
          );
        })}
        {!comps.length && <div className="empty">Belum ada Opens musim ini. {nxt}</div>}
      </div>
      <div className="col" style={{ gap: 14 }}>
        {nxt && <Panel title="Berikutnya"><div className="muted" style={{ fontSize: 13 }}>{nxt}</div></Panel>}
        <HomePoolPanel region={region} />
        <Panel title="Format VCT 2027 (Opens)">
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            {region === "china" ? <>Partner Riot langsung masuk Kickoff; dua kursi Kickoff dan empat kursi tiap Cup direbut lewat Opens China. Delapan besar event sebelumnya tetap di Cup.</> : <>
            <b>Kickoff:</b> partner langsung masuk; {region === "emea" ? "Europe 2, Türkiye 1, MENA 1" : region === "pacific" ? "Korea, Japan, SEA masing-masing 1, ditambah 1 dari LCQ (South Asia, Oceania, runner-up SEA)" : "North America, Brazil, LATAM masing-masing 1, ditambah 1 dari LCQ"}.
            <br /><b>Cup:</b> tidak ada tempat otomatis, partner juga harus lolos lewat Opens subregion: {region === "emea" ? "Europe 7, Türkiye 3, MENA 1, plus 1 slot performa untuk subregion juara event sebelumnya" : region === "pacific" ? "Korea 3, Japan 3, Thailand 1, Indonesia 1, Vietnam 1, SEA 2, plus 1 dari LCQ" : "North America 5, Brazil 4, LATAM 3"}.
            <br />1. Open Qualifier online per subregion, Bo1 sistem gugur.
            <br />2. Play-Ins (sebelum Cup): tim event sebelumnya yang tidak lolos Masters plus yang bertahan dari OQ, Bo3 sistem gugur.
            <br />3. Playoffs subregion: tim yang lolos Masters langsung di sini, double elimination 8 tim (16 kalau kursinya 4 atau lebih), grand final Bo5. N teratas lolos.
            {region !== "emea" && <><br />4. Last Chance Qualifier untuk subregion kecil dan peringkat berikutnya.</>}
            <br />Tim akademi tidak boleh ikut.</>}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ArchiveView({ region }: { region: RegionId }) {
  const g = useG();
  const arc = (g.archive ?? []).filter((e) => (e.kind === "challengers" || e.kind === "ascension") && e.region === region);
  const seasons = [...new Set(arc.map((e) => e.season))].sort((a, b) => b - a);
  const name = (e: (typeof arc)[number], id?: string) => (id ? e.names[id] ?? g.teams[id]?.name ?? id : "-");
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 14 }}>
        {seasons.length === 0 && <div className="empty">Belum ada split atau Ascension yang selesai sejak arsip dicatat.</div>}
        {seasons.map((s) => (
          <Panel key={s} title={`Musim ${s}`} tight>
            <table className="t"><thead><tr><th>Kompetisi</th><th>Juara</th><th>Runner-up</th></tr></thead><tbody>
              {arc.filter((e) => e.season === s).sort((a, b) => Number(b.kind === "ascension") - Number(a.kind === "ascension")).map((e) => (
                <tr key={e.compId}><td>{e.kind === "ascension" ? <b>{e.name}</b> : e.name}</td><td>🏆 {name(e, e.champion)}</td><td>{name(e, e.runnerUp)}</td></tr>
              ))}
            </tbody></table>
          </Panel>
        ))}
      </div>
      <Panel title="Riwayat promosi">
        {(g.challengers?.history ?? []).length === 0 ? <div className="empty">Belum ada.</div> :
          <div className="col" style={{ gap: 4 }}>{g.challengers!.history!.map((h, i) => <div key={i} className="muted" style={{ fontSize: 13 }}>{h}</div>)}</div>}
      </Panel>
    </div>
  );
}

/** Tier-2 year at a glance: when the official path runs, when tier 1 plays, and the third-party
 * circuit that fills the rest. */
function CircuitView({ region }: { region: RegionId }) {
  const g = useG();
  const act = useGame((x) => x.act);
  const toast = useGame((x) => x.setToast);
  const y = g.season;
  const d = chDates(y);
  const is27 = g.ruleset === "2027";
  const tier1 = g.comps.filter((c) => !c.thirdParty && !c.tier2 && (!c.region || c.region === g.region)).map((c) => ({ label: c.short, from: c.start, to: c.end }));
  const official = is27 ? opensDates(y).map((o) => ({ label: `Opens ${o.cycle}`, from: o.oq, to: o.lcq })) : [
    { label: "Challengers Split 1", from: d.split1[0], to: d.split1F },
    { label: "Challengers Split 2", from: d.split2[0], to: d.split2F },
    { label: "Ascension", from: d.ascQf, to: d.ascF },
  ];
  const months = Array.from({ length: 12 }, (_, i) => { const m = (10 + i) % 12; return { y: m >= 10 ? y - 1 : y, m: m + 1 }; });
  const inMonth = (from: string, to: string, mo: { y: number; m: number }) => { const k = `${mo.y}-${String(mo.m).padStart(2, "0")}`; return from.slice(0, 7) <= k && to.slice(0, 7) >= k; };
  const cups = [...(g.circuit?.cups ?? [])].filter((c) => c.region === region).reverse();
  const live = g.comps.filter((c) => c.tier2?.kind === "circuit" && c.region === region && c.status !== "done");
  const upcoming = circuitDates(y).filter((x) => x > g.date);
  const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const bar = (on: boolean, color: string) => <td style={{ padding: 2 }}><div style={{ height: 10, borderRadius: 3, background: on ? color : "var(--line, #2a2f3a)" }} /></td>;
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 14 }}>
        <Panel title={`Kalender tier 1 vs tier 2 · musim ${y}`} tight>
          <table className="tbl" style={{ fontSize: 13 }}>
            <thead><tr><th></th>{months.map((mo) => <th key={`${mo.y}-${mo.m}`} style={{ textAlign: "center" }}>{MON[mo.m - 1]}</th>)}</tr></thead>
            <tbody>
              <tr><td className="muted">Tier 1 (VCT)</td>{months.map((mo) => bar(tier1.some((e) => inMonth(e.from, e.to, mo)), "var(--accent, #ff4655)"))}</tr>
              <tr><td className="muted">Tier 2 resmi</td>{months.map((mo) => bar(official.some((e) => inMonth(e.from, e.to, mo)), "#3a86ff"))}</tr>
              <tr><td className="muted">Sirkuit pihak ketiga</td>{months.map((mo) => bar(circuitDates(y).some((x) => inMonth(x, x, mo)), "#2a9d8f"))}</tr>
            </tbody>
          </table>
          <div className="note" style={{ margin: 10 }}>
            {is27 ? "Jalur resmi tier 2 (VCT 2027 Opens) cuma jalan November, akhir Maret-April, dan Juli. Sisanya, termasuk Agustus sampai Oktober saat tier 1 main Cup 2 dan Champions, tier 2 hidup dari turnamen pihak ketiga."
              : "Challengers berhenti setelah Split 2, Ascension hanya untuk tim terbaik. Sisanya hidup dari turnamen pihak ketiga."}
          </div>
        </Panel>
        {live.length > 0 && (
          <Panel title="Sedang berjalan / akan datang" tight>
            <table className="tbl"><tbody>{live.map((c) => (
              <tr key={c.id} className={c.seeds?.includes(g.userTeamId) ? "me" : ""}>
                <td className="muted nowrap">{fmtShort(c.start)}</td>
                <td><Link to={`/competitions/${c.id}`}>{c.name}</Link>{c.tier2?.lan ? <span className="faint"> · LAN</span> : null}</td>
                <td className="num">{c.seeds?.length} tim</td>
                <td>{c.seeds?.includes(g.userTeamId) ? <span className="badge accent">tim kamu ikut</span> : null}</td>
              </tr>))}</tbody></table>
          </Panel>
        )}
        <Panel title={`Sirkuit ${REGION_NAMES[region]} ${y}`} tight>
          {cups.length === 0 ? <div className="empty">Belum ada cup musim ini. Berikutnya: {upcoming[0] ? fmtShort(upcoming[0]) : "musim depan"}.</div> : (
            <table className="tbl">
              <thead><tr><th>Tanggal</th><th>Turnamen</th><th className="num">Tim</th><th className="num">Hadiah</th><th>Juara</th><th>Runner-up</th></tr></thead>
              <tbody>{cups.map((c: CircuitCup) => (
                <tr key={c.id}>
                  <td className="muted nowrap">{fmtShort(c.date)}</td>
                  <td>{g.comps.some((x) => x.id === `t2-${c.id}`) ? <Link to={`/competitions/t2-${c.id}`}>{c.name}</Link> : c.name}{c.lan ? <span className="faint"> · LAN</span> : null}</td>
                  <td className="num">{c.entrants}</td>
                  <td className="num">${Math.round(c.prize / 1000)}k</td>
                  <td>{g.teams[c.top[0]] ? <TeamLink team={g.teams[c.top[0]]} /> : "-"}{c.final ? <span className="faint"> {c.final.join("-")}</span> : null}</td>
                  <td>{g.teams[c.top[1]] ? <TeamLink team={g.teams[c.top[1]]} /> : "-"}</td>
                </tr>))}</tbody>
            </table>)}
        </Panel>
      </div>
      <div className="col" style={{ gap: 14 }}>
        {!g.teams[g.userTeamId]?.tier && !g.teams[g.userTeamId]?.partner && (
          <Panel title="Ikut sirkuit">
            <div className="col" style={{ gap: 8 }}>
              <div className="muted" style={{ fontSize: 13 }}>Tim non-partner VCT boleh ikut cup terbuka di minggu tanpa jadwal VCT (LAN Finals tetap lewat undangan). Hadiahnya kecil, tapi menambal kas dan memberi jam terbang. Match-nya kamu mainkan sendiri seperti match biasa.</div>
              <button className={`btn sm ${g.circuitOptIn ? "" : "primary"}`} onClick={() => act((d) => { d.circuitOptIn = !d.circuitOptIn; }, { save: true })}>{g.circuitOptIn ? "Berhenti ikut sirkuit" : "Daftar ke sirkuit"}</button>
            </div>
          </Panel>
        )}
        <Panel title="Kenapa ini penting">
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            Sponsor klub tier 2 hanya menutup sebagian gaji. Sisanya dari hadiah: Opens dan cup pihak ketiga.
            Format cup: 8 tim double elimination (16 tim: babak 16 besar Bo3 dulu), Bo3, grand final Bo5. Klub yang terus rugi bisa bubar di offseason.
            Cup online terbuka hampir tiap dua minggu: daftar dan langsung main. Lima LAN per musim ($50k-$100k) mengundang tim dengan reputasi dan kekuatan tertinggi, plus dua slot untuk pendaftar terkuat. Juara cup menaikkan reputasi, jadi peluang diundang ikut naik.
          </div>
        </Panel>
        {region === g.region && (g.circuit?.next ?? []).length > 0 && (
          <Panel title="Pendaftaran & undangan" right={userCircuitEligible(g) ? <label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={autoSignUp(g)} onChange={(e) => act((d) => { d.circuit = { ...(d.circuit ?? { season: d.season, cups: [] }), auto: e.target.checked }; }, { save: true })} /> Daftar otomatis cup terbuka</label> : null} tight>
            <table className="tbl" style={{ fontSize: 13 }}><tbody>{[...(g.circuit?.next ?? [])].sort((a, b) => a.date.localeCompare(b.date)).map((n) => {
              const st = userEntry(g, n);
              const run = (f: (d: typeof g) => string) => { let m = ""; act((d) => { m = f(d); }, { save: true }); if (m) toast(m); };
              return (
                <tr key={n.id}>
                  <td className="muted nowrap">{fmtShort(n.date)}</td>
                  <td>{n.name}{n.lan ? <span className="badge accent" style={{ marginLeft: 6 }}>LAN</span> : null}<div className="faint">{n.size} tim · ${Math.round(n.prize / 1000)}k{n.lan ? ` · ${n.size - 2} undangan + 2 slot pendaftar` : " · terbuka"}</div></td>
                  <td className="right">{!userCircuitEligible(g) ? null
                    : st === "invited" ? <span className="row" style={{ justifyContent: "flex-end" }}><button className="btn sm primary" onClick={() => run((d) => answerInvite(d, n.id, true))}>Terima undangan</button><button className="btn sm" onClick={() => run((d) => answerInvite(d, n.id, false))}>Tolak</button></span>
                    : st === "accepted" ? <span className="row" style={{ justifyContent: "flex-end" }}><span className="badge good">diundang</span><button className="btn sm" onClick={() => run((d) => answerInvite(d, n.id, false))}>Batal</button></span>
                    : st === "applied" || st === "auto" ? <span className="row" style={{ justifyContent: "flex-end" }}><span className="badge">{n.lan ? "mendaftar" : "terdaftar"}</span><button className="btn sm" onClick={() => run((d) => withdrawCup(d, n.id))}>Batal</button></span>
                    : <button className="btn sm" onClick={() => run((d) => applyCup(d, n.id))}>{n.lan ? "Daftar seleksi" : "Daftar"}</button>}</td>
                </tr>);
            })}</tbody></table>
          </Panel>
        )}
        {upcoming.length > 0 && <Panel title="Jadwal cup berikutnya"><div className="muted" style={{ fontSize: 13 }}>{upcoming.slice(0, 8).map(fmtShort).join(" · ")}</div></Panel>}
      </div>
    </div>
  );
}
