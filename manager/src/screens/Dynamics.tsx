import { Fragment } from "react";
import { Link } from "react-router-dom";
import { LANG_NAMES } from "../game/data/countries";
import { personality, ROLE_LABEL } from "../game/player";
import { teamChemistry } from "../game/sim";
import { useG } from "../game/store";
import { pairKey } from "../game/world";
import { Meter, PageHead, Panel, Stat } from "../components/ui";
import { PromiseList } from "../components/Promises";
import { LeadershipPanel } from "../components/Leadership";
import { captainOf, iglOf, influence as infl } from "../game/leadership";

function chemColor(v: number) {
  const t = Math.max(0, Math.min(1, (v - 20) / 70));
  return `hsla(${Math.round(t * 165)}, 65%, 48%, ${0.25 + t * 0.45})`;
}

export function Dynamics() {
  const g = useG();
  const team = g.teams[g.userTeamId];
  const ps = team.playerIds.map((id) => g.players[id]);
  const influence = (id: string) => infl(g, g.players[id]);
  const iglP = iglOf(g, team), capP = captainOf(g, team);
  const hier = [...ps].sort((a, b) => influence(b.id) - influence(a.id));
  const core = hier.slice(0, 2);
  const igl = ps.find((p) => p.primaryRole === "igl" && team.starters.includes(p.id));
  const langs = new Map<string, number>();
  for (const p of ps) for (const l of p.languages) langs.set(l, (langs.get(l) ?? 0) + 1);
  const roleCount = new Map<string, number>();
  for (const id of team.starters) { const r = g.players[id].primaryRole; roleCount.set(r, (roleCount.get(r) ?? 0) + 1); }
  const conflicts = [...roleCount.entries()].filter(([r, n]) => n > 1 && r !== "flex" && r !== "support");
  return (
    <>
      <PageHead title="Dynamics" sub="Morale, chemistry per pasangan, hierarki, dan bahasa tim" />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Chemistry starter" v={Math.round(teamChemistry(g, team.starters))} d="Reset ke 30 tiap pemain baru masuk" />
        <Stat k="Morale rata-rata" v={Math.round(ps.reduce((s, p) => s + p.morale, 0) / ps.length)} />
        <Stat k="IGL" v={igl ? igl.handle : "–"} d={igl ? `Leadership ${Math.round(igl.attrs.leadership)}` : "Tidak ada IGL di starter"} />
        <Stat k="Bahasa bersama" v={[...langs.entries()].filter(([, n]) => n === ps.length).map(([l]) => LANG_NAMES[l] ?? l).join(", ") || "Tidak ada"} />
      </div>
      <div className="grid g-side">
        <Panel title="Chemistry per pasangan">
          <div className="table-wrap">
            <div className="heat" style={{ gridTemplateColumns: `90px repeat(${ps.length}, minmax(40px, 1fr))` }}>
              <div />
              {ps.map((p) => <div key={p.id} className="center faint ellipsis" style={{ fontSize: 11 }}>{p.handle}</div>)}
              {ps.map((a) => (
                <Fragment key={a.id}>
                  <div className="ellipsis" style={{ alignSelf: "center", fontWeight: 600 }}>{a.handle}</div>
                  {ps.map((b) => {
                    if (a.id === b.id) return <div key={a.id + b.id} className="c" style={{ background: "var(--panel-2)" }} />;
                    const v = g.chemistry[pairKey(a.id, b.id)] ?? 30;
                    return <div key={a.id + b.id} className="c" style={{ background: chemColor(v) }} title={`${a.handle} + ${b.handle}: ${Math.round(v)}`}>{Math.round(v)}</div>;
                  })}
                </Fragment>
              ))}
            </div>
          </div>
          <div className="faint" style={{ fontSize: 12, marginTop: 10 }}>Naik dari scrim dan match bersama; lebih lambat bila tidak berbagi bahasa. Chemistry 80 vs 30 kira-kira setara +3 CA per pemain.</div>
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <LeadershipPanel />
          <PromiseList />
          <Panel title="Hierarki" tight>
            {hier.map((p, i) => (
              <div key={p.id} className="list-item">
                <span className="faint mono">{i + 1}</span>
                <Link to={`/player/${p.id}`} className="grow"><b>{p.handle}</b> <span className="faint" style={{ fontSize: 12 }}>{ROLE_LABEL[p.primaryRole]} · {personality(p)}</span></Link>
                {capP?.id === p.id && <span className="badge good" title="Kapten">C</span>}
                {iglP?.id === p.id && <span className="badge" title="In-game leader">IGL</span>}
                {core.includes(p) && <span className="badge accent">Lingkaran inti</span>}
                <Meter v={p.morale} width={50} />
              </div>
            ))}
          </Panel>
          {conflicts.length > 0 && <div className="note warn">Konflik peran: {conflicts.map(([r, n]) => `${n} ${ROLE_LABEL[r as keyof typeof ROLE_LABEL]}`).join(", ")} di starter. Pemain dengan peran tumpang tindih bisa kehilangan morale.</div>}
          <Panel title="Bahasa">
            <div className="col" style={{ gap: 4 }}>
              {[...langs.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => <div key={l} className="row between"><span>{LANG_NAMES[l] ?? l}</span><span className="mono faint">{n}/{ps.length}</span></div>)}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
