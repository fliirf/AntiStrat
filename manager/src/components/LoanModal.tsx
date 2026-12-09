import { money } from "../game/format";
import { computeCA } from "../game/player";
import { loanBlock, loanFee, loanIn, loanOut, loanTargets } from "../game/loans";
import { useG, useGame } from "../game/store";
import type { Player } from "../game/types";
import { Crest, Modal } from "./ui";

/** Loan a player out to a league club, or borrow a bench player from one, until the end of the season. */
export function LoanModal({ p, onClose }: { p: Player; onClose: () => void }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const toast = useGame((s) => s.setToast);
  const out = p.teamId === g.userTeamId || (p.academyOf === g.userTeamId && !p.loan);
  const block = loanBlock(g, p, out ? "out" : "in");
  const targets = out ? loanTargets(g, p) : [];
  const fee = loanFee(g, p);
  return (
    <Modal title={out ? `Pinjamkan ${p.handle}` : `Pinjam ${p.handle}`} onClose={onClose}>
      <div className="col" style={{ gap: 10 }}>
        <div className="muted" style={{ fontSize: 13 }}>
          {out ? "Pemain pindah sampai 30 Oktober. Kontrak tetap milik kita, klub peminjam menanggung gaji. Pemain yang jadi starter di sana dapat menit bermain dan berkembang."
            : `Sampai 30 Oktober. Biaya pinjaman ${money(fee)}, gaji ${money(p.contract?.wage ?? 0)}/tahun ditanggung kita. Pemain kembali ke ${g.teams[p.teamId!]?.name} setelahnya.`}
        </div>
        {block && <div className="note bad">{block}</div>}
        {!block && out && (targets.length === 0 ? <div className="empty">Tidak ada klub yang tertarik meminjam {p.handle} sekarang.</div> : (
          <table className="t"><tbody>
            {targets.slice(0, 6).map(({ t, starts, weakest }) => (
              <tr key={t.id}>
                <td><Crest team={t} size="sm" /> {t.name}</td>
                <td className="faint" style={{ fontSize: 12 }}>Starter terlemah CA {Math.round(weakest)} vs {Math.round(computeCA(p))}</td>
                <td>{starts ? <span className="badge accent">jadi starter</span> : <span className="badge">cadangan</span>}</td>
                <td className="right"><button className="btn sm primary" onClick={() => { act((d) => loanOut(d, d.players[p.id], d.teams[t.id]), { save: true }); onClose(); }}>Pinjamkan</button></td>
              </tr>
            ))}
          </tbody></table>
        ))}
        {!block && !out && (
          <button className="btn primary" onClick={() => { let msg = ""; act((d) => { msg = loanIn(d, d.players[p.id]); }, { save: true }); toast(msg); onClose(); }}>Pinjam sampai akhir musim ({money(fee)})</button>
        )}
      </div>
    </Modal>
  );
}
