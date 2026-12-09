import { Fragment } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { compFixtures, currentComp, isMine, standings } from "../game/competition";
import { swissRecord } from "../game/advance";
import { cupDrawDate } from "../game/calendar";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { fmtDate, fmtShort } from "../game/dates";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { inviteStatus, requestInvite } from "../game/thirdparty";
import type { Competition, Fixture } from "../game/types";
import { type BNode, CUP12, DOUBLE8, GSL_GROUPS, gslNodes, gslPlacing, KICKOFF, tier2Nodes } from "../game/brackets";
import { addDays } from "../game/dates";
import { leagueTeams } from "../game/world";
import { Crest, PageHead, Panel, TeamLink } from "../components/ui";

function FixtureRow({ f }: { f: Fixture }) {
  const g = useG();
  const nav = useNavigate();
  const h = g.teams[f.home], a = g.teams[f.away];
  const mine = f.home === g.userTeamId || f.away === g.userTeamId;
  return (
    <tr className={`${mine ? "me" : ""} ${mine ? "click" : ""}`} onClick={() => mine && nav(`/match/${f.id}`)}>
      <td className="faint" style={{ fontSize: 12 }}>{fmtShort(f.date)}</td>
      <td className="right"><span className={f.result?.winner === h.id ? "" : f.result ? "muted" : ""}>{h.name}</span> <Crest team={h} size="sm" /></td>
      <td className="center mono" style={{ width: 60 }}>{f.result ? `${f.result.score[0]} - ${f.result.score[1]}` : `Bo${f.bestOf}`}</td>
      <td><Crest team={a} size="sm" /> <span className={f.result?.winner === a.id ? "" : f.result ? "muted" : ""}>{a.name}</span></td>
      <td className="faint" style={{ fontSize: 12 }}>{f.result?.maps.map((m) => `${m.map} ${m.score.join("-")}`).join(" · ")}</td>
    </tr>
  );
}

function BracketMatch({ f }: { f: Fixture }) {
  const g = useG();
  const nav = useNavigate();
  const mine = f.home === g.userTeamId || f.away === g.userTeamId;
  return (
    <div className={`bm ${mine ? "me click" : ""}`} onClick={() => mine && nav(`/match/${f.id}`)}>
      {[f.home, f.away].map((id, i) => {
        const t = g.teams[id];
        const lost = f.result && f.result.winner !== id;
        return (
          <div key={id} className={`row ${lost ? "muted" : ""}`} style={{ gap: 8 }}>
            <Crest team={t} size="sm" /><span className="grow" title={t.name} style={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: f.result && !lost ? 600 : undefined }}>{t.name}</span>
            <span className="faint" style={{ fontSize: 11 }}>{t.region !== g.region ? t.region.toUpperCase() : ""}</span>
            <span className="mono">{f.result ? f.result.score[i] : ""}</span>
          </div>
        );
      })}
      <div className="faint" style={{ fontSize: 11 }}>{fmtShort(f.date)}</div>
    </div>
  );
}

/** Elimination bracket by section (Upper / Middle / Lower / Grand Final), one column per round. */
function BracketView({ comp, nodes, base, title = true, minCol }: { comp: Competition; nodes: BNode[]; base?: string; title?: boolean; minCol?: number }) {
  const g = useG();
  const fx = compFixtures(g, comp.id);
  const groups = [...new Set(nodes.map((n) => n.group))];
  return (
    <div className="col" style={{ gap: 6 }}>
      {groups.map((grp) => {
        const ns = nodes.filter((n) => n.group === grp);
        const cols = [...new Set(ns.map((n) => n.label.split(" · ")[0]))];
        return (
          <div key={grp}>
            {title && <div className="faint" style={{ fontSize: 12, fontWeight: 700, padding: "8px 14px 0", textTransform: "uppercase", letterSpacing: ".06em" }}>{grp === "Grand Final" ? "Grand Final" : `${grp} bracket`}</div>}
            <div className="bracket" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(${minCol ?? (cols.length > 5 ? 158 : 190)}px, 1fr))` }}>
              {cols.map((col) => (
                <div key={col} className="col" style={{ gap: 8 }}>
                  <div className="faint" style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", borderBottom: "1px solid var(--line)", paddingBottom: 4 }}>{col.replace(/^(Upper|Middle|Lower|Grup [A-D]) /, "")}{ns.find((n) => n.label.startsWith(col))?.bo === 5 ? " · Bo5" : ns.find((n) => n.label.startsWith(col))?.bo === 1 ? " · Bo1" : " · Bo3"}</div>
                  <div className="col" style={{ gap: 10, flex: 1, justifyContent: "space-around" }}>
                  {ns.filter((n) => n.label.split(" · ")[0] === col).map((n) => {
                    const f = fx.find((x) => x.round === n.label);
                    return f ? <BracketMatch key={n.id} f={f} /> : <div key={n.id} className="bm faint" style={{ fontSize: 12 }}>Menunggu · {fmtShort(addDays(base ?? comp.start, n.day))}</div>;
                  })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AwardBadges({ comp }: { comp: Competition }) {
  const a = comp.awards;
  if (!a) return null;
  return (
    <>
      {a.mvp && <Link to={`/player/${a.mvp.id}`} className="badge">⭐ MVP: {a.mvp.name} ({a.mvp.rating.toFixed(2)})</Link>}
      {a.finalMvp && <Link to={`/player/${a.finalMvp.id}`} className="badge">MVP final: {a.finalMvp.name}</Link>}
    </>
  );
}

export function Competitions() {
  const g = useG();
  const nav = useNavigate();
  const { id } = useParams();
  const comp = g.comps.find((c) => c.id === id) ?? currentComp(g) ?? g.comps[0];
  const fx = compFixtures(g, comp.id);
  const po = fx.filter((f) => !f.group && !f.round.startsWith("Swiss"));
  const weeks = [...new Set(fx.filter((f) => f.group).map((f) => f.round.split("· ")[1]))];
  const cpTable = (comp.region ? Object.values(g.teams).filter((t) => !t.tier && t.region === comp.region) : leagueTeams(g)).sort((a, b) => b.champPoints - a.champPoints);
  const swiss = fx.filter((f) => f.round.startsWith("Swiss"));
  const rec = comp.swiss ? swissRecord(g, comp) : {};
  const rounds = (["Babak 16 besar", "Perempat final", "Semifinal", "Final"] as const).filter((r) => r !== "Babak 16 besar" || po.some((f) => f.round.startsWith(r)));
  return (
    <>
      <PageHead title={comp.name} sub={`${fmtDate(comp.start)} – ${fmtDate(comp.end)}${comp.host ? ` · ${comp.host.city}, ${COUNTRIES[comp.host.country]?.name ?? comp.host.country}` : ""} · ${comp.status === "done" ? "selesai" : comp.status === "running" ? "berjalan" : "akan datang"}`} right={
        <select value={comp.id} onChange={(e) => nav(`/competitions/${e.target.value}`)}>
          <optgroup label="Liga kamu dan event internasional">
            {g.comps.filter((c) => isMine(g, c)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </optgroup>
          {g.comps.some((c) => c.tier2 && c.region === g.region && !isMine(g, c)) && (
            <optgroup label={`Opens & sirkuit ${REGION_NAMES[g.region]}`}>
              {g.comps.filter((c) => c.tier2 && c.region === g.region && !isMine(g, c)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          )}
          {(["americas", "emea", "pacific", "china"] as const).filter((r) => r !== g.region && g.comps.some((c) => c.region === r && !c.tier2)).map((r) => (
            <optgroup key={r} label={`Liga ${REGION_NAMES[r]}`}>
              {g.comps.filter((c) => c.region === r && !c.tier2).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </select>
      } />
      {comp.tier2 ? (
        <Tier2View comp={comp} />
      ) : comp.format === "triple" ? (
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Triple elimination" tight right={<span className="faint" style={{ fontSize: 12 }}>Juara upper, middle, dan lower lolos ke Masters · kalah 3 kali gugur</span>}>
            <BracketView comp={comp} nodes={KICKOFF} />
            {comp.placings && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}>{Object.entries(comp.placings).slice(0, 3).map(([id, l]) => <span key={id} className="badge accent">{l}: {g.teams[id]?.name}</span>)}<AwardBadges comp={comp} /></div>}
          </Panel>
          <div className="grid g2">
            <Panel title="Unggulan" tight>
              <table className="t"><tbody>{(comp.seeds ?? []).map((id, i) => <tr key={id} className={id === g.userTeamId ? "me" : ""}><td className="faint">{i + 1}</td><td><TeamLink team={g.teams[id]} /></td><td className="faint" style={{ fontSize: 12 }}>{i < 4 ? "langsung ke perempat final upper" : ""}</td><td>{comp.placings?.[id] && <span className="badge">{comp.placings[id]}</span>}</td></tr>)}</tbody></table>
            </Panel>
            <Panel title="Hadiah & poin" tight>
              <table className="t"><tbody>
                {["Juara upper", "Juara middle", "Juara lower", "4", "5", "6"].map((l, i) => <tr key={i}><td>{l}</td><td className="num mono">{money(comp.prize?.[i] ?? 0)}</td><td className="num mono">{comp.champPoints?.[i] ?? 0} CP</td></tr>)}
              </tbody></table>
            </Panel>
          </div>
        </div>
      ) : comp.format === "cup" && !comp.pending ? (
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Double elimination" tight right={<span className="faint" style={{ fontSize: 12 }}>Kalah sekali turun ke lower bracket · kalah 2 kali gugur · {comp.id.includes("stage1") ? "3 teratas lolos ke Masters" : "2 finalis lolos ke Champions"}</span>}>
            <BracketView comp={comp} nodes={CUP12} />
            {comp.champion && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}><span className="badge accent">🏆 {g.teams[comp.champion].name}</span><AwardBadges comp={comp} /></div>}
          </Panel>
          <div className="grid g2">
            <Panel title="Unggulan" tight>
              <table className="t"><tbody>{(comp.seeds ?? []).map((id, i) => <tr key={id} className={id === g.userTeamId ? "me" : ""}><td className="faint">{i + 1}</td><td><TeamLink team={g.teams[id]} /></td><td className="faint" style={{ fontSize: 12 }}>{i < 4 ? "langsung ke perempat final upper" : i >= 8 ? "dari Open Playoffs" : ""}</td><td>{comp.placings?.[id] && <span className="badge">{comp.placings[id]}</span>}</td></tr>)}</tbody></table>
            </Panel>
            <div className="col" style={{ gap: 14 }}>
              <Panel title="Hadiah & poin" tight>
                <table className="t"><tbody>
                  {["Juara", "Runner-up", "3", "4", "5-6", "7-8", "9-12"].map((l, i) => { const k = [0, 1, 2, 3, 4, 6, 8][i]; return <tr key={l}><td>{l}</td><td className="num mono">{money(comp.prize?.[k] ?? 0)}</td><td className="num mono">{comp.champPoints?.[k] ?? 0} CP</td></tr>; })}
                </tbody></table>
              </Panel>
              <Panel title="Championship Points" tight>
                <table className="t"><tbody>
                  {cpTable.map((t, i) => <tr key={t.id} className={t.id === g.userTeamId ? "me" : ""}><td className="faint">{i + 1}</td><td><TeamLink team={t} short /></td><td className="num mono">{t.champPoints}</td></tr>)}
                </tbody></table>
              </Panel>
            </div>
          </div>
        </div>
      ) : comp.kind === "league" && comp.pending ? (
        <Panel title="Peserta belum ditentukan">
          <div className="muted" style={{ lineHeight: 1.6 }}>
            Delapan besar event sebelumnya langsung masuk. Empat kursi sisanya diperebutkan di Open Playoffs pada {fmtDate(cupDrawDate(comp))}: empat tim terbawah event sebelumnya melawan klub tier 2 terbaik.
            {comp.format === "cup" ? "Format: double elimination 12 tim, empat unggulan teratas (Championship Points) langsung ke perempat final upper. Bracket dibuat setelah Open Playoffs selesai." : "Grup dan jadwal diundi setelah Open Playoffs selesai."} <Link to="/challengers/opens">Lihat Opens →</Link>
          </div>
        </Panel>
      ) : comp.kind === "league" ? (
        <div className="col" style={{ gap: 14 }}>
          <div className="grid g2">
            {(["A", "B"] as const).map((grp) => (
              <Panel key={grp} title={`Grup ${grp}`} tight>
                <table className="t">
                  <thead><tr><th>#</th><th>Tim</th><th className="num">M</th><th className="num">K</th><th className="num">Map ±</th><th className="num">Round ±</th></tr></thead>
                  <tbody>
                    {standings(g, comp, grp).map((r, i) => (
                      <tr key={r.teamId} className={r.teamId === g.userTeamId ? "me" : ""}>
                        <td className={i < 2 ? "accent" : "faint"}>{i + 1}</td>
                        <td><TeamLink team={g.teams[r.teamId]} /></td>
                        <td className="num">{r.w}</td><td className="num">{r.l}</td>
                        <td className="num mono">{r.mw - r.ml > 0 ? "+" : ""}{r.mw - r.ml}</td>
                        <td className="num mono">{r.rw - r.rl > 0 ? "+" : ""}{r.rw - r.rl}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ))}
          </div>
          <div className="grid g-side">
            <Panel title="Jadwal & hasil" tight>
              <table className="t"><tbody>
                {weeks.map((w) => (
                  <Fragment key={w}>
                    <tr><td colSpan={5} style={{ background: "var(--panel-2)", fontWeight: 600 }}>{w}</td></tr>
                    {fx.filter((f) => f.round.endsWith(w)).map((f) => <FixtureRow key={f.id} f={f} />)}
                  </Fragment>
                ))}
              </tbody></table>
            </Panel>
            <div className="col" style={{ gap: 14 }}>
              <Panel title="Playoff" tight>
                {po.length === 0 ? <div className="empty">Dua teratas tiap grup lolos. Semifinal {fmtDate(comp.playoff!.sf)}, final {fmtDate(comp.playoff!.final)} (Bo5).</div> : (
                  <table className="t"><tbody>
                    {po.map((f) => <Fragment key={f.id}><tr><td colSpan={5} className="faint" style={{ fontSize: 12 }}>{f.round}</td></tr><FixtureRow f={f} /></Fragment>)}
                  </tbody></table>
                )}
                {comp.champion && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}><span className="badge accent">🏆 {g.teams[comp.champion].name}</span><AwardBadges comp={comp} /></div>}
              </Panel>
              <Panel title="Hadiah & poin" tight>
                <table className="t"><tbody>
                  {["Juara", "Runner-up", "Semifinal", "Semifinal"].map((l, i) => <tr key={i}><td>{l}</td><td className="num mono">{money(comp.prize?.[i] ?? 0)}</td><td className="num mono">{comp.champPoints?.[i] ?? 0} CP</td></tr>)}
                </tbody></table>
              </Panel>
              <Panel title="Championship Points" tight>
                <table className="t"><tbody>
                  {cpTable.map((t, i) => <tr key={t.id} className={t.id === g.userTeamId ? "me" : ""}><td className="faint">{i + 1}</td><td><TeamLink team={t} short /></td><td className="num mono">{t.champPoints}</td></tr>)}
                </tbody></table>
              </Panel>
            </div>
          </div>
        </div>
      ) : (
        <div className="col" style={{ gap: 14 }}>
          {comp.swiss && (
            <Panel title="Swiss stage" tight right={<span className="faint" style={{ fontSize: 12 }}>Bo3 · 2 menang lolos, 2 kalah gugur</span>}>
              <div className="grid g-side" style={{ alignItems: "start" }}>
                <table className="t"><thead><tr><th>Tim</th><th className="num">Rekor</th><th /></tr></thead><tbody>
                  {[...comp.swiss].sort((a, b) => (rec[b].w - rec[b].l) - (rec[a].w - rec[a].l)).map((id) => (
                    <tr key={id} className={id === g.userTeamId ? "me" : ""}><td><TeamLink team={g.teams[id]} /> <span className="faint" style={{ fontSize: 11 }}>{g.teams[id].region.toUpperCase()}</span></td>
                      <td className="num mono">{rec[id].w}-{rec[id].l}</td>
                      <td>{rec[id].w >= 2 ? <span className="badge accent">lolos</span> : rec[id].l >= 2 ? <span className="badge">gugur</span> : ""}</td></tr>
                  ))}
                </tbody></table>
                <div className="col" style={{ gap: 10, padding: 10 }}>
                  {[...new Set(swiss.map((f) => f.round.split(" · ")[0]))].map((r) => (
                    <div key={r} className="col" style={{ gap: 6 }}>
                      <div className="faint" style={{ fontSize: 12, fontWeight: 600 }}>{r}</div>
                      {swiss.filter((f) => f.round.startsWith(r + " ·")).map((f) => <BracketMatch key={f.id} f={f} />)}
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          )}
          {comp.gsl && (
            <div className="grid g2">
              {GSL_GROUPS.map((grp) => {
                const pl = gslPlacing(g, comp, grp);
                const wl = (id: string) => fx.filter((f) => f.result && f.round.startsWith(`Grup ${grp} `) && (f.home === id || f.away === id))
                  .reduce((a, f) => (f.result!.winner === id ? [a[0] + 1, a[1]] : [a[0], a[1] + 1]), [0, 0]);
                const order = pl ?? [...comp.gsl![grp]].sort((a, b) => { const x = wl(a), y = wl(b); return (y[0] - y[1]) - (x[0] - x[1]); });
                return (
                  <Panel key={grp} title={`Grup ${grp}`} tight right={<span className="faint" style={{ fontSize: 12 }}>GSL · Bo3 · dua teratas lolos</span>}>
                    <table className="t dense"><tbody>
                      {order.map((id, i) => (
                        <tr key={id} className={id === g.userTeamId ? "me" : ""}>
                          <td className={pl && i < 2 ? "accent" : "faint"}>{i + 1}</td>
                          <td><TeamLink team={g.teams[id]} /> <span className="faint" style={{ fontSize: 11 }}>{g.teams[id].region.toUpperCase()}</span></td>
                          <td className="num mono">{wl(id).join("-")}</td>
                          <td className="right">{pl ? (i < 2 ? <span className="badge accent">lolos</span> : <span className="badge">gugur</span>) : ""}</td>
                        </tr>
                      ))}
                    </tbody></table>
                    <BracketView comp={comp} nodes={gslNodes(grp)} title={false} minCol={150} />
                  </Panel>
                );
              })}
            </div>
          )}
          {comp.format === "double" ? (
            <Panel title="Playoff (double elimination)" tight right={<span className="faint" style={{ fontSize: 12 }}>Kalah sekali turun ke lower bracket · grand final Bo5</span>}>
              {!comp.seeds ? <div className="empty">{comp.gsl ? `Dua teratas tiap grup lolos. Playoff mulai ${fmtDate(comp.playoff!.qf!)}: juara grup lawan runner-up grup lain di upper bracket.` : comp.id.startsWith("champions") ? `Bracket dibuat saat event dimulai (${fmtDate(comp.start)}). 16 tim: empat dari tiap liga, dibagi ke empat grup GSL (satu tim per liga di tiap grup). Dua teratas tiap grup lolos ke playoff double elimination.` : comp.swiss ? "Juara tiap liga menunggu di perempat final upper, lawan empat tim yang lolos Swiss stage." : `Bracket dibuat saat event dimulai (${fmtDate(comp.start)}). 12 tim: tiga dari tiap liga. Juara liga langsung ke playoff, delapan lainnya main Swiss stage.`}</div> : <BracketView comp={comp} nodes={DOUBLE8} base={comp.playoff?.qf} />}
              {comp.champion && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}><span className="badge accent">🏆 {g.teams[comp.champion].name}</span><AwardBadges comp={comp} /></div>}
            </Panel>
          ) : (
          <Panel title="Playoff" tight>
            {po.length === 0 && comp.thirdParty && <InviteBox comp={comp} />}
            {po.length === 0 ? <div className="empty">{comp.thirdParty ? `Turnamen undangan offseason (single elimination). Undangan dikirim saat event dimulai (${fmtDate(comp.start)}).` : comp.swiss ? "Juara tiap liga menunggu di perempat final, lawan empat tim yang lolos Swiss stage." : `Bracket dibuat saat event dimulai (${fmtDate(comp.start)}). ${comp.id.startsWith("champions") ? "16 tim: empat dari tiap liga, sistem gugur." : "12 tim: tiga dari tiap liga. Juara liga langsung ke playoff, delapan lainnya main Swiss stage."}`}</div> : (
              <div className="bracket">
                {rounds.map((r) => (
                  <div key={r} className="col" style={{ gap: 10, justifyContent: "space-around" }}>
                    <div className="faint" style={{ fontSize: 12, fontWeight: 600 }}>{r}{r === "Final" ? " (Bo5)" : " (Bo3)"}</div>
                    {po.filter((f) => f.round.startsWith(r)).map((f) => <BracketMatch key={f.id} f={f} />)}
                    {po.filter((f) => f.round.startsWith(r)).length === 0 && <div className="faint" style={{ fontSize: 12 }}>Menunggu babak sebelumnya</div>}
                  </div>
                ))}
              </div>
            )}
            {comp.champion && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}><span className="badge accent">🏆 {g.teams[comp.champion].name}</span><AwardBadges comp={comp} /></div>}
          </Panel>
          )}
          <div className="grid g2">
            <Panel title="Peserta per liga" tight>
              {(["americas", "emea", "pacific", "china"] as const).filter((r) => r !== g.region && comp.qualifiedBy?.[r]?.length).map((r) => (
                <div key={r} className="list-item"><span className="faint" style={{ width: 80 }}>{REGION_NAMES[r]}</span>
                  <span className="grow">{comp.qualifiedBy![r]!.map((id) => g.teams[id].short).join(", ")}</span></div>
              ))}
              {comp.thirdParty && (comp.seeds ?? []).map((tid) => <div key={tid} className="list-item"><span className="faint" style={{ width: 80 }}>{REGION_NAMES[g.teams[tid].region]}</span><span className="grow">{g.teams[tid].name}</span></div>)}
              {!comp.thirdParty && <div className="faint" style={{ fontSize: 12, margin: "6px 0 2px" }}>Liga kamu</div>}
              {!comp.thirdParty && (comp.qualified ?? []).length === 0 && <div className="empty">Belum ditentukan. Lolos lewat {comp.id.startsWith("masters1") ? "Kickoff" : comp.id.startsWith("masters2") ? (g.ruleset === "2027" ? "Cup 1" : "Stage 1") : (g.ruleset === "2027" ? "Cup 2" : "Stage 2") + " dan Championship Points"}.</div>}
              {(comp.qualified ?? []).map((tid) => (
                <div key={tid} className="list-item"><TeamLink team={g.teams[tid]} /><span className="grow" />{comp.placings?.[tid] && <span className="badge accent">{comp.placings[tid]}</span>}</div>
              ))}
            </Panel>
            <Panel title="Hadiah & poin" tight>
              <table className="t"><tbody>
                {["Juara", "Runner-up", "3", "4", "5-6", "7-8"].map((l, i) => { const k = [0, 1, 2, 3, 4, 6][i]; return <tr key={l}><td>{l}</td><td className="num mono">{money(comp.prize?.[k] ?? 0)}</td><td className="num mono">{comp.champPoints?.[k] ?? 0} CP</td></tr>; })}
              </tbody></table>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

/** Ask a third-party organiser for a place (before the invitations go out). */
const T2_KIND = { oq: "Open Qualifier", pi: "Play-Ins", po: "Playoffs subregion", lcq: "Last Chance Qualifier", circuit: "Sirkuit tier 2", youth: "Youth & Campus" } as const;

function Tier2View({ comp }: { comp: Competition }) {
  const g = useG();
  const t2 = comp.tier2!;
  const se = comp.format === "se";
  const rule = se
    ? t2.kind === "pi" ? `Bo3 sistem gugur, ${comp.advance ?? 8} tim lolos ke Playoffs ${t2.pool}.` : `Bo1 sistem gugur, ${comp.advance ?? 8} tim terakhir yang bertahan lolos ke tahap berikutnya.`
    : comp.format === "qp8"
      ? "Double elimination 8 tim: unggulan 1-4 mulai di upper bracket, 5-8 di lower bracket (sekali kalah gugur). Bo3, lower final dan grand final Bo5."
      : comp.format === "de16"
        ? "Babak 16 besar Bo3 sistem gugur, lalu 8 tim double elimination. Final Bo5."
        : "Double elimination 8 tim. Kalah sekali turun ke lower bracket, kalah dua kali gugur. Grand final Bo5.";
  const labels = se ? [] : ["Juara", "Runner-up", "3", "4", "5-6", "7-8", "9-16"];
  const idx = [0, 1, 2, 3, 4, 6, 8];
  return (
    <div className="col" style={{ gap: 14 }}>
      <Panel title={T2_KIND[t2.kind]} tight right={<span className="faint" style={{ fontSize: 12 }}>{rule}</span>}>
        <div style={{ overflowX: "auto" }}><BracketView comp={comp} nodes={tier2Nodes(comp)} minCol={se ? 150 : undefined} /></div>
        {comp.champion && <div className="panel-b row" style={{ flexWrap: "wrap", gap: 6 }}><span className="badge accent">🏆 {g.teams[comp.champion]?.name}</span></div>}
      </Panel>
      <div className="grid g2">
        <Panel title={`Peserta (${comp.seeds?.length ?? 0})`} tight>
          <table className="t"><tbody>{(comp.seeds ?? []).map((id, i) => <tr key={id} className={id === g.userTeamId ? "me" : ""}><td className="faint">{i + 1}</td><td>{g.teams[id] ? <TeamLink team={g.teams[id]} /> : id}</td><td className="faint" style={{ fontSize: 12 }}>{comp.format === "qp8" ? (i < 4 ? "mulai di upper" : "mulai di lower") : ""}</td><td>{comp.placings?.[id] && <span className="badge">{comp.placings[id]}</span>}</td></tr>)}</tbody></table>
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          {labels.length > 0 && (
            <Panel title="Hadiah" tight>
              <table className="t"><tbody>
                {labels.map((l, i) => <tr key={l}><td>{l}</td><td className="num mono">{money(comp.prize?.[idx[i]] ?? 0)}</td></tr>)}
              </tbody></table>
            </Panel>
          )}
          <Panel title="Tiket">
            <div className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
              {t2.kind === "oq" ? "Yang bertahan sampai akhir lolos ke Play-Ins (sebelum Cup) atau langsung ke Playoffs subregion (sebelum Kickoff)." : t2.kind === "pi" ? "Pemenang lolos ke Playoffs subregion, bergabung dengan tim yang lolos ke Masters." : t2.kind === "po" ? `${t2.slots ?? 1} teratas lolos ke ${t2.cycle === "kickoff" ? "Kickoff" : t2.cycle === "cup1" ? "Cup 1" : "Cup 2"}. Di beberapa subregion, peringkat berikutnya ke Last Chance Qualifier.` : t2.kind === "lcq" ? "Juara merebut kursi terakhir ke event VCT berikutnya." : "Turnamen pihak ketiga: hadiah uang, reputasi, dan jam terbang. Tidak memberi tiket VCT."}
              {" "}<Link to="/challengers">Lihat semua Opens →</Link>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function InviteBox({ comp }: { comp: Competition }) {
  const g = useG();
  const act = useGame((x) => x.act);
  const toast = useGame((x) => x.setToast);
  const st = inviteStatus(g, comp);
  const mine = comp.requested?.includes(g.userTeamId);
  return (
    <div className="panel-b row between" style={{ gap: 12 }}>
      <div className="muted" style={{ fontSize: 12 }}>{mine ? "Tim kamu sudah dapat tempat di turnamen ini." : st.can
        ? "Organiser mengundang nama besar dulu. Kamu bisa minta tempat: diterima atau tidak tergantung reputasi klub dan regionnya. Hadiah, reputasi dan fans buat pemenang; matchnya kamu mainkan sendiri."
        : st.why}</div>
      {!mine && <button className="btn sm primary" disabled={!st.can || !!g.unemployed}
        onClick={() => { let msg = ""; act((d, rng) => { msg = requestInvite(d, rng, d.comps.find((x) => x.id === comp.id)!).text; }, { save: true }); toast(msg); }}>Minta undangan</button>}
    </div>
  );
}
