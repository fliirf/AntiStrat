import { MAP_NAMES } from "../game/data/agents";
import { APPROACHES, buyOf, CALLS, planOf, SETUPS, sitesOf, type Approach, type BuyRules, type Call, type MapPlan, type Setup, type Site } from "../game/gameplan";
import { useG, useGame } from "../game/store";
import { Panel } from "./ui";

/** Per-map attack/defense game plan and the team's buy rules (Strategi > Game plan). */
export function GamePlanEditor({ map }: { map: string }) {
  const g = useG();
  const act = useGame((s) => s.act);
  const team = g.teams[g.userTeamId];
  const plan = planOf(team, map);
  const buy = buyOf(team);
  const starters = team.starters.map((id) => g.players[id]).filter(Boolean);
  const set = (fn: (p: MapPlan) => void) => act((d) => {
    const t = d.teams[d.userTeamId];
    const p = structuredClone(planOf(t, map));
    fn(p);
    t.tactics.plans = { ...(t.tactics.plans ?? {}), [map]: p };
  }, { save: true });
  const setBuy = (patch: Partial<BuyRules>) => act((d) => { const t = d.teams[d.userTeamId]; t.tactics.buy = { ...buyOf(t), ...patch }; }, { save: true });
  const who = (value: string | undefined, onChange: (v: string | undefined) => void, none = "Otomatis") => (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{none}</option>
      {starters.map((p) => <option key={p.id} value={p.id}>{p.handle}</option>)}
    </select>
  );
  const sites = sitesOf(map);
  const fam = team.tactics.familiarity[map] ?? 50;
  const row = (label: string, el: React.ReactNode, help?: string) => (
    <div className="row" style={{ gap: 10, alignItems: "flex-start", padding: "6px 0", borderTop: "1px solid var(--line)" }}>
      <div style={{ width: 130, flexShrink: 0 }} className="muted">{label}</div>
      <div className="grow">{el}{help && <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>{help}</div>}</div>
    </div>
  );
  return (
    <div className="grid g2">
      <Panel title={`Attack · ${MAP_NAMES[map]}`} right={<span className="faint" style={{ fontSize: 12 }}>Familiaritas playbook {Math.round(fam)}</span>}>
        {row("Pendekatan", <select value={plan.atk.approach} onChange={(e) => set((p) => { p.atk.approach = e.target.value as Approach; })}>
          {(Object.keys(APPROACHES) as Approach[]).map((k) => <option key={k} value={k}>{APPROACHES[k].label}</option>)}
        </select>, APPROACHES[plan.atk.approach].help)}
        {row("Pilihan site", <div className="col" style={{ gap: 4 }}>
          {sites.map((s) => (
            <div key={s} className="row" style={{ gap: 8 }}>
              <span className="mono" style={{ width: 14 }}>{s}</span>
              <input type="range" min={0} max={100} step={5} value={plan.atk.sites[s] ?? 50} className="grow" onChange={(e) => set((p) => { p.atk.sites = { ...p.atk.sites, [s as Site]: Number(e.target.value) }; })} />
              <span className="mono faint" style={{ width: 36, textAlign: "right" }}>{Math.round(100 * (plan.atk.sites[s] ?? 50) / Math.max(1, sites.reduce((a, x) => a + (plan.atk.sites[x] ?? 50), 0)))}%</span>
            </div>
          ))}
        </div>, "Terlalu sering satu site akan dibaca: defense adaptif mulai stack di sana.")}
        {row("Mid-round call", <select value={plan.atk.call} onChange={(e) => set((p) => { p.atk.call = e.target.value as Call; })}>
          {(Object.keys(CALLS) as Call[]).map((k) => <option key={k} value={k}>{CALLS[k]}</option>)}
        </select>, "Call cepat menghukum rotasi sabar. Call telat memancing defense agresif kehilangan kesabaran.")}
        {row("Entry", who(plan.atk.entry, (v) => set((p) => { p.atk.entry = v; })), "Lebih sering mengambil duel pertama.")}
        {row("Lurker", who(plan.atk.lurker, (v) => set((p) => { p.atk.lurker = v; }), "Tidak ada"), "Menghukum rotasi saat tim tinggal sedikit.")}
        {row("Pembawa spike", who(plan.atk.carrier, (v) => set((p) => { p.atk.carrier = v; })), "Kalau dia mati sebelum plant, peluang plant turun. Pilih pemain yang jarang entry.")}
      </Panel>
      <Panel title={`Defense · ${MAP_NAMES[map]}`}>
        {row("Setup", <select value={plan.def.setup} onChange={(e) => set((p) => { p.def.setup = e.target.value as Setup; })}>
          {(Object.keys(SETUPS) as Setup[]).map((k) => <option key={k} value={k}>{SETUPS[k].label}</option>)}
        </select>, SETUPS[plan.def.setup].help)}
        {plan.def.setup === "stack" && row("Site yang di-stack", <select value={plan.def.stackSite ?? "A"} onChange={(e) => set((p) => { p.def.stackSite = e.target.value as Site; })}>
          {sites.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>)}
        {row("Rotasi", <select value={plan.def.rotate} onChange={(e) => set((p) => { p.def.rotate = e.target.value as "cepat" | "sabar"; })}>
          <option value="cepat">Cepat bereaksi</option><option value="sabar">Sabar</option>
        </select>, "Rotasi cepat membantu retake, tapi termakan fake dan lurk.")}
        {row("Pemegang Operator", who(plan.def.op, (v) => set((p) => { p.def.op = v; }), "Tidak ada"), "Menahan angle pertama di ronde full buy.")}
        {row("Adaptasi", <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={plan.def.adapt} onChange={(e) => set((p) => { p.def.adapt = e.target.checked; })} /> Stack site yang paling sering diserang lawan</label>)}
      </Panel>
      <Panel title="Aturan beli (semua map)">
        {row("Pistol", <select value={buy.pistol} onChange={(e) => setBuy({ pistol: e.target.value as BuyRules["pistol"] })}>
          <option value="armor">Light shield</option><option value="utility">Utility penuh</option>
        </select>, "Shield unggul di duel. Utility membantu eksekusi dan retake.")}
        {row("Kalah pistol", <select value={buy.afterPistolLoss} onChange={(e) => setBuy({ afterPistolLoss: e.target.value as BuyRules["afterPistolLoss"] })}>
          <option value="eco">Eco, full buy ronde 3</option><option value="force">Force ronde 2</option>
        </select>)}
        {row("Force setelah", <select value={buy.forceAfter} onChange={(e) => setBuy({ forceAfter: Number(e.target.value) as BuyRules["forceAfter"] })}>
          <option value={1}>1 kekalahan</option><option value={2}>2 kekalahan beruntun</option><option value={3}>3 kekalahan beruntun</option><option value={9}>Jangan pernah (kecuali match point)</option>
        </select>, "Force sering menjaga tekanan, tapi menunda full buy.")}
      </Panel>
      <Panel title="Lingkaran counter">
        <div className="muted" style={{ fontSize: 12, lineHeight: 1.7 }}>
          Eksekusi cepat › Standar dan Retake · kalah oleh Agresif<br />
          Default › Agresif · lambat lawan Retake<br />
          Split › Standar · berat lawan Stack<br />
          Fake dan Lurk › rotasi cepat · sia-sia lawan rotasi sabar<br />
          Stack menebak site: tepat berarti menang besar, salah berarti site lain kosong.<br />
          Tim AI mengganti rencana saat timeout kalau rencananya terus kalah. Efek rencana makin besar kalau familiaritas playbook tinggi.
        </div>
      </Panel>
    </div>
  );
}
