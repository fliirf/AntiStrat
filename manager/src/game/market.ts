// The AI transfer market between clubs. VCT clubs that want to get better look for an upgrade on
// their weakest starter (same job, clearly better) at other VCT clubs, tier 2 or in free agency;
// the selling club names its price, the player weighs the move, and the buyer must afford fee and
// wage. Most business happens in the offseason (November to the Kickoff lock); a few moves happen
// in the open windows during the season. Clubs in debt sell more easily; poor seasons put ageing,
// out-of-form starters on the transfer list.
import { isImport , wageMarket } from "./subregions";
import { addMsg } from "./inbox";
import { ageOn, daysBetween } from "./dates";
import { REGION_NAMES } from "./data/countries";
import { clubEye, computeCA, marketValue, perceivedPA, wageDemand } from "./player";
import { clamp, type Rng } from "./rng";
import { RULES } from "./rules";
import { projectedYear } from "./finance";
import { clubResponse, MAX_ROSTER, playerDecision, signPlayer, transferWindowOpen, type ContractOffer } from "./transfers";
import { leagueStaff } from "./opens";
import { teamChemistry } from "./sim";
import type { GameState, Player, Team } from "./types";
import { userClubId } from "./world";

const isOffseason = (date: string) => { const m = date.slice(5, 7); return m === "11" || m === "12" || date.slice(5) <= "01-10"; };
const formAvg = (p: Player) => (p.form?.length ? p.form.reduce((a, b) => a + b, 0) / p.form.length : 1);

/**
 * End of season (called before the season's points are reset): how much each AI club wants to
 * shake things up, 0-3. A club that finished well below what its squad promised, a big name that won
 * nothing, or a five without chemistry rebuilds: real top teams overhaul rosters most offseasons
 * (an IGL benched, a star sold, the coach sacked, sometimes a core moving together), which is what
 * stops one squad dominating for years.
 */
export function seasonVerdict(g: GameState, endOfSeason = true) {
  const out: Record<string, number> = {};
  const vct = Object.values(g.teams).filter((t) => !t.tier && t.playerIds.length >= 5);
  const str = (t: Team) => t.starters.reduce((x, id) => x + (g.players[id] ? computeCA(g.players[id]) : 0), 0) / Math.max(1, t.starters.length);
  for (const r of new Set(vct.map((t) => t.region))) {
    const ts = vct.filter((t) => t.region === r);
    const exp = [...ts].sort((a, b) => str(b) - str(a)).map((t) => t.id);
    const act = [...ts].sort((a, b) => b.champPoints - a.champPoints || b.reputation - a.reputation).map((t) => t.id);
    const byRep = [...ts].sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
    for (const t of ts) {
      if (t.id === userClubId(g)) continue;
      const d = act.indexOf(t.id) - exp.indexOf(t.id);
      const bigNoTitle = endOfSeason && byRep.indexOf(t.id) < 3 && !g.comps.some((c) => c.champion === t.id && !c.thirdParty);
      const chem = teamChemistry(g, t.starters);
      const lvl = (d >= 3 ? 1 : 0) + (d >= 6 ? 1 : 0) + (bigNoTitle ? 1 : 0) + (chem < 45 ? 1 : 0);
      if (lvl) out[t.id] = Math.min(3, lvl);
    }
  }
  g.aiRebuild = out;
}

/** A rebuilding club sacks its head coach (the league requires one: a new one is hired at once). */
function sackCoach(g: GameState, rng: Rng, t: Team) {
  const hc = t.staffIds.map((id) => g.staff[id]).find((x) => x?.role === "headCoach");
  if (!hc) return null;
  t.staffIds = t.staffIds.filter((id) => id !== hc.id);
  t.balance -= Math.round(hc.wage / 4);
  leagueStaff(g, rng, t);   // still marked as employed here, so the club does not rehire him
  hc.teamId = null;
  const nu = t.staffIds.map((id) => g.staff[id]).find((x) => x?.role === "headCoach");
  return `${t.name} memecat pelatih kepala ${hc.name}${nu ? ` dan menunjuk ${nu.name}` : ""}.`;
}

/** A club shakes things up: coach, caller, unhappy star, the weakest of the five on the list. */
function shakeUp(g: GameState, rng: Rng, t: Team, lvl: number, offseason: boolean) {
  for (const id of t.playerIds) if (g.players[id]) g.players[id].transferListed = false;
  const news: string[] = [];
  if (rng.chance((offseason ? 0.2 : 0.05) + (offseason ? 0.2 : 0.1) * lvl)) { const m = sackCoach(g, rng, t); if (m) news.push(m); }
  const five = t.starters.map((id) => g.players[id]).filter(Boolean);
  const byVal = [...five].sort((a, b) => computeCA(a) * formAvg(a) - computeCA(b) * formAvg(b));
  // the caller carries the blame for a bad year; the best player wants out of a sinking club
  const igl = five.find((p) => p.primaryRole === "igl");
  if (igl && lvl >= 2 && byVal.indexOf(igl) <= 1 && rng.chance(0.5)) { igl.transferListed = true; news.push(`${igl.handle} (IGL) masuk daftar jual.`); }
  const star = byVal[byVal.length - 1];
  if (star && lvl >= 2 && rng.chance(0.3)) { star.transferListed = true; star.morale = Math.max(0, star.morale - 10); news.push(`${star.handle} minta dilepas.`); }
  for (const p of byVal.slice(0, lvl)) if (rng.chance(0.6)) p.transferListed = true;
  if (news.length && (t.region === g.region || t.reputation >= 6500)) addMsg(g, { from: "Media", kind: "news", subject: `${t.name} bongkar tim`,
    body: `${offseason ? "Musim" : "Hasil event terakhir"} mengecewakan, ${t.name} mulai merombak: ${news.join(" ")}`, link: `/team/${t.id}` });
}

/** Between events: a club that has fallen well short so far reacts before the next one. */
export function midSeasonReview(g: GameState, rng: Rng) {
  seasonVerdict(g, false);
  for (const [id, lvl] of Object.entries(g.aiRebuild ?? {})) { const t = g.teams[id]; if (t && lvl >= 1) shakeUp(g, rng, t, lvl, false); }
}

/** November: clubs put ageing or out-of-form starters, and surplus bench players, on the list;
 * rebuilding clubs list more of their five, sometimes the caller or the star, and change coach. */
export function marketListings(g: GameState, rng: Rng) {
  for (const t of Object.values(g.teams)) {
    if (t.tier || t.id === userClubId(g)) continue;
    const lvl = g.aiRebuild?.[t.id] ?? 0;
    if (lvl) shakeUp(g, rng, t, lvl, true);
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p || p.loan) continue;
      const starter = t.starters.includes(id);
      const age = ageOn(p.birth, g.date);
      const slump = formAvg(p) < 0.93;
      const surplus = !starter && t.playerIds.length > 7;
      const c = (starter ? (slump ? 0.25 : 0.03) + (age >= 28 ? 0.1 : 0) : surplus ? 0.4 : 0.08) + (t.balance < 0 ? 0.1 : 0);
      p.transferListed = p.transferListed && lvl ? true : rng.chance(c);
    }
  }
}

function weakestStarter(g: GameState, t: Team): Player | null {
  const ps = t.starters.map((id) => g.players[id]).filter(Boolean);
  // never replace the only caller with a non-caller
  const igls = ps.filter((p) => p.primaryRole === "igl");
  const pool = ps.filter((p) => !(p.primaryRole === "igl" && igls.length === 1));
  return pool.sort((a, b) => clubEye(a, g.date, t.id) * formAvg(a) - clubEye(b, g.date, t.id) * formAvg(b))[0] ?? null;
}

/** One club's attempt at an upgrade. Returns the description of the move, or null. */
export function tryUpgrade(g: GameState, rng: Rng, buyer: Team): string | null {
  const lvl = g.aiRebuild?.[buyer.id] ?? 0;
  // a rebuilding club replaces a caller it has put on the list with another caller
  const listedIgl = lvl >= 2 ? buyer.starters.map((id) => g.players[id]).find((p) => p?.primaryRole === "igl" && p.transferListed) : undefined;
  const w = listedIgl ?? weakestStarter(g, buyer);
  if (!w || buyer.playerIds.length >= MAX_ROSTER) return null;
  // clubs buy for the next seasons, not for today: promise counts, age costs (clubEye)
  const wCA = computeCA(w), wEye = clubEye(w, g.date, buyer.id);
  const imports = buyer.playerIds.filter((id) => isImport(g, g.players[id], buyer)).length;
  // a club that is rebuilding settles for a smaller step up, and takes several of them
  const need = Math.max(1, 4 + (buyer.aiStyle === "agresif" ? 0 : 2) - 2 * lvl);
  // a title makes a squad's players hot property: rivals bid for them, and winners' wages are hard to
  // keep paying, so a champion rarely keeps the whole five for long
  const champs = new Set((g.archive ?? []).filter((e) => (e.kind === "league" || e.kind === "event") && e.season >= g.season - (isOffseason(g.date) ? 1 : 0)).map((e) => e.champion));
  const cands = Object.values(g.players).filter((p) => {
    if (p.teamId === buyer.id || p.teamId === g.userTeamId || p.loan || p.academyOf || p.inactiveUntil || p.preContract) return false;
    // a player who just moved is not sold on again within the same window
    if (p.teamId && p.contract && daysBetween(p.contract.start, g.date) < 150) return false;
    if (ageOn(p.birth, g.date) < RULES.minAge) return false;
    if (isImport(g, p, buyer) && imports >= 2) return false;
    if (listedIgl ? p.primaryRole !== "igl" : p.cls !== w.cls && p.primaryRole !== "flex") return false;
    const from = p.teamId ? g.teams[p.teamId] : null;
    if (from && (from.tier === 3 || from.academyOf)) return false;
    // a settled club does not sell an unlisted starter to a direct rival; the big moves come from
    // clubs that are rebuilding (their listed players) or from abroad
    if (from && !from.tier && from.region === buyer.region && from.starters.includes(p.id) && !p.transferListed && !g.aiRebuild?.[from.id] && !champs.has(from.id)) return false;
    return computeCA(p) >= wCA - 6 && clubEye(p, g.date, buyer.id) >= wEye + need;
  });
  if (!cands.length) return null;
  // the best few by quality, cheaper and listed players a little more likely
  // a club that just bought from a rebuilding side often takes a teammate too (a core moving together)
  const core = (p: Player) => (p.teamId && p.teamId === buyer.lastFrom && buyer.lastBuy && daysBetween(buyer.lastBuy, g.date) < 30 ? 8 : 0);
  const ranked = cands.map((p) => ({ p, s: clubEye(p, g.date, buyer.id) + (p.transferListed ? 6 : 0) + (p.teamId ? 0 : 4) + (p.teamId && champs.has(p.teamId) ? 6 : 0) + core(p) + rng.range(-5, 5) })).sort((a, b) => b.s - a.s).slice(0, 4);
  for (const { p } of ranked) {
    const from = p.teamId ? g.teams[p.teamId] : null;
    let fee = 0;
    if (from) {
      const value = marketValue(p, g.date);
      // a club in debt takes less; a club never sells two starters in one window to the same buyer
      const ask = clubResponse(g, p, Math.round(value * (from.balance < 0 ? 0.85 : 1) / 5000) * 5000);
      fee = ask.ok ? Math.round(value * (from.balance < 0 ? 0.85 : 1) / 5000) * 5000 : ask.counter ?? Infinity;
      if (from.starters.includes(p.id) && from.playerIds.length <= 6 && !isOffseason(g.date)) continue;
    }
    const wage = Math.max(p.contract?.wage ?? 0, wageDemand(p, g.date, buyer.reputation, wageMarket(buyer)));
    const offer: ContractOffer = { wage: Math.round(wage * rng.range(1.0, 1.15) / 1000) * 1000, years: rng.int(1, 3), signingBonus: 0, buyout: marketValue(p, g.date) * 2, starter: true, streaming: false };
    // the buyer keeps a cushion after the fee, and the new wage must fit its budget unless the
    // club is rich enough to run a loss for a while
    if (!Number.isFinite(fee) || buyer.balance - fee < offer.wage * 0.5) continue;
    const room = projectedYear(g, buyer).net + (buyer.balance - fee) / 3 + (w.contract?.wage ?? 0) * (buyer.playerIds.length > 7 ? 1 : 0);
    if (room < offer.wage) continue;
    if (!playerDecision(g, p, buyer, offer).ok && !rng.chance(0.25)) continue;
    signPlayer(g, rng, p, buyer, fee, offer);
    buyer.starters = buyer.starters.filter((id) => id !== w.id);
    if (!buyer.starters.includes(p.id)) buyer.starters.push(p.id);
    w.transferListed = true;
    buyer.lastBuy = g.date;
    buyer.lastFrom = from?.id;
    return `${buyer.name} merekrut ${p.handle}${from ? ` dari ${from.name}` : " (agen bebas)"}${fee ? ` senilai $${Math.round(fee / 1000)}rb` : ""}; ${w.handle}${listedIgl ? " (IGL)" : ""} turun ke bangku cadangan.`;
  }
  return null;
}

/** Room on a VCT roster for a prospect: a club with a full five signs the best teenager it believes in
 * as sixth or seventh man, so the next generation is already inside when a veteran fades. */
export function signProspect(g: GameState, rng: Rng, t: Team): string | null {
  if (t.playerIds.length < 6 || t.playerIds.length >= 8 || t.balance < 150000) return null;
  const young = t.playerIds.filter((id) => ageOn(g.players[id].birth, g.date) <= 20 && !t.starters.includes(id)).length;
  if (young >= (t.aiStyle === "pengembang" ? 2 : 1)) return null;
  const cands = Object.values(g.players).filter((p) => {
    const a = ageOn(p.birth, g.date);
    if (a < RULES.minAge || a > 20 || p.academyOf || p.loan || p.inactiveUntil || p.preContract || p.teamId === g.userTeamId) return false;
    const from = p.teamId ? g.teams[p.teamId] : null;
    if (from && (from.tier !== 2 || from.academyOf || from.playerIds.length <= 5 || from.id === userClubId(g))) return false;
    if (isImport(g, p, t)) return false;
    return computeCA(p) >= 130 && perceivedPA(p, t.id) >= 155;
  }).map((p) => ({ p, s: clubEye(p, g.date, t.id) + rng.range(-4, 4) })).sort((a, b) => b.s - a.s).slice(0, 3);
  for (const { p } of cands) {
    const from = p.teamId ? g.teams[p.teamId] : null;
    const value = marketValue(p, g.date);
    const ask = from ? clubResponse(g, p, value) : { ok: true as const };
    const fee = from ? (ask.ok ? value : ask.counter ?? Infinity) : 0;
    const offer: ContractOffer = { wage: Math.max(50000, wageDemand(p, g.date, t.reputation)), years: rng.int(2, 3), signingBonus: 0, buyout: value * 2.5, starter: false, streaming: false };
    if (!Number.isFinite(fee) || t.balance - fee < offer.wage * 1.5) continue;
    if (!playerDecision(g, p, t, offer).ok && !rng.chance(0.35)) continue;
    signPlayer(g, rng, p, t, fee, offer);
    return `${t.name} mengontrak talenta muda ${p.handle} (${ageOn(p.birth, g.date)} th)${from ? ` dari ${from.name}` : ""}.`;
  }
  return null;
}

/** Daily market for AI clubs. */
export function aiMarketDay(g: GameState, rng: Rng) {
  if (g.date.slice(5) === "11-02") marketListings(g, rng);
  if (!transferWindowOpen(g).open) return;
  const off = isOffseason(g.date);
  const y = new Date(`${g.date}T00:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
  if (!off && g.comps.some((c) => c.kind === "league" && !c.thirdParty && c.end === y.toISOString().slice(0, 10))) midSeasonReview(g, rng);
  if (rng.chance(off ? 0.6 : 0.12)) {
    const t = rng.pick(Object.values(g.teams).filter((x) => !x.tier && x.id !== userClubId(g)));
    const news = t && signProspect(g, rng, t);
    if (news && t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: news, body: news, link: `/team/${t.id}` });
  }
  const teams = Object.values(g.teams).filter((t) => !t.tier && t.id !== userClubId(g) && t.playerIds.length >= 5 &&
    (!t.lastBuy || daysBetween(t.lastBuy, g.date) > (off ? (g.aiRebuild?.[t.id] ? 6 : 20) : 60)));
  const reacting = !off && teams.some((t) => g.aiRebuild?.[t.id]);
  const tries = off ? (rng.chance(0.6) ? rng.int(1, 3) : 0) : rng.chance(reacting ? 0.3 : 0.05) ? 1 : 0;
  for (let i = 0; i < tries && teams.length; i++) {
    // ambitious clubs (rich, aggressive, or with a big reputation to defend) shop first
    const b = rng.weighted(teams.map((t) => [t, clamp(t.balance / 1e6, 0.2, 3) * (t.aiStyle === "agresif" ? 1.6 : t.aiStyle === "hemat" ? 0.6 : 1) * (0.5 + t.reputation / 10000) * (off ? 1 + (g.aiRebuild?.[t.id] ?? 0) : g.aiRebuild?.[t.id] ? 6 : 1)] as [Team, number]));
    teams.splice(teams.indexOf(b), 1);
    const move = tryUpgrade(g, rng, b);
    if (!move) continue;
    const big = b.reputation >= 6500;
    if (b.region === g.region || big) addMsg(g, { from: "Media", kind: "news", subject: move.split(";")[0],
      body: `${move}${b.region !== g.region ? ` (${REGION_NAMES[b.region]})` : ""}`, link: `/team/${b.id}` });
  }
}
