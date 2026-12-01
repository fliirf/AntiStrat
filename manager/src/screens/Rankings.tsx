import { useState } from "react";
import { REGION_NAMES } from "../game/data/countries";
import { fmtShort } from "../game/dates";
import { ensureGpr, gprRanking, snapRanks } from "../game/gpr";
import { useG } from "../game/store";
import type { GameState, RegionId } from "../game/types";
import { PageHead, Panel, TeamLink } from "../components/ui";
import { PreviewPanel } from "../components/Preview";

const REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];

function record(g: GameState, id: string) {
  let w = 0, l = 0;
  for (const f of g.fixtures) if (f.result && (f.home === id || f.away === id)) { if (f.result.winner === id) w++; else l++; }
  return `${w}-${l}`;
}

/** Rank history of one team as a small line (rank 1 at the top). */
function RankLine({ ranks, n }: { ranks: (number | undefined)[]; n: number }) {
  const W = 320, H = 90, pad = 6;
  const pts = ranks.map((r, i) => (r ? [pad + (i * (W - 2 * pad)) / Math.max(1, ranks.length - 1), pad + ((r - 1) * (H - 2 * pad)) / Math.max(1, n - 1)] : null));
  const d = pts.filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p![0].toFixed(1)},${p![1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: H }} role="img" aria-label="Riwayat peringkat">
      <line x1={pad} x2={W - pad} y1={pad} y2={pad} stroke="currentColor" opacity={0.15} />
      <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="currentColor" opacity={0.15} />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} />
    </svg>
  );
}

export function Rankings() {
  const g = useG();
  const [region, setRegion] = useState<RegionId | "all">("all");
  const s = ensureGpr(g);
  const all = gprRanking(g);
  const rows = all.map((r, i) => ({ ...r, rank: i + 1 })).filter((r) => region === "all" || r.team.region === region);
  const snaps = s.snaps;
  const prev = snaps.length >= 2 ? snapRanks(snaps[Math.max(0, snaps.length - 5)]) : {};
  const regions = [...REGIONS].sort((a, b) => s.region[b] - s.region[a]);
  const mine = g.teams[g.userTeamId];
  const myHist = snaps.map((sn) => snapRanks(sn)[g.userTeamId]);
  return (
    <>
      <PageHead title="Global Power Ranking" sub="Peringkat dunia tim VCT. Poin = 80% Elo tim + 20% Elo region. Hasil di Masters dan Champions (terutama playoff) paling berat, menang telak dan menang lawan kuat dapat poin lebih, hasil lama perlahan memudar. Tidak memengaruhi kualifikasi."
        right={<select value={region} onChange={(e) => setRegion(e.target.value as RegionId | "all")}>
          <option value="all">Semua region</option>
          {REGIONS.map((r) => <option key={r} value={r}>{REGION_NAMES[r]}</option>)}
        </select>} />
      <div className="grid g-side">
        <Panel title={`Peringkat ${fmtShort(g.date)}`} tight right={<span className="faint" style={{ fontSize: 12 }}>Perubahan dibanding 4 pekan lalu</span>}>
          <table className="t">
            <thead><tr><th>#</th><th></th><th>Tim</th><th>Region</th><th className="num">Poin</th><th className="num">Hasil terakhir</th><th className="num">M-K musim ini</th></tr></thead>
            <tbody>
              {rows.map(({ team, pts, rank }) => {
                const was = prev[team.id];
                const mv = was ? was - rank : 0;
                const last = s.last?.[team.id];
                return (
                  <tr key={team.id} className={team.id === g.userTeamId ? "me" : ""}>
                    <td className="mono">{rank}</td>
                    <td className="mono" style={{ fontSize: 12, color: mv > 0 ? "var(--good)" : mv < 0 ? "var(--bad)" : undefined }}>{mv > 0 ? `▲${mv}` : mv < 0 ? `▼${-mv}` : "–"}</td>
                    <td><TeamLink team={team} /></td>
                    <td className="faint">{REGION_NAMES[team.region]}</td>
                    <td className="num mono">{pts.toFixed(1)}</td>
                    <td className="num mono faint" style={{ fontSize: 12 }}>{last ? `${last.delta > 0 ? "+" : ""}${last.delta.toFixed(1)} vs ${g.teams[last.vs]?.short ?? "?"}` : "-"}</td>
                    <td className="num mono">{record(g, team.id)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <PreviewPanel />
          <Panel title="Kekuatan region" tight>
            <table className="t"><tbody>
              {regions.map((r, i) => <tr key={r}><td className="faint">{i + 1}</td><td>{REGION_NAMES[r]}</td><td className="num mono">{s.region[r].toFixed(1)}</td></tr>)}
            </tbody></table>
            <div className="muted" style={{ fontSize: 12, padding: "8px 12px" }}>Elo region hanya bergerak lewat pertandingan internasional antar-region, lalu menyumbang 20% poin setiap tim di region itu.</div>
          </Panel>
          {mine && !mine.tier && (
            <Panel title={`Riwayat ${mine.short}`}>
              {myHist.filter(Boolean).length > 1 ? <RankLine ranks={myHist} n={all.length} /> : <div className="empty">Riwayat mingguan mulai tercatat.</div>}
              <div className="faint" style={{ fontSize: 12 }}>Sekarang #{all.findIndex((r) => r.team.id === g.userTeamId) + 1} dari {all.length}. Terbaik: #{Math.min(...myHist.filter((x): x is number => !!x), 99)}.</div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
