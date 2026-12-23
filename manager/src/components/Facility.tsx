// Pieces shared by the Facilities page and the academy's facilities: one item's detail with its
// levels, price and effect, and the list of running projects.
import { daysBetween, fmtDate } from "../game/dates";
import { money } from "../game/format";
import {
  buildBlock, cancelProject, canSell, clubPays, effectText, infraOf, isEquip, itemUpkeep, ITEMS, itemCost, levelOf, renew, renewCost, repair, sell, sellValue, startProject, SAFE_MONTHS, wageMonthsAfter,
  type InfraKey,
} from "../game/infra";
import { useG, useGame } from "../game/store";
import { Bar, Panel } from "./ui";

/** Run a facilities action and show what it says. */
export function useSay() {
  const act = useGame((s) => s.act), toast = useGame((s) => s.setToast);
  return (f: (g: Parameters<Parameters<typeof act>[0]>[0], rng: Parameters<Parameters<typeof act>[0]>[1]) => string) => {
    let msg = "";
    act((g, rng) => { msg = f(g, rng); }, { save: true });
    toast(msg);
  };
}

export function LevelDots({ n, of }: { n: number; of: number }) {
  return <span className="lvdots" title={`Level ${n} dari ${of}`} role="img" aria-label={`Level ${n} dari ${of}`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? "on" : ""} />)}</span>;
}

export const condTone = (c: number) => (c >= 70 ? "good" : c >= 50 ? "warn" : "bad");

export function ItemDetail({ k }: { k: InfraKey }) {
  const g = useG(), say = useSay();
  const def = ITEMS[k], lv = levelOf(g, k), next = lv + 1, more = next <= def.levels.length;
  const x = infraOf(g.teams[g.userTeamId]);
  const run = x.projects.find((p) => p.key === k), block = buildBlock(g, k);
  const issue = x.issues.find((i) => i.key === k);
  const full = more ? itemCost(g, k, next) : 0, mine = more ? clubPays(g, k, next) : 0;
  const months = wageMonthsAfter(g, mine);
  return (
    <Panel title={def.name} right={<LevelDots n={lv} of={def.levels.length} />}>
      <div className="col" style={{ gap: 12 }}>
        <div className="muted">{def.what}</div>
        {issue && <div className="note warn row wrap"><span className="grow">Sedang rusak: efeknya turun satu level.</span>
          <button className="btn sm" onClick={() => say((d) => repair(d, issue.key))}>Perbaiki ({money(issue.cost)})</button></div>}
        <div className="fac-now">
          <div><span className="faint">Sekarang</span><b>{lv ? def.levels[lv - 1].name : "Belum ada"}</b><span>{effectText(g, k, lv)}</span></div>
          {more && <div><span className="faint">Berikutnya</span><b>{def.levels[next - 1].name}</b><span>{effectText(g, k, next)}</span></div>}
        </div>
        {isEquip(k) && <div>
          <div className="row between" style={{ marginBottom: 4 }}><span>Kondisi</span><span className={condTone(x.cond[k])}>{Math.round(x.cond[k])}%</span></div>
          <Bar v={x.cond[k]} color={`var(--${condTone(x.cond[k])})`} />
          <div className="row between" style={{ marginTop: 8 }}>
            <span className="faint" style={{ fontSize: 13.5 }}>Di bawah 50% efeknya turun dan mulai sering rusak.</span>
            <button className="btn sm" disabled={x.cond[k] > 90 || !!run} onClick={() => say((d) => renew(d, k))}>Ganti baru ({money(renewCost(g, k))})</button>
          </div>
        </div>}
        {run ? <ProjectRow k={k} /> : more && <>
          <div className="kv">
            <span>Biaya</span><span>{mine < full ? <><s className="faint">{money(full)}</s> <b>{money(mine)}</b> <span className="good">dibantu owner</span></> : <b>{money(full)}</b>}</span>
            <span>Lama pengerjaan</span><span>{def.levels[next - 1].days} hari</span>
            <span>Biaya bulanan</span><span>{money(itemUpkeep(g, k, lv))} menjadi {money(itemUpkeep(g, k, next))}</span>
          </div>
          {block ? <div className="note">{block.why}</div> : months < SAFE_MONTHS && <div className="note warn">Setelah ini saldo hanya cukup untuk gaji sekitar {Math.floor(months)} bulan. Pikirkan dulu.</div>}
          <button className="btn primary" disabled={!!block} onClick={() => say((d) => startProject(d, k))}>{lv ? `Tingkatkan ke level ${next}` : "Bangun"}</button>
        </>}
        {canSell(g, k) && <button className="btn sm ghost" onClick={() => { if (window.confirm(`Turunkan ${def.name} satu level? Kembali ${money(sellValue(g, k))}, biaya bulanan ikut turun.`)) say((d) => sell(d, k)); }}>
          {lv === 1 ? "Bongkar" : "Turunkan satu level"} (kembali {money(sellValue(g, k))})</button>}
      </div>
    </Panel>
  );
}

export function ProjectRow({ k }: { k: InfraKey }) {
  const g = useG(), say = useSay();
  const p = infraOf(g.teams[g.userTeamId]).projects.find((q) => q.key === k);
  if (!p) return null;
  const total = Math.max(1, daysBetween(p.start, p.end)), done = daysBetween(p.start, g.date);
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row between"><b>{ITEMS[k].levels[p.to - 1].name}</b><span className="faint">selesai {fmtDate(p.end)}</span></div>
      <Bar v={done} max={total} color="var(--info)" />
      <div className="row between"><span className="muted">{Math.max(0, total - done)} hari lagi</span>
        <button className="btn sm ghost" onClick={() => { if (window.confirm("Batalkan proyek ini? Setengah biaya kembali.")) say((d) => cancelProject(d, k)); }}>Batalkan</button></div>
    </div>
  );
}
