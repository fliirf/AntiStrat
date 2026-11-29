import { leagueTeams } from "../game/world";
import { fmtDate } from "../game/dates";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import { useG } from "../game/store";
import { Bar, Crest, PageHead, Panel, Stat } from "../components/ui";

export function Club() {
  const g = useG();
  const team = g.teams[g.userTeamId];
  const ranked = leagueTeams(g).sort((a, b) => b.reputation - a.reputation);
  const titles = g.comps.filter((c) => c.champion === team.id);
  return (
    <>
      <PageHead title={<span className="row" style={{ gap: 12 }}><Crest team={team} size="lg" />{team.name}</span>} sub={`Tim partner VCT ${REGION_NAMES[team.region]} · manajer ${g.manager.name} (${COUNTRIES[g.manager.nationality]?.name}) sejak ${fmtDate(g.manager.joined)}`} />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Reputasi" v={team.reputation.toLocaleString("id-ID")} d={`Peringkat ${ranked.indexOf(team) + 1} dari ${ranked.length} di liga`} />
        <Stat k="Fans" v={team.fans.toLocaleString("id-ID")} />
        <Stat k="Fasilitas" v={`${"■".repeat(team.facilities)}${"□".repeat(5 - team.facilities)}`} d="Gaming house, PC, bootcamp" />
        <Stat k="Gelar musim ini" v={titles.length} d={titles.map((c) => c.short).join(", ") || "–"} />
      </div>
      <div className="grid g2">
        <Panel title="Owner vision" right={<span className="badge">{g.owner.personality}</span>}>
          <div className="col" style={{ gap: 10 }}>
            <div className="row"><span className="muted" style={{ width: 150 }}>Kepercayaan owner</span><div className="grow"><Bar v={g.owner.trust} color={g.owner.trust < 30 ? "var(--bad)" : g.owner.trust < 50 ? "var(--warn)" : "var(--good)"} /></div><span className="mono">{g.owner.trust}</span></div>
            {g.owner.trust < 30 && <div className="note bad">Posisi kamu terancam. Di bawah 20 di akhir musim, owner akan memberhentikan kamu.</div>}
            {g.owner.targets.map((t) => (
              <div key={t.key + t.label} className="list-item" style={{ padding: "8px 0" }}>
                <span className={`badge ${t.level === "wajib" ? "bad" : t.level === "diharapkan" ? "warn" : "info"}`}>{t.level}</span>
                <span className="grow">{t.label}</span>
                <span className={`badge ${t.status === "tercapai" ? "good" : t.status === "gagal" ? "bad" : ""}`}>{t.status}</span>
              </div>
            ))}
            <div className="faint" style={{ fontSize: 12 }}>Sukses menaikkan ekspektasi: setelah musim bagus, target musim depan naik.</div>
          </div>
        </Panel>
        <Panel title="Reputasi liga" tight>
          {ranked.map((t, i) => (
            <div key={t.id} className="list-item" style={t.id === team.id ? { background: "var(--accent-soft)" } : undefined}>
              <span className="faint mono" style={{ width: 20 }}>{i + 1}</span><Crest team={t} size="sm" /><span className="grow">{t.name}</span>
              <span className="mono faint" style={{ fontSize: 12 }}>{money(t.balance)}</span>
              <span className="mono" style={{ width: 54, textAlign: "right" }}>{t.reputation}</span>
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}
