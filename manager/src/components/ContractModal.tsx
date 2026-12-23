import { useMemo, useState } from "react";
import { money } from "../game/format";
import { marketValue } from "../game/player";
import { useG, useGame } from "../game/store";
import { agentOf, agentRespond, clubResponse, demandFor, MAX_ROSTER, minWage, playerDecision, signPlayer, transferWindowOpen, type ContractOffer } from "../game/transfers";
import { onYouthSide } from "../game/freeagents";
import { addDays, ageOn } from "../game/dates";
import { ledger } from "../game/inbox";
import type { Player } from "../game/types";
import { addMsg } from "../game/inbox";
import { preContractOpen } from "../game/loans";
import { Modal } from "./ui";

/** One modal for three flows: buy from another team, sign a free/Challengers player, renew our own. */
export function ContractModal({ p, onClose }: { p: Player; onClose: () => void }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const team = g.teams[g.userTeamId];
  const own = p.teamId === team.id;
  // youth and campus players have no professional contract: nobody to pay a fee to
  const otherClub = p.teamId && !own && !onYouthSide(g, p) ? g.teams[p.teamId] : null;
  const value = marketValue(p, g.date);
  const demand = demandFor(g, p, team);
  const gm = team.staffIds.map((id) => g.staff[id]).find((s) => s.role === "gm");
  const neg = gm?.attrs.negosiasi ?? 6;
  // a good GM reads the demand precisely; a weak one gives a wide guess
  const spread = Math.round((20 - neg) * 0.025 * demand / 1000) * 1000;
  const [fee, setFee] = useState(otherClub ? Math.round(value / 5000) * 5000 : 0);
  const [o, setO] = useState<ContractOffer>({
    wage: Math.max(minWage(team), Math.round(demand * 0.95 / 1000) * 1000), years: 2, signingBonus: 0,
    buyout: Math.round(value * 2 / 5000) * 5000, starter: false, streaming: false, winBonus: 0,
  });
  const agent = agentOf(p);
  const [patience, setPatience] = useState(agent.patience);
  const agentFee = Math.round(o.wage * agent.feePct / 1000) * 1000;
  const walkedOut = !!p.negoBlockUntil && p.negoBlockUntil > g.date;
  const [stage, setStage] = useState<"fee" | "contract">(otherClub ? "fee" : "contract");
  const [sellOn, setSellOn] = useState(0);
  const [pre, setPre] = useState(false);
  const canPre = preContractOpen(g, p);
  const [log, setLog] = useState<string[]>([]);
  const win = transferWindowOpen(g);
  const blocked = !own && ageOn(p.birth, g.date) < 18 ? `${p.handle} belum 18 tahun. Rekrut lewat akademi.` : walkedOut ? `Agen ${p.handle} menolak bicara sampai ${p.negoBlockUntil}.` : patience <= 0 ? "Negosiasi sudah putus." :
    p.loan ? `${p.handle} sedang berstatus pinjaman sampai ${p.loan.until}.` :
    !own && !pre && (!win.open ? win.reason : team.playerIds.length >= MAX_ROSTER ? "Roster sudah 10 pemain." : null);
  const cost = fee + o.signingBonus + agentFee;
  const preview = useMemo(() => playerDecision(g, p, team, o), [g, p, team, o]);

  const tryFee = () => {
    const r = clubResponse(g, p, fee, sellOn);
    if (cost > team.balance) { setLog((l) => [...l, "Saldo tidak cukup untuk biaya ini."]); return; }
    if (r.ok) { setLog((l) => [...l, `${otherClub!.name} menerima $${fee.toLocaleString("id-ID")}. Sekarang negosiasi kontrak dengan pemain.`]); setStage("contract"); }
    else { setLog((l) => [...l, `${r.reason}${r.counter ? ` Mereka minta sekitar ${money(r.counter)}.` : ""}`]); if (r.counter) setFee(r.counter); }
  };
  const tryContract = () => {
    if (cost > team.balance) { setLog((l) => [...l, "Saldo tidak cukup untuk biaya ini (termasuk fee agen)."]); return; }
    const rep = agentRespond(g, p, team, o, patience);
    if (!rep.accept) {
      setLog((l) => [...l, rep.text]);
      setPatience((x) => x - rep.patienceCost);
      if (rep.counter && !rep.walked) setO((x) => ({ ...x, ...rep.counter }));
      if (rep.walked) act((dg) => { dg.players[p.id].negoBlockUntil = addDays(dg.date, 30); }, { save: true });
      return;
    }
    setLog((l) => [...l, rep.text]);
    act((dg, rng) => {
      const pp = dg.players[p.id], tt = dg.teams[dg.userTeamId];
      if (agentFee) { tt.balance -= agentFee; ledger(dg, "Fee agen", -agentFee, `${agent.name} (${pp.handle})`); }
      if (pre) {
        pp.preContract = { teamId: tt.id, wage: o.wage, years: o.years, buyout: o.buyout, starter: o.starter, winBonus: o.winBonus };
        tt.balance -= o.signingBonus;
        if (o.signingBonus) ledger(dg, "Bonus tanda tangan", -o.signingBonus, `${pp.handle} (pra-kontrak)`);
        addMsg(dg, { from: "Manajemen", kind: "transfer", subject: `Pra-kontrak dengan ${pp.handle}`, body: `${pp.handle} bergabung gratis saat kontraknya di ${g.teams[pp.teamId!].name} habis (${pp.contract!.end}).`, link: `/player/${pp.id}` });
      } else if (own) {
        pp.contract = { ...pp.contract!, wage: o.wage, end: `${Number(dg.date.slice(0, 4)) + o.years}-11-30`, buyout: o.buyout, signingBonus: o.signingBonus, streaming: o.streaming, winBonus: o.winBonus };
        tt.balance -= o.signingBonus;
        pp.promisedStarter = o.starter;
        pp.morale = Math.min(100, pp.morale + 8);
        if (pp.retireThinking) pp.retireTalk = "kontrak";
        addMsg(dg, { from: "Manajemen", kind: "player", subject: `${pp.handle} memperpanjang kontrak`, body: `Sampai ${pp.contract.end}, gaji ${money(o.wage)}/tahun.` });
      } else {
        signPlayer(dg, rng, pp, tt, fee, o, sellOn);
        dg.shortlist = dg.shortlist.filter((x) => x !== p.id);
        addMsg(dg, { from: "Manajemen", kind: "transfer", subject: `${pp.handle} resmi bergabung`, body: `Biaya transfer ${money(fee)}, gaji ${money(o.wage)}/tahun, ${o.years} musim.${pp.visaUntil ? ` Pemain impor: menunggu visa sampai ${pp.visaUntil}.` : ""}`, link: `/player/${pp.id}` });
      }
    }, { save: true });
    onClose();
  };

  const field = (label: string, el: React.ReactNode) => <label className="f">{label}{el}</label>;
  return (
    <Modal title={own ? `Perpanjang kontrak ${p.handle}` : `Rekrut ${p.handle}`} onClose={onClose} width={620}>
      <div className="col" style={{ gap: 12 }}>
        {blocked && <div className="note bad">{blocked}</div>}
        <div className="kv">
          <span>Nilai pasar (perkiraan)</span><span className="mono">{money(value)}</span>
          <span>Permintaan gaji (menurut GM)</span><span className="mono">{money(demand - spread)} – {money(demand + spread)}/thn</span>
          {otherClub && <><span>Buyout di kontrak</span><span className="mono">{money(p.contract?.buyout ?? 0)}</span></>}
          <span>Saldo klub</span><span className="mono">{money(team.balance)}</span>
          <span>Agen</span><span>{agent.name} · gaya {agent.style} · kesabaran {"●".repeat(Math.max(0, patience))}{"○".repeat(Math.max(0, agent.patience - patience))}</span>
        </div>
        {stage === "fee" && otherClub && (
          <div className="col">
            <div className="grid g2">
              {field(`Tawaran ke ${otherClub.name} (biaya transfer)`, <input type="number" step={5000} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value)))} />)}
              {field("Sell-on clause untuk mereka", <select value={sellOn} onChange={(e) => setSellOn(Number(e.target.value))} title="Klub lama dapat persentase dari penjualan berikutnya. Menurunkan biaya yang mereka minta sekarang, terutama untuk pemain muda.">
                {[0, 10, 15, 20, 25].map((x) => <option key={x} value={x}>{x ? `${x}% dari penjualan berikutnya` : "Tanpa sell-on"}</option>)}
              </select>)}
            </div>
            <div className="row">
              <button className="btn primary" disabled={!!blocked} onClick={tryFee}>Kirim tawaran</button>
              <button className="btn" onClick={() => setFee(p.contract?.buyout ?? fee)}>Bayar buyout</button>
              {canPre && <button className="btn" title="Kontraknya habis tahun ini. Ia bergabung gratis saat kontrak berakhir." onClick={() => { setPre(true); setFee(0); setStage("contract"); setLog((l) => [...l, `Pra-kontrak: tanpa biaya transfer, ${p.handle} bergabung ${p.contract!.end}.`]); }}>Tawarkan pra-kontrak</button>}
            </div>
          </div>
        )}
        {stage === "contract" && (
          <div className="col" style={{ gap: 10 }}>
            <div className="grid g2">
              {field("Gaji per tahun", <input type="number" step={1000} value={o.wage} onChange={(e) => setO({ ...o, wage: Number(e.target.value) })} />)}
              {field("Durasi (musim)", <select value={o.years} onChange={(e) => setO({ ...o, years: Number(e.target.value) })}>{[1, 2, 3, 4].map((y) => <option key={y} value={y}>{y} musim</option>)}</select>)}
              {field("Bonus tanda tangan", <input type="number" step={5000} value={o.signingBonus} onChange={(e) => setO({ ...o, signingBonus: Number(e.target.value) })} />)}
              {field("Release clause", <input type="number" step={5000} value={o.buyout} onChange={(e) => setO({ ...o, buyout: Number(e.target.value) })} />)}
              {field("Bonus per seri menang", <input type="number" step={500} value={o.winBonus ?? 0} onChange={(e) => setO({ ...o, winBonus: Math.max(0, Number(e.target.value)) })} />)}
              <div className="f">Fee agen ({Math.round(agent.feePct * 100)}% gaji tahun pertama)<div className="mono" style={{ padding: "8px 0" }}>{money(agentFee)}</div></div>
            </div>
            <label className="row"><input type="checkbox" checked={o.starter} onChange={(e) => setO({ ...o, starter: e.target.checked })} /> Janjikan posisi starter (morale turun kalau dilanggar)</label>
            <label className="row"><input type="checkbox" checked={o.streaming} onChange={(e) => setO({ ...o, streaming: e.target.checked })} /> Klausul streaming (bagi hasil konten)</label>
            <div className={`note ${preview.ok ? "good" : ""}`}>Firasat GM: {preview.ok ? "pemain kemungkinan setuju." : preview.reasons[0] ?? "masih kurang menarik."}</div>
            <button className="btn primary" disabled={!!blocked || o.wage < minWage(team)} onClick={tryContract}>{own ? "Tawarkan kontrak" : pre ? "Ajukan pra-kontrak" : "Ajukan kontrak"}</button>
          </div>
        )}
        {log.length > 0 && <div className="col" style={{ gap: 4 }}>{log.map((l, i) => <div key={i} className="note">{l}</div>)}</div>}
      </div>
    </Modal>
  );
}
