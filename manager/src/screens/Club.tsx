import { Link } from "react-router-dom";
import { leagueTeams } from "../game/world";
import { trustBaseline, trustLog } from "../game/owner";
import { fmtDate } from "../game/dates";
import { COUNTRIES, REGION_NAMES } from "../game/data/countries";
import { money } from "../game/format";
import { useG, useGame } from "../game/store";
import { askBoard, BOARD_ASKS, boardCooldown, fanLabel, fanMerchMul, fanMood } from "../game/board";
import { Bar, Crest, PageHead, Panel, Stat } from "../components/ui";

export function Club() {
  const g = useG();
  const act = useGame((s) => s.act);
  const toast = useGame((s) => s.setToast);
  const team = g.teams[g.userTeamId];
  const mood = g.board?.fanMood ?? 60;
  const ranked = leagueTeams(g).sort((a, b) => b.reputation - a.reputation);
  const titles = g.comps.filter((c) => c.champion === team.id);
  return (
    <>
      <PageHead title={<span className="row" style={{ gap: 12 }}><Crest team={team} size="lg" />{team.name}</span>} sub={`Tim partner VCT ${REGION_NAMES[team.region]} · manajer ${g.manager.name} (${COUNTRIES[g.manager.nationality]?.name}) sejak ${fmtDate(g.manager.joined)}`} />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Reputasi" v={team.reputation.toLocaleString("id-ID")} d={`Peringkat ${ranked.indexOf(team) + 1} dari ${ranked.length} di liga`} />
        <Stat k="Fans" v={team.fans.toLocaleString("id-ID")} d={`Mood: ${fanLabel(mood)} (${Math.round(mood)}) · merch ×${fanMerchMul(mood).toFixed(2)}`} />
        <Stat k="Fasilitas" v={`${"■".repeat(team.facilities)}${"□".repeat(5 - team.facilities)}`} d={<Link to="/facilities">Lihat dan bangun fasilitas</Link>} />
        <Stat k="Gelar musim ini" v={titles.length} d={titles.map((c) => c.short).join(", ") || "–"} />
      </div>
      <div className="grid g2">
        <Panel title="Owner vision" right={<span className="badge">{g.owner.personality}</span>}>
          <div className="col" style={{ gap: 10 }}>
            <div className="row"><span className="muted" style={{ width: 150 }}>Kepercayaan owner</span><div className="grow"><Bar v={g.owner.trust} color={g.owner.trust < 30 ? "var(--bad)" : g.owner.trust < 50 ? "var(--warn)" : "var(--good)"} /></div><span className="mono">{Math.round(g.owner.trust)}</span></div>
            {(() => {
              const base = Math.round(trustBaseline(g)), now = Math.round(g.owner.trust);
              return <div className="faint" style={{ fontSize: 13 }}>Penilaian owner saat ini: <b>{base}</b>. {base > now + 1 ? "Kepercayaan akan naik pelan tiap bulan ke arah sana." : base < now - 1 ? "Kepercayaan akan turun pelan tiap bulan ke arah sana." : "Kepercayaan stabil."} Dihitung dari target, hasil dibanding kekuatan lawan, mood fans, saldo dan gelar.</div>;
            })()}
            {trustLog(g).length > 0 && (
              <details>
                <summary className="muted" style={{ cursor: "pointer", fontSize: 13 }}>Kenapa kepercayaan berubah</summary>
                <div className="col" style={{ gap: 2, marginTop: 6 }}>
                  {trustLog(g).slice(0, 15).map((e, i) => (
                    <div key={i} className="row" style={{ fontSize: 13 }}>
                      <span className="faint mono" style={{ width: 86 }}>{e.date}</span>
                      <span className="grow">{e.why}</span>
                      <span className={`mono ${e.d > 0 ? "good" : "bad"}`}>{e.d > 0 ? "+" : ""}{e.d.toFixed(1)}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
            {g.owner.trust < 30 && <div className="note bad">Posisi kamu terancam. Di bawah 20 di akhir musim, owner akan memberhentikan kamu.</div>}
            {g.owner.targets.map((t) => (
              <div key={t.key + t.label} className="list-item" style={{ padding: "8px 0" }}>
                <span className={`badge ${t.level === "wajib" ? "bad" : t.level === "diharapkan" ? "warn" : "info"}`}>{t.level}</span>
                <span className="grow">{t.label}</span>
                <span className={`badge ${t.status === "tercapai" ? "good" : t.status === "gagal" ? "bad" : ""}`}>{t.status}</span>
              </div>
            ))}
            <div className="faint" style={{ fontSize: 13 }}>Sukses menaikkan ekspektasi: setelah musim bagus, target musim depan naik.</div>
          </div>
        </Panel>
        <Panel title="Permintaan ke owner" right={<span className="faint" style={{ fontSize: 13 }}>Peluang tergantung kepercayaan, hasil terakhir, mood fans dan watak owner</span>}>
          <div className="col" style={{ gap: 10 }}>
            {BOARD_ASKS.map((b) => {
              const cd = boardCooldown(g, b.key);
              const maxed = (b.key === "downsize" && team.facilities <= 1);
              return (
                <div key={b.key} className="row between" style={{ gap: 12 }}>
                  <div><b>{b.label}</b><div className="muted" style={{ fontSize: 13 }}>{b.help}</div></div>
                  <button className="btn sm" disabled={!!cd || maxed || !!g.unemployed} title={cd ? `Bisa diminta lagi ${fmtDate(cd)}` : undefined}
                    onClick={() => { let msg = ""; act((d, rng) => { msg = askBoard(d, rng, b.key).text; }, { save: true }); toast(msg); }}>
                    {cd ? `Lagi ${fmtDate(cd)}` : maxed ? (b.key === "downsize" ? "Minimal" : "Maksimal") : b.key === "downsize" || b.key === "wagecut" ? "Lakukan" : "Minta"}
                  </button>
                </div>
              );
            })}
            <div className="faint" style={{ fontSize: 13 }}>Setiap permintaan yang ditolak menurunkan kepercayaan owner sedikit. Mood fans sekarang {fanLabel(fanMood(g))}.</div>
          </div>
        </Panel>
        <Panel title="Reputasi liga" tight>
          {ranked.map((t, i) => (
            <div key={t.id} className="list-item" style={t.id === team.id ? { background: "var(--accent-soft)" } : undefined}>
              <span className="faint mono" style={{ width: 20 }}>{i + 1}</span><Crest team={t} size="sm" /><span className="grow">{t.name}</span>
              <span className="mono faint" style={{ fontSize: 13 }}>{money(t.balance)}</span>
              <span className="mono" style={{ width: 54, textAlign: "right" }}>{t.reputation}</span>
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}
