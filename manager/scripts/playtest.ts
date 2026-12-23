// Playtest: plays whole seasons with an autopilot manager and reports bugs and unrealistic results.
// Run from manager/: npm run playtest -- [seasons] [config...]
//   configs: asli-pacific asli-emea asli-americas asli-china fiksi-emea (default: all)
import { realTier2Teams } from "../src/game/realworld";
import { circuitEarnings } from "../src/game/circuit";
import { advanceDay, answerMsg, applySeries, welcome } from "../src/game/advance";
import { answerPress } from "../src/game/press";
import { isRosterLocked } from "../src/game/calendar";
import { ageOn } from "../src/game/dates";
import { computeCA } from "../src/game/player";
import { Rng } from "../src/game/rng";
import { lineupIssues } from "../src/game/rules";
import { compactJson } from "../src/game/savestore";
import { autoVeto, lineupFor, simulateSeriesLocal } from "../src/game/sim";
import type { GameState, RegionId } from "../src/game/types";
import { newGame } from "../src/game/world";

type Issue = { kind: string; date: string; msg: string };

function checkDaily(g: GameState, issues: Issue[], seen: Set<string>) {
  const add = (kind: string, msg: string) => { const k = kind + msg; if (seen.has(k)) return; seen.add(k); issues.push({ kind, date: g.date, msg }); };
  const owner = new Map<string, string>();
  for (const t of Object.values(g.teams)) {
    if (t.tier === 3) { if (t.playerIds.length) add("defunct-roster", `${t.name} folded but has ${t.playerIds.length} players`); continue; }
    if (new Set(t.playerIds).size !== t.playerIds.length) add("dup-in-roster", `${t.name} lists a player twice`);
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p) { add("missing-player", `${t.name} lists unknown player ${id}`); continue; }
      if (owner.has(id)) add("two-teams", `${p.handle} on ${owner.get(id)} and ${t.name}`);
      owner.set(id, t.name);
      if (p.teamId !== t.id) add("teamid-mismatch", `${p.handle} in ${t.name} roster but teamId=${p.teamId}`);
      if (!p.contract && !t.academyOf && !t.youth) add("no-contract", `${p.handle} (${t.name}) has no contract`);
      if (p.contract && p.contract.end < g.date) add("expired-contract", `${p.handle} (${t.name}) contract ended ${p.contract.end}`);
      if (p.contract && p.contract.teamId !== t.id && !p.loan) add("contract-team", `${p.handle} contract with ${p.contract.teamId} but plays for ${t.id}`);
    }
    for (const id of t.starters) if (!t.playerIds.includes(id)) add("starter-not-in-roster", `${t.name} starter ${id} not on roster`);
    if (new Set(t.starters).size !== t.starters.length) add("dup-starter", `${t.name} duplicate starter`);
    if (!t.tier && t.playerIds.length > 10) add("roster-over-max", `${t.name} has ${t.playerIds.length} players`);
    if (!Number.isFinite(t.balance)) add("nan", `${t.name} balance ${t.balance}`);
  }
  for (const p of Object.values(g.players)) {
    if (p.teamId && !g.teams[p.teamId]) add("dangling-teamid", `${p.handle} teamId ${p.teamId} missing`);
    if (p.teamId && g.teams[p.teamId] && !g.teams[p.teamId].playerIds.includes(p.id)) add("orphan", `${p.handle} teamId=${g.teams[p.teamId].name} but not on its roster`);
    if (!p.teamId && p.contract) add("fa-contract", `${p.handle} free agent with a contract`);
    for (const [k, v] of Object.entries(p.attrs)) if (!Number.isFinite(v) || v < 1 || v > 20) add("attr-range", `${p.handle} ${k}=${v}`);
    if (!Number.isFinite(p.morale) || !Number.isFinite(p.fatigue)) add("nan", `${p.handle} morale/fatigue NaN`);
  }
  // fixtures: nothing from earlier days left unplayed, no team twice on one day
  const day = new Map<string, number>();
  for (const f of g.fixtures) {
    if (f.date < g.date && !f.result) add("stale-fixture", `${f.compId} ${f.round} ${f.date} ${g.teams[f.home]?.short}-${g.teams[f.away]?.short} never played`);
    if (!g.teams[f.home] || !g.teams[f.away]) add("fixture-team", `${f.compId} ${f.round} has a missing team`);
    if (f.home === f.away) add("self-match", `${f.compId} ${f.round} ${f.home} vs itself`);
    if (f.date === g.date && !f.compId.startsWith("t2-")) for (const id of [f.home, f.away]) day.set(id, (day.get(id) ?? 0) + 1);
  }
  for (const [id, n] of day) if (n > 1) add("double-booked", `${g.teams[id]?.name} plays ${n} series on ${g.date}`);
}

interface Snap { date: string; rosters: Record<string, string[]> }
const snap = (g: GameState): Snap => ({ date: g.date, rosters: Object.fromEntries(Object.values(g.teams).filter((t) => !t.tier).map((t) => [t.id, [...t.playerIds]])) });

function run(world: "asli" | "fiksi", region: RegionId, seasons: number, seed: number) {
  const t0 = Date.now();
  const t2 = process.env.PT_T2;   // "club" (strongest tier-2 club) or "new" (a new organisation)
  const g = newGame({ managerName: "Tes", nationality: "ID", region, teamIndex: 2, seed, world,
    ...(world === "asli" && t2 === "club" ? { tier2Team: realTier2Teams(region)[0].id } : {}),
    ...(world === "asli" && t2 === "new" ? { newOrg: { name: "Tes Esports", short: "TES", colors: ["#123456", "#ffffff"] as [string, string] } } : {}) });
  welcome(g);
  const rng = new Rng(g.rngSeed);
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const startSeason = g.season;
  const caStart = avgCA(g);
  let prev = snap(g);
  const lockMoves: string[] = [];
  const lineupProblems = new Map<string, number>();
  const regChamps: Record<string, string[]> = {};
  const report: string[] = [];
  let seasonStartIdx = 0;
  let moves: Record<string, number> = {};
  const starMoves: string[] = [];
  const short6 = new Map<string, number>(), noHc = new Map<string, number>(), noGm = new Map<string, number>();
  const streak = (m: Map<string, number>, id: string, _g: GameState) => m.set(id, (m.get(id) ?? 0) + 1);
  for (let day = 0; day < 366 * seasons + 5; day++) {
    // record lineups AI teams will field today
    for (const f of g.fixtures) if (f.date === addOne(g.date) && !f.result) for (const id of [f.home, f.away]) {
      // checked after the day advances (lineupFor uses g.date)
    }
    let r;
    try { r = advanceDay(g, rng); }
    catch (e) { issues.push({ kind: "CRASH", date: g.date, msg: String((e as Error).stack ?? e).split("\n").slice(0, 6).join(" | ") }); break; }
    for (const m of g.inbox) if (m.action && !m.resolved && (m.action.type === "sponsorOffer" || m.action.type === "press")) answerMsg(g, rng, m.id, 0);
    if (g.press?.open) g.press.open.questions.forEach((_q, i) => answerPress(g, i, 0));
    if (r.stop === "match") {
      const f = g.fixtures.find((x) => x.id === g.pendingMatch)!;
      const h = g.teams[f.home], a = g.teams[f.away];
      const res = simulateSeriesLocal(g, rng, h, a, f.bestOf, autoVeto(g, h, a, f.bestOf), [lineupFor(g, h), lineupFor(g, a)]);
      applySeries(g, f, res);
      g.pendingMatch = undefined;
    }
    // lineup legality of every series played today
    for (const f of g.fixtures) if (f.date === g.date && f.result) for (const id of [f.home, f.away]) {
      const t = g.teams[id];
      if (t.tier) continue;
      const lu = lineupFor(g, t);
      for (const iss of lineupIssues(g, t, lu)) {
        const key = iss.replace(/\(sekarang \d+\)/, "").replace(/^\S+ (belum|cedera|masih)/, "X $1");
        lineupProblems.set(key, (lineupProblems.get(key) ?? 0) + 1);
        if (lineupProblems.get(key)! <= 3) issues.push({ kind: "illegal-lineup", date: g.date, msg: `${t.name}: ${iss}` + (process.env.PT_DEBUG ? ` [bal ${t.balance} roster ${t.playerIds.map((id) => `${g.players[id].handle}:${ageOn(g.players[id].birth, g.date)}:${g.players[id].residency}`).join(" ")}]` : "") });
      }
    }
    // roster moves during a roster lock (VCT teams, their own region's lock)
    const cur = snap(g);
    for (const [tid, ids] of Object.entries(cur.rosters)) for (const id of ids) {
      if ((prev.rosters[tid] ?? []).includes(id)) continue;
      const fromT = Object.entries(prev.rosters).find(([, xs]) => xs.includes(id))?.[0];
      const kind = fromT ? "vct->vct" : g.players[id]?.loan ? "loan" : "other->vct";
      moves[kind] = (moves[kind] ?? 0) + 1;
      if (kind === "vct->vct" && g.players[id] && computeCA(g.players[id]) >= 170) starMoves.push(`${g.date} ${g.players[id].handle} ${g.teams[fromT!].short}->${g.teams[tid].short}`);
    }
    const locked = isRosterLocked(g.comps, g.date);
    for (const [tid, ids] of Object.entries(cur.rosters)) {
      const before = prev.rosters[tid] ?? [];
      const added = ids.filter((x) => !before.includes(x));
      const teamLock = g.comps.find((c) => c.rosterLock && g.date >= c.rosterLock[0] && g.date <= c.rosterLock[1] && (c.region ? c.region === g.teams[tid].region : g.teams[tid].region === g.region || c.kind === "event"));
      if (added.length && teamLock) lockMoves.push(`${g.date} ${g.teams[tid].short} (+${added.map((x) => g.players[x].handle).join(",")}) during ${teamLock.id}`);
    }
    void locked;
    prev = cur;
    // VCT clubs: days short of a full roster (window open), without a head coach, under five players
    const win = !isRosterLocked(g.comps, g.date);
    for (const t of Object.values(g.teams)) if (!t.tier && t.id !== g.userTeamId) {
      if (win && t.playerIds.length < 6) streak(short6, t.id, g);
      else short6.delete(t.id);
      if (!t.staffIds.some((id) => g.staff[id]?.role === "headCoach")) streak(noHc, t.id, g); else noHc.delete(t.id);
      if (!t.staffIds.some((id) => g.staff[id]?.role === "gm")) streak(noGm, t.id, g); else noGm.delete(t.id);
    }
    for (const [m, label, max] of [[short6, "short-roster", 45], [noHc, "no-head-coach", 60], [noGm, "no-gm", 30]] as const)
      for (const [tid, n] of m) if (n === max) issues.push({ kind: label, date: g.date, msg: `${g.teams[tid].name} for ${max} days (${g.teams[tid].playerIds.length} players)` });
    checkDaily(g, issues, seen);
    if (g.date === `${g.season}-10-30`) for (const c of g.comps) if (c.kind === "league" && c.champion) (regChamps[c.region ?? g.region] ??= []).push(c.champion);
    if (g.date === `${g.season}-10-30`) { report.push(seasonReport(g, seasonStartIdx) + `\nmoves into VCT rosters (Nov-Oct): ${JSON.stringify(moves)}  star moves: ${starMoves.splice(0).slice(0, 6).join(", ")}`); moves = {}; }
    if (r.stop === "gameover") { issues.push({ kind: "gameover", date: g.date, msg: g.gameOver ?? "" }); break; }
    if (g.season >= startSeason + seasons) break;
  }
  void seasonStartIdx;
  const json = compactJson(g);
  return { g, issues, lockMoves, lineupProblems, regChamps, report, caStart, caEnd: avgCA(g), kb: Math.round(json.length / 1024), secs: (Date.now() - t0) / 1000 };
}

const addOne = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

function avgCA(g: GameState) {
  const ps = Object.values(g.teams).filter((t) => !t.tier).flatMap((t) => t.playerIds.map((id) => g.players[id]));
  const ca = ps.map(computeCA).sort((a, b) => b - a);
  return { n: ps.length, avg: +(ca.reduce((s, x) => s + x, 0) / ca.length).toFixed(1), top20: +(ca.slice(0, 20).reduce((s, x) => s + x, 0) / 20).toFixed(1),
    age: +(ps.reduce((s, p) => s + ageOn(p.birth, g.date), 0) / ps.length).toFixed(1), under18: ps.filter((p) => ageOn(p.birth, g.date) < 18).length };
}

const pct = (x: number) => (100 * x).toFixed(1) + "%";

function seasonReport(g: GameState, _from: number): string {
  const out: string[] = [`--- season ${g.season} (${g.date})`];
  const played = g.fixtures.filter((f) => f.result);
  // map scores
  const maps = played.flatMap((f) => f.result!.maps);
  const ot = maps.filter((m) => Math.max(...m.score) > 13).length;
  const rounds = maps.reduce((s, m) => s + m.score[0] + m.score[1], 0) / maps.length;
  const stomps = maps.filter((m) => Math.min(...m.score) <= 3).length;
  out.push(`maps ${maps.length}  avg rounds ${rounds.toFixed(1)}  OT ${pct(ot / maps.length)}  13-0..13-3 ${pct(stomps / maps.length)}`);
  // series upsets vs starting strength
  const str = (id: string) => { const t = g.teams[id]; const lu = lineupFor(g, t); return lu.reduce((s, p) => s + computeCA(g.players[p]), 0) / lu.length; };
  let fav = 0, n = 0; const byGap: Record<string, [number, number]> = {};
  for (const f of played) {
    const d = str(f.home) - str(f.away);
    const favWon = (d >= 0) === (f.result!.winner === f.home);
    n++; if (favWon) fav++;
    const b = Math.abs(d) < 3 ? "<3" : Math.abs(d) < 6 ? "3-6" : Math.abs(d) < 10 ? "6-10" : "10+";
    byGap[b] = byGap[b] ?? [0, 0]; byGap[b][0] += favWon ? 1 : 0; byGap[b][1]++;
  }
  out.push(`series ${n}  favourite (by current CA) won ${pct(fav / n)}  ` + Object.entries(byGap).map(([k, [w, t]]) => `gap ${k}: ${pct(w / t)} (${t})`).join("  "));
  // player stats of VCT starters
  const ps = Object.values(g.players).filter((p) => p.stats.maps >= 10);
  const kd = ps.map((p) => p.stats.k / Math.max(1, p.stats.d));
  const acs = ps.map((p) => (p.stats.acs ?? 0) / Math.max(1, p.stats.rounds));
  const kast = ps.map((p) => p.stats.kast / Math.max(1, p.stats.rounds));
  const kpr = ps.map((p) => p.stats.k / Math.max(1, p.stats.rounds));
  const q = (a: number[], x: number) => { const s = [...a].sort((u, v) => u - v); return s[Math.floor(x * (s.length - 1))]; };
  out.push(`players>=10 maps ${ps.length}  K/D med ${q(kd, .5).toFixed(2)} [${q(kd, .05).toFixed(2)}..${q(kd, .95).toFixed(2)}]  ACS med ${q(acs, .5).toFixed(0)} [${q(acs, .05).toFixed(0)}..${q(acs, .95).toFixed(0)}]  KAST med ${pct(q(kast, .5))}  KPR med ${q(kpr, .5).toFixed(2)}`);
  const mapsPlayed = ps.map((p) => p.stats.maps).sort((a, b) => b - a);
  out.push(`maps played by top player ${mapsPlayed[0]}  median ${q(mapsPlayed, .5)}`);
  // winners
  const evs = g.comps.filter((c) => c.champion).map((c) => `${c.short}${c.region ? "/" + c.region.slice(0, 2) : ""}:${g.teams[c.champion!].short}`);
  out.push(`champions: ${evs.join(" ")}`);
  const unfinished = g.comps.filter((c) => c.status !== "done").map((c) => `${c.id}(${c.status})`);
  if (unfinished.length) out.push(`NOT DONE at 10-30: ${unfinished.join(" ")}`);
  // finances
  const vct = Object.values(g.teams).filter((t) => !t.tier);
  const bal = vct.map((t) => t.balance).sort((a, b) => a - b);
  const negs = vct.filter((t) => t.balance < 0).map((t) => `${t.short}${t.partner ? "" : "(np)"}:${Math.round(t.balance / 1000)}k`);
  out.push(`negative clubs: ${negs.join(" ")}`);
  out.push(`VCT balances: min ${Math.round(bal[0] / 1000)}k  med ${Math.round(q(bal, .5) / 1000)}k  max ${Math.round(bal[bal.length - 1] / 1000)}k  negative ${bal.filter((b) => b < 0).length}/${bal.length}  user ${Math.round(g.teams[g.userTeamId].balance / 1000)}k`);
  // rosters
  const sizes = vct.map((t) => t.playerIds.length);
  const imports = vct.map((t) => t.playerIds.filter((id) => g.players[id].residency !== t.region).length);
  out.push(`VCT roster sizes ${Math.min(...sizes)}..${Math.max(...sizes)}  teams with >1 import on roster ${imports.filter((x) => x > 1).length}  >2 ${imports.filter((x) => x > 2).length}`);
  // generation turnover: a healthy world keeps its age and level, and gives teenagers a way in
  {
    const st = vct.flatMap((t) => t.starters.map((id) => g.players[id])).filter(Boolean);
    const avg = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / Math.max(1, xs.length);
    const ages = st.map((p) => ageOn(p.birth, g.date)), cas = st.map(computeCA).sort((a, b) => b - a);
    const share = (f: (a: number) => boolean) => pct(ages.filter(f).length / ages.length);
    const elite = [...st].sort((a, b) => computeCA(b) - computeCA(a)).slice(0, 30);
    out.push(`VCT starters: age ${avg(ages).toFixed(1)} (<=19 ${share((a) => a <= 19)}, 20-22 ${share((a) => a >= 20 && a <= 22)}, 26+ ${share((a) => a >= 26)})  CA avg ${avg(cas).toFixed(1)} top30 ${avg(cas.slice(0, 30)).toFixed(1)} bottom30 ${avg(cas.slice(-30)).toFixed(1)}  top-30 age ${avg(elite.map((p) => ageOn(p.birth, g.date))).toFixed(1)}  regens among starters ${pct(st.filter((p) => p.regenSeason !== undefined).length / st.length)}`);
    const part = vct.filter((t) => t.partner), np = vct.filter((t) => !t.partner);
    const wages = (t: (typeof vct)[number]) => t.playerIds.reduce((x, id) => x + (g.players[id].contract?.wage ?? 0), 0) + t.staffIds.reduce((x, id) => x + (g.staff[id]?.wage ?? 0), 0);
    const k = (x: number) => Math.round(x / 1000) + "k";
    const sorted = (ts: typeof vct) => ts.map((t) => t.balance).sort((x, y) => x - y);
    out.push(`money: partners [${[.1, .5, .9].map((x) => k(q(sorted(part), x))).join(" ")}] wages ${k(avg(part.map(wages)))}  non-partners [${[.1, .5, .9].map((x) => k(q(sorted(np), x))).join(" ")}] wages ${k(avg(np.map(wages)))}  richest ${[...vct].sort((x, y) => y.balance - x.balance).slice(0, 4).map((t) => `${t.short}:${k(t.balance)}`).join(" ")}`);
  }
  // free agents who are better than the median starter
  const starters = vct.flatMap((t) => t.starters.map((id) => computeCA(g.players[id]))).sort((a, b) => a - b);
  const med = q(starters, .5);
  const fa = Object.values(g.players).filter((p) => !p.teamId && !p.inactiveUntil && !p.academyOf && computeCA(p) > med);
  out.push(`free agents above median VCT starter (${med.toFixed(0)}): ${fa.length} ${fa.slice(0, 5).map((p) => `${p.handle}(${computeCA(p).toFixed(0)},${ageOn(p.birth, g.date)})`).join(" ")}`);
  // tier 2: money and the third-party circuit
  const t2 = Object.values(g.teams).filter((t) => t.tier === 2);
  const b2 = t2.map((t) => t.balance).sort((a, b) => a - b);
  const folded = Object.values(g.teams).filter((t) => t.defunct && t.defunct >= `${g.season - 1}-10-31`).length;
  const cups = g.circuit?.cups ?? [];
  const months = [...new Set(cups.map((c) => c.date.slice(5, 7)))].join(",");
  const earn = t2.map((t) => [t, circuitEarnings(g, t.id)] as const).sort((a, b) => b[1] - a[1]);
  if (t2.length) out.push(`tier2 clubs ${t2.length}  balance med ${Math.round(q(b2, .5) / 1000)}k [${Math.round(q(b2, .1) / 1000)}k..${Math.round(q(b2, .9) / 1000)}k]  negative ${b2.filter((b) => b < 0).length}  folded (since last Oct) ${folded}`);
  if (t2.length) out.push(`circuit cups ${cups.length} in months ${months}  prize ${Math.round(cups.reduce((x, c) => x + c.prize, 0) / 1000)}k  distinct winners ${new Set(cups.map((c) => c.top[0])).size}  top earners ${earn.slice(0, 4).map(([t, e]) => `${t.short}:${Math.round(e / 1000)}k`).join(" ")}`);
  if (process.env.PT_T2) {
    const u = g.teams[g.userTeamId];
    const ch = (g.archive ?? []).filter((e) => e.season === g.season && e.top.some(([id]) => id === u.id)).map((e) => `${e.short}:${e.top.find(([id]) => id === u.id)![1]}`);
    out.push(`USER ${u.name} tier ${u.tier ?? 1} balance ${Math.round(u.balance / 1000)}k players ${u.playerIds.length} results ${ch.join(" ")} targets ${g.owner.targets.map((x) => `${x.key}:${x.status}`).join(" ")}`);
  }
  const nP = Object.keys(g.players).length, nFree = Object.values(g.players).filter((p) => !p.teamId).length;
  const active = Object.values(g.teams).filter((t) => t.tier !== 3).length;
  out.push(`world: players ${nP} (unsigned ${nFree}), teams active ${active}/${Object.keys(g.teams).length}, staff ${Object.keys(g.staff).length}, save ${Math.round(compactJson(g).length / 1024)}KB`);
  return out.join("\n");
}

const all: [string, "asli" | "fiksi", RegionId][] = [["asli-pacific", "asli", "pacific"], ["asli-emea", "asli", "emea"], ["asli-americas", "asli", "americas"], ["asli-china", "asli", "china"], ["fiksi-emea", "fiksi", "emea"]];
const seasons = Number(process.argv[2] ?? 2);
const pick = process.argv.slice(3);
for (const [name, world, region] of all.filter(([n]) => !pick.length || pick.includes(n))) {
  const r = run(world, region, seasons, Number(process.env.PT_SEED ?? 1234));
  console.log(`\n================ ${name}  (${r.secs.toFixed(0)}s, save ${r.kb}KB, season ${r.g.season})`);
  console.log("CA start", JSON.stringify(r.caStart), "\nCA end  ", JSON.stringify(r.caEnd));
  for (const s of r.report) console.log(s);
  if (process.env.PT_SIZE) {
    const sizes = Object.entries(r.g).map(([k, v]) => [k, Math.round((JSON.stringify(v) ?? "").length / 1024)] as const).sort((a, b) => b[1] - a[1]);
    console.log("save by key (KB):", sizes.slice(0, 12).map(([k, v]) => `${k}:${v}`).join(" "));
    const fxBy = new Map<string, number>();
    for (const f of r.g.fixtures) { const k = f.compId.replace(/[-:].*$/, ""); fxBy.set(k, (fxBy.get(k) ?? 0) + JSON.stringify(f).length); }
    console.log("fixtures by comp prefix (KB):", [...fxBy].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${Math.round(v / 1024)}`).join(" "));
  }
  const byKind = new Map<string, Issue[]>();
  for (const i of r.issues) byKind.set(i.kind, [...(byKind.get(i.kind) ?? []), i]);
  for (const [k, list] of byKind) { console.log(`ISSUE ${k} x${list.length}`); for (const i of list.slice(0, 4)) console.log(`   ${i.date} ${i.msg}`); }
  const rc = Object.entries(r.regChamps).map(([k, v]) => [k, new Set(v).size, v.length] as const);
  console.log(`distinct regional champions: ${rc.map(([k, d, n]) => `${k} ${d}/${n}`).join("  ")}  avg ${(rc.reduce((x, [, d]) => x + d, 0) / Math.max(1, rc.length)).toFixed(2)}`);
  console.log(`lineup problems: ${JSON.stringify(Object.fromEntries(r.lineupProblems))}`);
  console.log(`roster adds during lock: ${r.lockMoves.length}`); for (const m of r.lockMoves.slice(0, 8)) console.log("   " + m);
}
