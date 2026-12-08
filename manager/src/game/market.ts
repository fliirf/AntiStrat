// The AI transfer market between clubs. VCT clubs that want to get better look for an upgrade on
// their weakest starter (same job, clearly better) at other VCT clubs, tier 2 or in free agency;
// the selling club names its price, the player weighs the move, and the buyer must afford fee and
// wage. Most business happens in the offseason (November to the Kickoff lock); a few moves happen
// in the open windows during the season. Clubs in debt sell more easily; poor seasons put ageing,
// out-of-form starters on the transfer list.
import { addMsg } from "./inbox";
import { ageOn, daysBetween } from "./dates";
import { REGION_NAMES } from "./data/countries";
import { computeCA, marketValue, wageDemand } from "./player";
import { clamp, type Rng } from "./rng";
import { RULES } from "./rules";
import { projectedYear } from "./finance";
import { clubResponse, MAX_ROSTER, playerDecision, signPlayer, transferWindowOpen, type ContractOffer } from "./transfers";
import type { GameState, Player, Team } from "./types";

const isOffseason = (date: string) => { const m = date.slice(5, 7); return m === "11" || m === "12" || date.slice(5) <= "01-10"; };
const formAvg = (p: Player) => (p.form?.length ? p.form.reduce((a, b) => a + b, 0) / p.form.length : 1);

/** November: clubs put ageing or out-of-form starters, and surplus bench players, on the list. */
export function marketListings(g: GameState, rng: Rng) {
  for (const t of Object.values(g.teams)) {
    if (t.tier || t.id === g.userTeamId) continue;
    for (const id of t.playerIds) {
      const p = g.players[id];
      if (!p || p.loan) continue;
      const starter = t.starters.includes(id);
      const age = ageOn(p.birth, g.date);
      const slump = formAvg(p) < 0.93;
      const surplus = !starter && t.playerIds.length > 7;
      const c = (starter ? (slump ? 0.25 : 0.03) + (age >= 28 ? 0.1 : 0) : surplus ? 0.4 : 0.08) + (t.balance < 0 ? 0.1 : 0);
      p.transferListed = rng.chance(c);
    }
  }
}

function weakestStarter(g: GameState, t: Team): Player | null {
  const ps = t.starters.map((id) => g.players[id]).filter(Boolean);
  // never replace the only caller with a non-caller
  const igls = ps.filter((p) => p.primaryRole === "igl");
  const pool = ps.filter((p) => !(p.primaryRole === "igl" && igls.length === 1));
  return pool.sort((a, b) => computeCA(a) * formAvg(a) - computeCA(b) * formAvg(b))[0] ?? null;
}

/** One club's attempt at an upgrade. Returns the description of the move, or null. */
export function tryUpgrade(g: GameState, rng: Rng, buyer: Team): string | null {
  const w = weakestStarter(g, buyer);
  if (!w || buyer.playerIds.length >= MAX_ROSTER) return null;
  const wCA = computeCA(w);
  const imports = buyer.playerIds.filter((id) => g.players[id].residency !== buyer.region).length;
  const need = 4 + (buyer.aiStyle === "agresif" ? 0 : 2);
  const cands = Object.values(g.players).filter((p) => {
    if (p.teamId === buyer.id || p.teamId === g.userTeamId || p.loan || p.academyOf || p.inactiveUntil || p.preContract) return false;
    // a player who just moved is not sold on again within the same window
    if (p.teamId && p.contract && daysBetween(p.contract.start, g.date) < 150) return false;
    if (ageOn(p.birth, g.date) < RULES.minAge) return false;
    if (p.residency !== buyer.region && imports >= 2) return false;
    if (p.cls !== w.cls && p.primaryRole !== "flex") return false;
    const from = p.teamId ? g.teams[p.teamId] : null;
    if (from && (from.tier === 3 || from.academyOf)) return false;
    return computeCA(p) >= wCA + need;
  });
  if (!cands.length) return null;
  // the best few by quality, cheaper and listed players a little more likely
  const ranked = cands.map((p) => ({ p, s: computeCA(p) + (p.transferListed ? 6 : 0) + (p.teamId ? 0 : 4) + rng.range(-5, 5) })).sort((a, b) => b.s - a.s).slice(0, 4);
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
    const wage = Math.max(p.contract?.wage ?? 0, wageDemand(p, g.date, buyer.reputation));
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
    return `${buyer.name} merekrut ${p.handle}${from ? ` dari ${from.name}` : " (agen bebas)"}${fee ? ` senilai $${Math.round(fee / 1000)}rb` : ""}; ${w.handle} turun ke bangku cadangan.`;
  }
  return null;
}

/** Daily market for AI clubs. */
export function aiMarketDay(g: GameState, rng: Rng) {
  if (g.date.slice(5) === "11-02") marketListings(g, rng);
  if (!transferWindowOpen(g).open) return;
  const off = isOffseason(g.date);
  const teams = Object.values(g.teams).filter((t) => !t.tier && t.id !== g.userTeamId && t.playerIds.length >= 5 &&
    (!t.lastBuy || daysBetween(t.lastBuy, g.date) > (off ? 20 : 60)));
  const tries = off ? (rng.chance(0.6) ? rng.int(1, 3) : 0) : rng.chance(0.05) ? 1 : 0;
  for (let i = 0; i < tries && teams.length; i++) {
    // ambitious clubs (rich, aggressive, or with a big reputation to defend) shop first
    const b = rng.weighted(teams.map((t) => [t, clamp(t.balance / 1e6, 0.2, 3) * (t.aiStyle === "agresif" ? 1.6 : t.aiStyle === "hemat" ? 0.6 : 1) * (0.5 + t.reputation / 10000)] as [Team, number]));
    teams.splice(teams.indexOf(b), 1);
    const move = tryUpgrade(g, rng, b);
    if (!move) continue;
    const big = b.reputation >= 6500;
    if (b.region === g.region || big) addMsg(g, { from: "Media", kind: "news", subject: move.split(";")[0],
      body: `${move}${b.region !== g.region ? ` (${REGION_NAMES[b.region]})` : ""}`, link: `/team/${b.id}` });
  }
}
