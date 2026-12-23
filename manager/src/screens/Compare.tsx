import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ageOn, fmtDate } from "../game/dates";
import { MAP_NAMES, MAP_POOL } from "../game/data/agents";
import { money } from "../game/format";
import { ATTR_HELP, ATTR_LABEL, attrRange, CLASS_LABEL, computeCA, knowledgeOf, marketValue, paEstimate, ROLE_LABEL, stars } from "../game/player";
import { useG } from "../game/store";
import { ATTR_GROUPS, type AttrKey, type Player } from "../game/types";
import { Attr, Crest, PageHead, Panel, Stars } from "../components/ui";

function Picker({ value, onPick }: { value?: Player; onPick: (id: string) => void }) {
  const g = useG();
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s.length < 2 ? [] : Object.values(g.players).filter((p) => p.handle.toLowerCase().includes(s)).slice(0, 8);
  }, [q, g]);
  return (
    <div className="col" style={{ gap: 4, position: "relative" }}>
      <input placeholder={value ? `Ganti ${value.handle}…` : "Cari pemain…"} value={q} onChange={(e) => setQ(e.target.value)} />
      {hits.length > 0 && <div className="gsearch-pop">{hits.map((p) => (
        <button key={p.id} className="gsearch-item" onClick={() => { onPick(p.id); setQ(""); }}><b>{p.handle}</b><span className="faint" style={{ fontSize: 13 }}>{p.teamId ? g.teams[p.teamId]?.short : p.club}</span></button>
      ))}</div>}
    </div>
  );
}

/** Two players side by side: attributes (ranges where scouting is thin), roles, maps, money. */
export function Compare() {
  const g = useG();
  const [sp, setSp] = useSearchParams();
  const a = g.players[sp.get("a") ?? ""], b = g.players[sp.get("b") ?? ""];
  const set = (k: "a" | "b", id: string) => { const n = new URLSearchParams(sp); n.set(k, id); setSp(n, { replace: true }); };
  const ps = [a, b] as (Player | undefined)[];
  const known = (p: Player) => p.teamId === g.userTeamId ? 100 : knowledgeOf(g, p);
  const val = (p: Player, k: AttrKey) => (known(p) >= 80 ? p.attrs[k] : (attrRange(p.attrs[k], known(p), p.id + k)[0] + attrRange(p.attrs[k], known(p), p.id + k)[1]) / 2);
  const cell = (p: Player | undefined, k: AttrKey, other: Player | undefined) => {
    if (!p) return <td />;
    const v = val(p, k), o = other ? val(other, k) : v;
    return <td className={`num ${v - o >= 1.5 ? "good" : v - o <= -1.5 ? "bad" : ""}`}><Attr v={p.attrs[k]} range={known(p) >= 80 ? undefined : attrRange(p.attrs[k], known(p), p.id + k)} /></td>;
  };
  return (
    <>
      <PageHead title="Bandingkan pemain" sub="Atribut pemain yang belum banyak di-scout tampil sebagai rentang. Hijau = jelas lebih baik." />
      <div className="grid g2" style={{ marginBottom: 14 }}>
        {ps.map((p, i) => (
          <Panel key={i}>
            <Picker value={p} onPick={(id) => set(i ? "b" : "a", id)} />
            {!p && (
              <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
                <span className="faint">{i && g.shortlist.length ? "Dari shortlist" : "Dari timmu"}</span>
                {(i && g.shortlist.length ? g.shortlist : g.teams[g.userTeamId].playerIds).filter((id) => g.players[id] && id !== ps[1 - i]?.id).slice(0, 8).map((id) => <button key={id} className="btn sm" onClick={() => set(i ? "b" : "a", id)}>{g.players[id].handle}</button>)}
              </div>
            )}
            {p && (
              <div className="row" style={{ gap: 10, marginTop: 10 }}>
                {p.teamId && <Crest team={g.teams[p.teamId]} />}
                <div className="col" style={{ gap: 2 }}>
                  <Link to={`/player/${p.id}`}><b style={{ fontSize: 16 }}>{p.handle}</b></Link>
                  <span className="muted" style={{ fontSize: 13 }}>{ageOn(p.birth, g.date)} th · {CLASS_LABEL[p.cls]} · {ROLE_LABEL[p.primaryRole]} · {p.teamId ? g.teams[p.teamId].name : p.club}</span>
                  <span className="row" style={{ gap: 12, fontSize: 13 }}>
                    <span>Kemampuan {known(p) >= 60 ? <Stars n={stars(computeCA(p))} /> : <Stars n={0} range={[Math.max(0.5, stars(computeCA(p)) - 1), Math.min(5, stars(computeCA(p)) + 0.5)]} />}</span>
                    <span>Potensi <Stars n={0} range={paEstimate(p, known(p) * 0.8)} /></span>
                  </span>
                  <span className="faint" style={{ fontSize: 13 }}>Nilai {money(marketValue(p, g.date))} · gaji {money(p.contract?.wage ?? 0)}/thn{p.contract ? ` · kontrak sampai ${fmtDate(p.contract.end)}` : ""}</span>
                </div>
              </div>
            )}
          </Panel>
        ))}
      </div>
      {a && b && (
        <div className="grid g2">
          <Panel title="Atribut" tight>
            <table className="t">
              <thead><tr><th /><th className="num">{a.handle}</th><th className="num">{b.handle}</th></tr></thead>
              <tbody>
                {Object.entries(ATTR_GROUPS).map(([gname, keys]) => (
                  <Fragment key={gname}>
                    <tr><td colSpan={3} style={{ background: "var(--panel-2)", fontWeight: 600 }}>{gname}</td></tr>
                    {(keys as readonly AttrKey[]).map((k) => (
                      <tr key={k}><td className="muted" title={ATTR_HELP[k]}>{ATTR_LABEL[k]}</td>{cell(a, k, b)}{cell(b, k, a)}</tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Panel>
          <div className="col" style={{ gap: 14 }}>
            <Panel title="Peran" tight>
              <table className="t"><tbody>
                {(Object.keys(a.roles) as (keyof typeof a.roles)[]).map((r) => (
                  <tr key={r}><td className="muted">{ROLE_LABEL[r]}</td><td className="num"><Attr v={a.roles[r]} /></td><td className="num"><Attr v={b.roles[r]} /></td></tr>
                ))}
              </tbody></table>
            </Panel>
            <Panel title="Kemahiran map" tight>
              <table className="t"><tbody>
                {MAP_POOL.map((m) => <tr key={m}><td className="muted">{MAP_NAMES[m]}</td><td className="num"><Attr v={a.maps[m] ?? 8} /></td><td className="num"><Attr v={b.maps[m] ?? 8} /></td></tr>)}
              </tbody></table>
            </Panel>
            <Panel title={`Statistik musim ${g.season}`} tight>
              <table className="t"><tbody>
                {([["Map", (p: Player) => p.stats.maps], ["K/D", (p: Player) => (p.stats.k / Math.max(1, p.stats.d)).toFixed(2)], ["KPR", (p: Player) => (p.stats.k / Math.max(1, p.stats.rounds)).toFixed(2)],
                  ["First kill", (p: Player) => p.stats.fk], ["Clutch", (p: Player) => p.stats.clutchWon]] as [string, (p: Player) => string | number][]).map(([l, f]) => (
                  <tr key={l}><td className="muted">{l}</td><td className="num mono">{f(a)}</td><td className="num mono">{f(b)}</td></tr>
                ))}
              </tbody></table>
            </Panel>
          </div>
        </div>
      )}
      {(!a || !b) && <div className="empty">Pilih dua pemain. Kamu juga bisa membuka profil pemain lalu tekan "Bandingkan".</div>}
    </>
  );
}
