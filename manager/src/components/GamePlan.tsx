// Strategi > Kartu taktik: which cards the IGL may call on this map, who does what, and buy rules.
import { atkMix, buyOf, CALLS, defCallLabel, defMix, masteryOf, planOf, sitesOf, toDefCall, type Approach, type BuyRules, type Call, type DefCard, type Freq, type MapPlan, type Site } from "../game/gameplan";
import { useG, useGame } from "../game/store";
import { Choice, RoundCard } from "./RoundCard";
import { Panel } from "./ui";

const FREQ: [Freq, string][] = [[2, "Andalan"], [1, "Kadang"], [0, "Jangan"]];
const SITE: [number, string][] = [[15, "Jarang"], [50, "Normal"], [90, "Sering"]];
const near = (v: number) => SITE.map(([x]) => x).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];

export function GamePlanEditor({ map }: { map: string }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const team = g.teams[g.userTeamId];
  const plan = planOf(team, map), buy = buyOf(team), sites = sitesOf(map), st = team.tactics.cardStats;
  const starters = team.starters.map((id) => g.players[id]).filter(Boolean);
  const set = (fn: (p: MapPlan) => void) => act((d) => {
    const t = d.teams[d.userTeamId], p = structuredClone(planOf(t, map));
    fn(p);
    t.tactics.plans = { ...(t.tactics.plans ?? {}), [map]: p };
  }, { save: true });
  const setBuy = (patch: Partial<BuyRules>) => act((d) => { const t = d.teams[d.userTeamId]; t.tactics.buy = { ...buyOf(t), ...patch }; }, { save: true });
  const am = atkMix(plan.atk), dm = defMix(plan.def, map);
  // the plan's own approach and setup follow the go-to card (scouts and AI timeouts read them)
  const setAtk = (a: Approach, v: Freq) => set((p) => {
    p.atk.mix = { ...atkMix(p.atk), [a]: v };
    const mix = atkMix(p.atk);
    if (!mix[p.atk.approach] || (v === 2 && mix[p.atk.approach] < 2)) p.atk.approach = (Object.keys(mix) as Approach[]).sort((x, y) => mix[y] - mix[x])[0];
  });
  const setDef = (c: DefCard, v: Freq) => set((p) => {
    p.def.mix = { ...defMix(p.def, map), [c]: v };
    const best = (Object.entries(p.def.mix) as [DefCard, Freq][]).sort((x, y) => y[1] - x[1])[0][0], call = toDefCall(best);
    p.def.setup = call.setup; if (call.stackSite) p.def.stackSite = call.stackSite;
  });
  const count = (xs: Freq[]) => xs.filter((x) => x > 0).length;
  const who = (label: string, value: string | undefined, onChange: (v: string | undefined) => void, help: string, none = "Otomatis") => (
    <div className="setting"><b>{label}</b><div><Choice<string> label={label} value={value && starters.some((p) => p.id === value) ? value : ""} options={[["", none], ...starters.map((p) => [p.id, p.handle] as [string, string])]} onChange={(v) => onChange(v || undefined)} /><span className="muted">{help}</span></div></div>
  );
  return (
    <div className="col" style={{ gap: 14 }}>
      <Panel title="Kartu attack" right={<span className="muted">{count(Object.values(am))} kartu aktif. Makin beragam, makin sulit dibaca.</span>}>
        <div className="deck">
          {(Object.keys(am) as Approach[]).map((a) => (
            <RoundCard key={a} mapId={map} atk={{ approach: a }} on={am[a] === 2} off={am[a] === 0} mastery={masteryOf(team, a)} record={st?.[a]}>
              <Choice<Freq> label={`Seberapa sering ${a}`} value={am[a]} options={FREQ} onChange={(v) => { if (v || count(Object.values(am)) > 1) setAtk(a, v); }} />
            </RoundCard>
          ))}
        </div>
      </Panel>
      <Panel title="Kartu defense" right={<span className="muted">Stack dipilih IGL kalau dia menduga site-nya.</span>}>
        <div className="deck">
          {(Object.keys(dm) as DefCard[]).map((c) => {
            const call = toDefCall(c), v = dm[c]!;
            return (
              <RoundCard key={c} mapId={map} def={call} on={v === 2} off={v === 0} mastery={masteryOf(team, call.setup)} record={st?.[call.setup]}>
                <Choice<Freq> label={`Seberapa sering ${defCallLabel(call)}`} value={v} options={FREQ} onChange={(x) => { if (x || count(Object.values(dm) as Freq[]) > 1) setDef(c, x); }} />
              </RoundCard>
            );
          })}
        </div>
      </Panel>
      <div className="grid g2">
        <Panel title="Attack: siapa dan ke mana">
          {sites.map((s) => <div key={s} className="setting"><b>Site {s}</b><div><Choice<number> label={`Seberapa sering ke site ${s}`} value={near(plan.atk.sites[s] ?? 50)} options={SITE} onChange={(v) => set((p) => { p.atk.sites = { ...p.atk.sites, [s as Site]: v }; })} /></div></div>)}
          <div className="setting"><b>Waktu masuk</b><div><Choice<Call> label="Waktu masuk" value={plan.atk.call} options={Object.entries(CALLS) as [Call, string][]} onChange={(v) => set((p) => { p.atk.call = v; })} /></div></div>
          {who("Entry", plan.atk.entry, (v) => set((p) => { p.atk.entry = v; }), "Mengambil duel pertama.")}
          {who("Lurker", plan.atk.lurker, (v) => set((p) => { p.atk.lurker = v; }), "Menyelinap sendirian dari sisi lain.")}
          {who("Pembawa spike", plan.atk.carrier, (v) => set((p) => { p.atk.carrier = v; }), "Kalau dia mati duluan, lebih susah plant.")}
        </Panel>
        <div className="col" style={{ gap: 14 }}>
          <Panel title="Defense: cara main">
            <div className="setting"><b>Rotasi</b><div><Choice<"cepat" | "sabar"> label="Rotasi" value={plan.def.rotate} options={[["cepat", "Cepat"], ["sabar", "Sabar"]]} onChange={(v) => set((p) => { p.def.rotate = v; })} /><span className="muted">{plan.def.rotate === "cepat" ? "Bantuan cepat datang, tapi gampang kena Fake dan Lurk." : "Tidak termakan Fake, tapi bantuan datang belakangan."}</span></div></div>
            {who("Operator", plan.def.op, (v) => set((p) => { p.def.op = v; }), "Menahan sudut jauh saat full buy.", "Tidak ada")}
            <div className="setting"><b>Baca lawan</b><div><Choice<string> label="Baca lawan" value={plan.def.adapt ? "ya" : "tidak"} options={[["ya", "IGL menyesuaikan"], ["tidak", "Ikuti kartu saja"]]} onChange={(v) => set((p) => { p.def.adapt = v === "ya"; })} /></div></div>
          </Panel>
          <Panel title="Aturan beli (semua map)">
            <div className="setting"><b>Pistol</b><div><Choice<BuyRules["pistol"]> label="Pistol" value={buy.pistol} options={[["armor", "Perisai"], ["utility", "Utility"]]} onChange={(v) => setBuy({ pistol: v })} /></div></div>
            <div className="setting"><b>Kalah pistol</b><div><Choice<BuyRules["afterPistolLoss"]> label="Kalah pistol" value={buy.afterPistolLoss} options={[["eco", "Hemat dulu"], ["force", "Langsung force"]]} onChange={(v) => setBuy({ afterPistolLoss: v })} /></div></div>
            <div className="setting"><b>Force setelah</b><div><Choice<BuyRules["forceAfter"]> label="Force setelah kalah beruntun" value={buy.forceAfter} options={[[1, "1 kalah"], [2, "2 kalah"], [3, "3 kalah"], [9, "Tidak pernah"]]} onChange={(v) => setBuy({ forceAfter: v })} /></div></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
