// The game clock: one call = one day. Weekly training and development, monthly finances and
// reports, competitions progressing into playoffs and international events, AI transfers.
import { ownerAfterMatch, ownerDaily, ownerMonthly, setTarget, trust, trustShown } from "./owner";
import { fanMerchMul } from "./board";
import { buildSeason, seasonEnd } from "./calendar";
import { standings } from "./competition";
import { addDays, ageOn, toDate, weekday } from "./dates";
import { MAP_POOL } from "./data/agents";
import { COUNTRIES } from "./data/countries";
import { addMsg, ledger, newId } from "./inbox";
import { clubDividends, clubFinanceReview } from "./clubfinance";
import { FIN, milestonePay, monthlyFlows, projectedYear } from "./finance";
import { agendaDaily, openAgenda, settleDue } from "./agenda";
import { closeWeek, daily, fade, trainFactor, trainingDay } from "./daily";
import { recordCards } from "./gameplan";
import { planOf, type WeekPlan } from "./programs";
import { patchMonthly } from "./meta";
import { acceptJob, careerDaily, careerSeasonEnd, founderCrisis, isFounder, managerRep, sack, switchTo } from "./career";
import { staffMarketTopUp } from "./staffmarket";
import { userClubId } from "./world";
import { jobsDaily, jobsWeekly, takePendingMove } from "./jobs";
import { leadershipWeekly } from "./leadership";
import { wellbeingWeekly } from "./wellbeing";
import { contentMonthly, contentWeekly } from "./content";
import { previewDaily, previewSeasonEnd } from "./preview";
import { formSeason, formWeekly } from "./form";
import { foldCareerMaps } from "./legends";
import { clubFx, infraDaily, infraMonthly, infraUpkeep, infraWeekly } from "./infra";
import { academyAttention, academyDaily, academyIntake, academyMonthly, academyPlayers, ensureAcademyTeam } from "./academy";
import { youthDaily, youthSeasonStart } from "./youth";
import { loansDaily, staffContractsDaily } from "./loans";
import { bracketOrder, CUP12, CUP12_LABELS, DOUBLE8, GSL_DAYS, GSL_GROUPS, gslNodes, gslPlacing, gslSeeds, KICKOFF, KICKOFF_WINNERS, nodeWinner, progressBracket } from "./brackets";
import { applyHosts, recordComp } from "./history";
import { RULES } from "./rules";
import { circuitDaily } from "./circuit";
import { aiLineups, aiMatchdayLineup } from "./lineups";
import { aiMarketDay, seasonVerdict } from "./market";
import { analystReport, prepDaily } from "./prep";
import { progressThirdParty, startThirdParty, thirdPartyComps } from "./thirdparty";
import { awardsSeries, seasonAwards } from "./awards";
import { gprSeries, gprWeekly } from "./gpr";
import { leagueStaff, opensDaily, opensSeasonStart } from "./opens";
import { progressTier2, scheduleTier2 } from "./tier2events";
import { isHomeResident, isImport, MIN_LANE_RESIDENTS, opensCycleOfFixture, teamHome } from "./subregions";
import { play as lightSeries } from "./challengers";
import { promisesDaily } from "./promises";
import { travelDaily } from "./travel";
import { socialAfterMatch, socialDaily, socialFinal } from "./social";
import { seasonChurn, tier2Monthly } from "./orgs";
import { enrichSeries } from "./boxscore";
import { fillUserSquad, ownerTargetsTier2 } from "./t2career";
import { challengersDaily, ensureChallengers, promoteRelegate, setUserSeriesHook } from "./challengers";
import { isProspect, openCircuitMonthly, openCircuitWeekly, retirementWarnings, seasonRegens, seasonRetirements } from "./lifecycle";
import { bigStageAftermath, devFactors, LEVEL, paDrift, perfMorale, recordMap, recordSeries, statBias } from "./growth";
import { fansAfterMatch, fansEvent, fansMonthly } from "./board";
import { rotateMapPool } from "./maps";
import { agentPlayed, playbookMaps, seasonTraits, skillWeekly, skillsMonthly } from "./skills";
import { mediaAfterMatch, mediaDaily, resolvePress } from "./media";
import { resolveSponsor, sponsorAfterMatch, sponsorHours, sponsorsMonthly, sponsorsSeasonEnd, sponsorsWelcome } from "./sponsors";
import { ATTR_LABEL, computeCA, marketValue, roleWeights } from "./player";
import { Rng, clamp } from "./rng";
import { autoVeto, lineupFor, simulateSeriesLocal } from "./sim";
import { defaultTactics } from "./tactics";
import { clubResponse, playerDecision, refillStarters, releasePlayer, signPlayer, transferWindowOpen } from "./transfers";
import type { AttrKey, ChSeries, Competition, Fixture, GameState, Player, RegionId, SeriesResult, Staff, Team } from "./types";
import { ATTR_KEYS } from "./types";
import { ensureInternationalTeams, ensureWorldLeagues, leagueTeams, pairKey, ownerTargets } from "./world";

const MECH: AttrKey[] = ["aim", "reaksi", "spray", "headshot", "movement", "operator"];
const TACT: AttrKey[] = ["gameSense", "positioning", "utility", "trading", "timing", "mapAwareness"];
const MENT: AttrKey[] = ["composure", "clutch", "teamwork", "komunikasi", "leadership"];

export interface DayResult { stop: null | "match" | "inbox" | "prep" | "agenda" | "gameover" }

const teamStaff = (g: GameState, t: Team) => t.staffIds.map((id) => g.staff[id]).filter(Boolean) as Staff[];
const staffOf = (g: GameState, t: Team, role: Staff["role"]) => teamStaff(g, t).filter((s) => s.role === role);

// ---------------------------------------------------------------- series results

export function applySeries(g: GameState, f: Fixture, res: SeriesResult) {
  const home = g.teams[f.home], away = g.teams[f.away];
  const winTeam = res.winner === 0 ? home : away;
  const loseTeam = res.winner === 0 ? away : home;
  f.result = { score: res.score, winner: winTeam.id, maps: res.maps.map((m) => ({ map: m.map, score: m.score })), engine: res.engine };
  const comp = g.comps.find((c) => c.id === f.compId);
  enrichSeries(g, res, f.id);
  const tier2 = /^(ch|t2)-/.test(f.compId);   // a tier-2 career's own matches: no VCT ranking or awards
  if (!tier2) { gprSeries(g, f); awardsSeries(g, f, res); }
  if (comp && comp.kind === "event" && (f.round === "Final" || f.round === "Grand Final")) socialFinal(g, f, comp.name);
  if (comp?.tier2) scheduleTier2(g, comp);
  const level = /^(ch|t2)-/.test(f.compId) ? LEVEL.challengers : comp?.id.startsWith("champions") ? LEVEL.champions : comp?.id.startsWith("masters") ? LEVEL.masters : f.group ? LEVEL.league : LEVEL.playoff;
  res.maps.forEach((m) => {
    const mapWinner = m.score[0] > m.score[1] ? 0 : 1;
    res.lineups.forEach((lu, side) => {
      for (const id of lu) {
        const p = g.players[id];
        const b = m.box[id];
        if (!p || !b) continue;
        const s = p.stats;
        s.maps++; s.rounds += m.rounds.length; s.k += b.k; s.d += b.d; s.fk += b.fk; s.fd += b.fd; s.kast += b.kast; s.clutchWon += b.clutchWon; s.a = (s.a ?? 0) + (b.a ?? 0); s.dmg = (s.dmg ?? 0) + (b.dmg ?? 0); s.acs = (s.acs ?? 0) + (b.acs ?? 0);
        if (side === mapWinner) s.mapsWon++;
        recordMap(p, b, m.rounds.length, level);
        p.maps[m.map] = clamp((p.maps[m.map] ?? 8) + 0.15, 1, 20);
        agentPlayed(g, p, m.agents[id] && m.agents[id] !== "?" ? m.agents[id] : "");
      }
    });
    for (const t of [home, away]) t.tactics.familiarity[m.map] = clamp((t.tactics.familiarity[m.map] ?? 50) + 1, 0, 100);
  });
  res.lineups.forEach((lu, side) => {
    const won = side === res.winner;
    const t = side === 0 ? home : away;
    for (const id of t.playerIds) {
      const p = g.players[id];
      const played = lu.includes(id);
      if (played) {
        recordSeries(p, won);
        if (!f.group) bigStageAftermath(p, won, /Final$/.test(f.round), Math.max(...res.score) - Math.min(...res.score) >= 2);
      }
      p.morale = clamp(p.morale + (won ? (played ? 5 : 2) : (played ? -5 : -2)), 0, 100);
      if (played) p.fatigue = clamp(p.fatigue + 6, 0, 100);
    }
    for (let i = 0; i < lu.length; i++) for (let j = i + 1; j < lu.length; j++) {
      const k = pairKey(lu[i], lu[j]);
      g.chemistry[k] = clamp((g.chemistry[k] ?? 30) + 1.5, 0, 100);
    }
  });
  winTeam.reputation = clamp(winTeam.reputation + 40, 500, 10000);
  loseTeam.reputation = clamp(loseTeam.reputation - 20, 500, 10000);
  winTeam.fans += 1500;
  if (f.group) winTeam.champPoints += 1;
  const user = g.userTeamId;
  if (f.home === user || f.away === user) {
    g.reports[f.id] = res;
    for (const m of res.maps) recordCards(g.teams[user], f.home === user ? 0 : 1, m.rounds);
    const keys = Object.keys(g.reports);
    if (keys.length > 14) delete g.reports[keys[0]];
    const won = winTeam.id === user;
    sponsorAfterMatch(g, won);
    if (won) {
      const lu = res.lineups[f.home === user ? 0 : 1];
      const wb = lu.reduce((s, id) => s + (g.players[id]?.contract?.winBonus ?? 0), 0);
      if (wb) { g.teams[user].balance -= wb; ledger(g, "Bonus kemenangan", -wb, `${lu.length} pemain`); }
    }
    mediaAfterMatch(g, f.id, won);
    socialAfterMatch(g, f, res);
    fansAfterMatch(g, won, !f.group);
    const opp = won ? loseTeam : winTeam;
    ownerAfterMatch(g, opp, won, !f.group);
    const sc = won ? `${Math.max(...res.score)}-${Math.min(...res.score)}` : `${Math.min(...res.score)}-${Math.max(...res.score)}`;
    addMsg(g, {
      from: "Analis tim", kind: "match", subject: `${won ? "Menang" : "Kalah"} ${sc} melawan ${opp.name}`,
      body: res.maps.map((m) => `${m.map}: ${f.home === user ? m.score[0] : m.score[1]}-${f.home === user ? m.score[1] : m.score[0]}`).join(" · "),
      link: `/match/${f.id}`,
    });
  }
}

// ---------------------------------------------------------------- development

function coachFactor(g: GameState, t: Team | null, p: Player, focusKind: "mech" | "tact" | "general", attention: number) {
  if (!t) return 0.95;
  const aim = staffOf(g, t, "aimCoach")[0], tac = staffOf(g, t, "tacticalCoach")[0], hc = staffOf(g, t, "headCoach")[0];
  const young = ageOn(p.birth, g.date) <= 21;
  let attr = 6;
  if (focusKind === "mech") attr = aim?.attrs.latihMekanik ?? 6;
  else if (focusKind === "tact") attr = tac?.attrs.latihTaktik ?? 6;
  else attr = ((aim?.attrs.latihMekanik ?? 6) + (tac?.attrs.latihTaktik ?? 6) + (hc?.attrs.taktik ?? 6)) / 3;
  if (young && aim?.attrs.latihMuda) attr = (attr * 2 + aim.attrs.latihMuda) / 3;
  return 0.8 + 0.02 * attr * attention;
}

// Age curve from the real DB (rating gain per season relative to age 21: 17 3.7, 18 2.7, 19 1.9, 20 1.4,
// 22 0.7, 23 0.5, 24 0.35, 25 0.25, 27 0.13), square-rooted because the raw curve includes regression to the mean
// (less so from 23, where the root kept players improving into their late twenties).
const AGE_REL: Record<number, number> = { 16: 4.2, 17: 3.7, 18: 2.7, 19: 1.9, 20: 1.4, 21: 1, 22: 0.7, 23: 0.5, 24: 0.35, 25: 0.25, 26: 0.18, 27: 0.13, 28: 0.09 };
/** Mechanics lost per year for every year past 25 (attribute points, before professionalism). */
const AGE_DECLINE = 0.6;
const AGE_F = (a: number) => Math.pow(AGE_REL[clamp(a, 16, 28)] ?? 0.06, a >= 23 ? 0.75 : 0.5);

export const planSummary = (t: Team): WeekPlan => planOf(t.tactics.training.week.flat(), t.tactics.training.intensity);

export const trainingHours = (t: Team) => Math.round(planSummary(t).load * 1.4);

function developPlayer(g: GameState, rng: Rng, p: Player, t: Team | null, plan: (WeekPlan & { vol?: number }) | null, attention: number) {
  const a = ageOn(p.birth, g.date);
  const ca = computeCA(p);
  const focus = p.focus ?? "umum";
  const focusKind = focus === "aim" ? "mech" : focus === "utility" || focus === "komunikasi" || focus === "peran" ? "tact" : "general";
  const gap = p.pa > ca ? Math.pow((p.pa - ca) / p.pa, 0.7) : 0;
  const fProf = 0.6 + 0.04 * p.hidden.profesionalisme;
  const fCoach = coachFactor(g, t, p, focusKind, attention);
  const fLawan = t ? 1.0 : 0.82;
  // match experience and performance come from this week's maps (official, Challengers, scrims)
  const mf = devFactors(p, !!t && t.starters.includes(p.id));
  const fXp = t || p.academyOf || p.oqTeam ? mf.xpF : 0.5;
  const fPerf = mf.perfF, fResult = mf.result;
  const bias = statBias(p);
  const hours = plan ? plan.load * 1.4 : 40;
  const fBeban = (p.fatigue > 70 ? 0.7 : 1) * (hours > 50 ? 0.88 : 1) * (focus === "istirahat" ? 0.4 : 1);
  const fMorale = 0.8 + 0.3 * (p.morale / 100);
  const fx = t ? clubFx(g, t) : null;
  const fFas = !fx ? 1 : focusKind === "mech" ? fx.mech : focusKind === "tact" ? fx.tact : (fx.mech + fx.tact) / 2;
  // the user's own squad: how much was really trained this week, how well, and how hard he was pushed
  const own = t?.id === g.userTeamId && !g.unemployed && !!g.daily && !p.academyOf;
  const fTrain = fProf * fCoach * fBeban * fFas * (plan?.vol ?? 1) * (own ? trainFactor(g, p) : 1);
  const fix = own && g.daily!.fix && g.daily!.fix.until >= g.date ? g.daily!.fix.attrs : null;
  // training ~50%, match experience ~30%, performance vs expectation ~20%
  const fDev = 0.5 * fTrain + 0.3 * fXp + 0.2 * fPerf;
  let dCA = 0.25 * AGE_F(a) * gap * fDev * fLawan * fResult * fMorale;
  if (ca + dCA > p.pa) dCA = Math.max(0, p.pa - ca);
  // distribute to attributes: weights from role and training focus
  const w = roleWeights(p.cls, p.primaryRole === "igl");
  const gw = {} as Record<AttrKey, number>;
  for (const k of ATTR_KEYS) {
    let x = w[k];
    if (MECH.includes(k)) x *= (fx?.tilt ?? 1) * (focus === "aim" ? 3 : 1) * (plan ? 0.6 + plan.mech / 6 : 1) * (a >= 26 ? 0 : 1);
    if (TACT.includes(k)) x *= (focus === "utility" ? 3 : 1) * (plan ? 0.6 + plan.tact / 8 : 1) * (a >= 31 ? 0.3 : 1);
    if (MENT.includes(k)) x *= focus === "komunikasi" ? 3 : 1;
    if (focus === "peran" && w[k] > 1.3) x *= 2.5;
    if (fix?.includes(k)) x *= 1.8;
    x *= bias[k] ?? 1;
    gw[k] = x;
  }
  const sw = ATTR_KEYS.reduce((s, k) => s + w[k], 0);
  const swg = ATTR_KEYS.reduce((s, k) => s + w[k] * gw[k], 0) || 1;
  const c = (dCA * sw) / (10 * swg);
  for (const k of ATTR_KEYS) p.attrs[k] = clamp(p.attrs[k] + c * gw[k] * rng.range(0.6, 1.4), 1, 20);
  if (t || p.academyOf) {
    p.morale = clamp(p.morale + perfMorale(mf.perfAvg), 0, 100);
    const paDelta = paDrift(p);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    // the weekly breakdown is shown for your own squad and academy (kept off other players to keep saves small)
    if (t?.id === g.userTeamId || p.academyOf || p.loan) p.devNote = { date: g.date, train: r2(fTrain), xp: r2(fXp), perf: r2(fPerf), result: r2(fResult), dCA: r2(dCA), perfAvg: mf.perfAvg === null ? null : r2(mf.perfAvg), paDelta };
  }
  p.devWeek = undefined;
  // ageing: mechanics fade from 26, slowed by professionalism
  if (a >= 26) {
    const dec = (AGE_DECLINE * (a - 25) / 52) * (1 - p.hidden.profesionalisme / 40);
    for (const k of MECH) p.attrs[k] = clamp(p.attrs[k] - dec * rng.range(0.5, 1.5), 1, 20);
    p.attrs.reaksi = clamp(p.attrs.reaksi - dec * 0.5, 1, 20);
  }
}

function weeklyTraining(g: GameState, rng: Rng, t: Team) {
  // the user's team trained day by day (daily.ts); only growth and injuries are settled weekly
  const mine = t.id === g.userTeamId && !g.unemployed;
  const plan: WeekPlan & { vol?: number } = mine ? closeWeek(g) : planSummary(t);
  const fx = clubFx(g, t);
  const players = t.playerIds.map((id) => g.players[id]);
  // attention units: individual focus costs 2, general 1; each coach has 5 units
  const units = players.reduce((s, p) => s + (p.focus && p.focus !== "umum" ? 2 : 1) + (p.skillFocus ? 1 : 0), 0);
  const coaches = teamStaff(g, t).filter((s) => s.role === "aimCoach" || s.role === "tacticalCoach").length;
  // sponsor obligations eat into coaching time and rest
  const oblig = t.id === g.userTeamId ? sponsorHours(g) : 0;
  const attention = clamp((coaches * 5 + 2) / Math.max(1, units), 0.4, 1) * (1 - oblig * 0.012);
  for (const p of players) developPlayer(g, rng, p, t, plan, attention);
  for (const p of players) skillWeekly(g, rng, p, coachFactor(g, t, p, "tact", attention), t.id === g.userTeamId);
  playbookMaps(t, g, plan.playbook);
  // AI clubs settle around 30 fatigue, like a user team on a balanced programme (daily.ts fatigueDay)
  const perf = staffOf(g, t, "performanceCoach")[0];
  if (!mine) for (const p of players) {
    const injured = p.injuryUntil && p.injuryUntil > g.date;
    p.fatigue = clamp(p.fatigue + (injured ? -15 : (36 - p.fatigue) * 0.6), 0, 100);
  }
  // playbook familiarity and chemistry
  if (!mine) for (const m of MAP_POOL) {
    const f = t.tactics.familiarity[m] ?? 50;
    t.tactics.familiarity[m] = clamp(f + (plan.playbook * 0.8 * fx.playbook + plan.scrims * 0.4 * fx.scrim) * (t.tactics.training.intensity / 60) - fade(f) * 7, 0, 100);
  }
  if (!mine) for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    const a = players[i], b = players[j];
    const share = a.languages.some((l) => b.languages.includes(l));
    const fBahasa = share ? (a.languages.includes("en") && b.languages.includes("en") && !a.languages.some((l) => l !== "en" && b.languages.includes(l)) ? 0.7 : 1) : 0.4;
    const both = t.starters.includes(a.id) && t.starters.includes(b.id) ? 1 : 0.5;
    const k = pairKey(a.id, b.id);
    g.chemistry[k] = clamp((g.chemistry[k] ?? 30) + 0.8 * plan.scrims * 0.35 * fBahasa * both * fx.scrim, 0, 100);
  }
  // injuries (RSI)
  const prevent = perf?.attrs.cegahCedera ?? 4;
  for (const p of players) {
    if (p.injuryUntil && p.injuryUntil > g.date) continue;
    const risk = (0.0015 + p.hidden.rawanCedera * 0.0003 + Math.max(0, p.fatigue - 50) / 100 * 0.03 - prevent * 0.00008) * fx.injury;
    if (rng.chance(Math.max(0.0005, risk))) {
      const weeks = rng.int(1, 6);
      p.injuryUntil = addDays(g.date, weeks * 7);
      p.injuryNote = rng.pick(["Cedera pergelangan (RSI)", "Nyeri punggung", "Tendinitis jari", "Kelelahan berat"]);
      if (t.id === g.userTeamId) addMsg(g, { from: "Performance Center", kind: "staff", important: true,
        subject: `${p.handle} cedera ${weeks} minggu`, body: `${p.injuryNote}. Perkiraan kembali ${p.injuryUntil}. Beban latihan dan fatigue tinggi menaikkan risiko cedera.`, link: `/player/${p.id}` });
    }
  }
}

// ---------------------------------------------------------------- weekly / monthly

function weekly(g: GameState, rng: Rng) {
  const user = g.teams[g.userTeamId];
  emergencyFill(g, rng);
  aiLineups(g);
  for (const t of Object.values(g.teams)) if (t.academyOf !== g.userTeamId && t.tier !== 3) weeklyTraining(g, rng, t);
  openCircuitWeekly(g);
  for (const p of Object.values(g.players)) if (isProspect(p)) developPlayer(g, rng, p, null, null, 0.6);
  for (const p of Object.values(g.players)) if (p.loan && p.teamId && g.teams[p.teamId].starters.includes(p.id)) developPlayer(g, rng, p, g.teams[p.teamId], null, 0.35);
  const userPlan = planSummary(user);
  for (const p of academyPlayers(g)) if (!p.loan) developPlayer(g, rng, p, user, userPlan, academyAttention(g, p));
  infraWeekly(g, rng);
  // morale drift
  for (const t of Object.values(g.teams)) for (const id of t.playerIds) {
    const p = g.players[id];
    const starter = t.starters.includes(id);
    p.morale = clamp(p.morale + (60 - p.morale) * 0.08 + (starter ? 0.5 : p.promisedStarter ? -3 : -1), 0, 100);
    if (t.id === g.userTeamId && !starter && p.morale < 40 && rng.chance(0.25)) {
      addMsg(g, { from: p.handle, kind: "player", important: true, subject: `${p.handle} ingin bicara soal menit bermain`,
        body: `"Aku datang ke sini untuk main, bukan duduk di bangku. Kalau situasinya tidak berubah, aku mau mempertimbangkan opsi lain."`, link: `/player/${p.id}` });
    }
  }
  // wages
  const pw = user.playerIds.reduce((s, id) => s + (g.players[id].contract?.wage ?? 0), 0) / 52;
  const sw = teamStaff(g, user).reduce((s, x) => s + x.wage, 0) / 52;
  ledger(g, "Gaji pemain", -Math.round(pw), "Mingguan");
  ledger(g, "Gaji staf", -Math.round(sw), "Mingguan");
  user.balance -= Math.round(pw + sw);
  for (const t of Object.values(g.teams)) if (t.id !== g.userTeamId && !t.tier) {
    const w = t.playerIds.reduce((s, id) => s + (g.players[id].contract?.wage ?? 0), 0) + teamStaff(g, t).reduce((s, x) => s + x.wage, 0);
    t.balance -= Math.round(w / 52);
  }
  // scouting knowledge
  for (const s of staffOf(g, user, "scout")) {
    if (g.daily?.missions.some((m) => m.scout === s.id)) continue;   // away on a mission (scoutmissions.ts)
    const pool = Object.values(g.players).filter((p) => p.teamId !== user.id && (s.scoutFocus === "all" || p.residency === s.scoutFocus || (s.scoutFocus === "challengers" && p.tier === "challengers")));
    for (let i = 0; i < 8 && pool.length; i++) {
      const p = rng.pick(pool);
      g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 4 + (s.attrs.nilaiKemampuan ?? 8) * 0.6, 0, 95);
    }
    for (const id of g.shortlist) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + 3 + (s.attrs.nilaiKemampuan ?? 8) * 0.4, 0, 95);
  }
  for (const p of Object.values(g.players)) if (p.tier === "tier1" && p.teamId !== user.id) g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 0.7, 0, 95);
  const nf = nextFixtureFor(g, user.id);
  const analyst = staffOf(g, user, "analyst")[0];
  if (nf && analyst) {
    const opp = g.teams[nf.home === user.id ? nf.away : nf.home];
    for (const id of opp.playerIds) g.knowledge[id] = clamp((g.knowledge[id] ?? 0) + 3 + (analyst.attrs.analisis ?? 8) * 0.5, 0, 95);
  }
  // AI bids for user players
  const win = transferWindowOpen(g);
  if (win.open && rng.chance(0.12)) aiBid(g, rng);
  // expire old bids
  for (const m of g.inbox) if (m.action?.type === "transferBid" && !m.resolved && toDate(g.date).getTime() - toDate(m.date).getTime() > 10 * 864e5) m.resolved = "Tawaran kedaluwarsa.";
  // AI roster upkeep and occasional AI-AI moves
  for (const t of Object.values(g.teams)) if (t.id !== userClubId(g)) aiRoster(g, rng, t, win.open);
}

function aiBid(g: GameState, rng: Rng) {
  const user = g.teams[g.userTeamId];
  const cands = user.playerIds.map((id) => g.players[id]).filter((p) => (!p.visaUntil || p.visaUntil <= g.date) && !p.loan);
  if (!cands.length) return;
  const p = rng.weighted(cands.map((x) => [x, Math.pow(computeCA(x) / 100, 4) * (x.transferListed ? 3 : 1)] as [Player, number]));
  const value = marketValue(p, g.date);
  const bidders = Object.values(g.teams).filter((t) => t.id !== user.id && !t.tier && t.balance > value && t.reputation > user.reputation - 1500);
  if (!bidders.length) return;
  const b = rng.pick(bidders);
  const sellOn = ageOn(p.birth, g.date) <= 22 && rng.chance(0.4) ? rng.pick([10, 15, 20]) : 0;
  const fee = Math.round((value * rng.range(0.8, 1.25) * (1 - sellOn / 200)) / 5000) * 5000;
  addMsg(g, { from: b.name, kind: "transfer", important: true, subject: `Tawaran ${b.short} untuk ${p.handle}: $${Math.round(fee / 1000)}rb${sellOn ? ` + ${sellOn}% sell-on` : ""}`,
    body: `${b.name} menawar ${p.handle} sebesar $${fee.toLocaleString("id-ID")}${sellOn ? `, ditambah sell-on clause ${sellOn}% (kita dapat ${sellOn}% kalau ia dijual lagi)` : ""}. Nilai pasar menurut staf: $${value.toLocaleString("id-ID")}. Buyout di kontrak: $${(p.contract?.buyout ?? 0).toLocaleString("id-ID")}.`,
    action: { type: "transferBid", playerId: p.id, fromTeamId: b.id, fee, sellOn }, link: `/player/${p.id}` });
}

/** Answer an inbox action: choice 0 = accept / first option. */
export function answerMsg(g: GameState, rng: Rng, msgId: string, choice: number) {
  const m = g.inbox.find((x) => x.id === msgId);
  if (!m?.action || m.resolved) return;
  m.read = true;
  if (m.action.type === "transferBid") resolveBid(g, rng, msgId, choice === 0);
  else if (m.action.type === "sponsorOffer") resolveSponsor(g, msgId, choice === 0);
  else if (m.action.type === "press") resolvePress(g, rng, msgId, choice);
  else if (m.action.type === "jobOffer") acceptJob(g, msgId, choice === 0);
}

export function resolveBid(g: GameState, rng: Rng, msgId: string, accept: boolean) {
  const m = g.inbox.find((x) => x.id === msgId);
  if (!m || !m.action || m.resolved) return;
  const p = g.players[m.action.playerId!];
  const b = g.teams[m.action.fromTeamId!];
  if (!accept) { m.resolved = "Kamu menolak tawaran ini."; p.morale = clamp(p.morale - (p.hidden.ambisi > 15 ? 6 : 0), 0, 100); return; }
  if (p.teamId !== g.userTeamId) { m.resolved = "Pemain sudah tidak di tim."; return; }
  const offer = { wage: Math.round(Math.max(50000, (p.contract?.wage ?? 50000) * rng.range(1.05, 1.4)) / 1000) * 1000, years: 2, signingBonus: 0, buyout: marketValue(p, g.date) * 2, starter: true, streaming: false };
  const d = playerDecision(g, p, b, offer);
  if (!d.ok && rng.chance(0.6)) { m.resolved = `${p.handle} menolak pindah ke ${b.name}.`; return; }
  signPlayer(g, rng, p, b, m.action.fee!, offer, m.action.sellOn ?? 0);
  m.resolved = `Diterima. ${p.handle} pindah ke ${b.name}.`;
  addMsg(g, { from: "Media", kind: "news", subject: `${p.handle} resmi ke ${b.name}`, body: `Nilai transfer $${m.action.fee!.toLocaleString("id-ID")}.` });
}

/** Any team left with fewer than five players (retirements, releases) signs a stand-in so it can play. */
/** Five fit adults with at least the minimum residents among them (VCT active roster rules); an
 * injury or a visa wait on a thin roster also sends a club to sign a stand-in. */
function eligibleFive(g: GameState, t: Team) {
  const ad = t.playerIds.map((id) => g.players[id]).filter((p) => p && ageOn(p.birth, g.date) >= RULES.minAge
    && !(p.injuryUntil && p.injuryUntil > g.date) && !(p.visaUntil && p.visaUntil > g.date));
  return ad.length >= 5 && ad.filter((p) => !isImport(g, p, t)).length >= RULES.minLocals;
}

function emergencyFill(g: GameState, rng: Rng) {
  for (const t of Object.values(g.teams)) {
    if (t.tier === 3 || t.academyOf === g.userTeamId) continue;
    while (t.playerIds.length < 5) {
      const pool = Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && !p.inactiveUntil && !p.loan && ageOn(p.birth, g.date) >= 17);
      const local = pool.filter((p) => !isImport(g, p, t));
      const p = (local.length ? local : pool).sort((a, b) => computeCA(b) - computeCA(a))[0];
      if (!p) return;
      const offer = { wage: Math.max(50000, Math.round(marketValue(p, g.date) * 0.2 / 1000) * 1000), years: 1, signingBonus: 0, buyout: marketValue(p, g.date) * 2, starter: false, streaming: false };
      signPlayer(g, rng, p, t, 0, offer);
      if (t.id === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "player", important: true, subject: `Pemain darurat: ${p.handle}`, body: `Tim tinggal kurang dari lima pemain, jadi manajemen mengontrak ${p.handle} selama satu tahun agar tetap bisa bertanding. Cari pengganti yang lebih cocok di bursa transfer.`, link: `/player/${p.id}` });
    }
  }
}

function aiRoster(g: GameState, rng: Rng, t: Team, windowOpen: boolean) {
  if (!windowOpen || t.tier === 3 || t.academyOf === g.userTeamId) return;
  const age = (p: Player) => ageOn(p.birth, g.date);
  // a VCT club needs a legal five for the active roster, not just six names
  if (t.playerIds.length >= 10 || (t.playerIds.length >= 6 && (t.tier || eligibleFive(g, t)))) return;
  const imports = t.playerIds.filter((id) => isImport(g, g.players[id], t)).length;
  // VCT clubs sign free players or buy from tier-2 clubs in their region; tier-2 clubs pick up Premier talent
  const pool = Object.values(g.players).filter((p) => !p.academyOf && !p.inactiveUntil && !p.loan && (t.tier || (age(p) >= 18 && (!isImport(g, p, t) || imports < 2))) && (
    !p.teamId ? age(p) >= (t.tier ? 17 : 18) && (!isImport(g, p, t) || rng.chance(t.tier ? 0.05 : 0.3))
      : !t.tier && t.balance >= 0 && p.teamId !== g.userTeamId && g.teams[p.teamId]?.tier === 2 && g.teams[p.teamId].region === t.region && g.teams[p.teamId].playerIds.length > 3));
  pool.sort((a, b) => computeCA(b) - computeCA(a));
  for (const p of pool.slice(0, 6)) {
    const mv = marketValue(p, g.date);
    // a club in debt fills the roster on cheap one-year deals
    const broke = !t.tier && t.balance < 0;
    const offer = { wage: Math.max(t.tier ? 12000 : 50000, Math.round(mv * (t.tier ? 0.15 : broke ? 0.12 : 0.25) / 1000) * 1000), years: broke ? 1 : 2, signingBonus: 0, buyout: mv * 2, starter: false, streaming: false };
    if (playerDecision(g, p, t, offer).ok || rng.chance(0.5)) {
      const fee = p.teamId ? Math.round(mv * 0.6 / 5000) * 5000 : p.tier === "challengers" && !t.tier ? Math.round(mv * 0.3 / 5000) * 5000 : 0;
      const from = p.teamId ? g.teams[p.teamId] : null;
      signPlayer(g, rng, p, t, fee, offer);
      // an incomplete roster keeps shopping the same day (offseason rebuilds take days, not months)
      if (t.playerIds.length < 5) { const left = pool.filter((x) => x !== p && !x.teamId); if (left.length) { aiRoster(g, rng, t, windowOpen); } }
      if (!t.tier && t.region === g.region) addMsg(g, { from: "Media", kind: "news", subject: `${t.short} merekrut ${p.handle}`, body: `${p.handle} (${COUNTRIES[p.nationality]?.name}) bergabung dengan ${t.name}${from ? ` dari ${from.name}` : ""}.` });
      else if (g.shortlist.includes(p.id)) addMsg(g, { from: "Scout", kind: "news", subject: `${p.handle} gabung ${t.name}`, body: `Pemain di shortlist-mu, ${p.handle}, dikontrak ${t.name}${t.tier ? " (Challengers)" : ""}.`, link: `/player/${p.id}` });
      return;
    }
  }
}

function monthly(g: GameState, rng: Rng) {
  const user = g.teams[g.userTeamId];
  if (!g.unemployed) { sponsorsMonthly(g, rng); academyMonthly(g, rng); fansMonthly(g); ownerMonthly(g); if (g.date.slice(5, 7) === "07") retirementWarnings(g); }
  infraMonthly(g, rng);
  openCircuitMonthly(g, rng);
  if (g.world === "asli") tier2Monthly(g, rng);
  patchMonthly(g, rng);
  skillsMonthly(g, rng);
  staffMarketTopUp(g, rng);
  // the league requires a head coach and a GM: a club left without one (poached by a manager move, a sacking) hires
  for (const t of Object.values(g.teams)) if (!t.tier && t.id !== userClubId(g)) leagueStaff(g, rng, t);
  contentMonthly(g);
  for (const t of Object.values(g.teams)) {
    if (t.tier && t.id === user.id) {
      // a tier-2 club: backers and local sponsors cover part of the wages; prize money the rest
      const wages = (t.playerIds.reduce((x, id) => x + (g.players[id]?.contract?.wage ?? 0), 0) + teamStaff(g, t).reduce((x, st) => x + st.wage, 0)) / 12;
      // backers and local sponsors pay more for a club with a name: a dominant side about breaks even
      const cover = 0.55 + clamp((t.reputation - 800) / 1500, 0, 1) * 0.35;
      const backers = Math.round((wages * cover + t.fans * 0.15 + 2000) / 100) * 100;
      const house = -infraUpkeep(t);
      // jerseys and content sell too, at a smaller scale than for a VCT team
      const merch = Math.round(t.fans * 0.25 * fanMerchMul(g.board?.fanMood ?? 60) * clubFx(g, t).content / 12 / 100) * 100;
      t.balance += backers + house + merch;
      ledger(g, "Backer & sponsor lokal", backers, "Investor dan sponsor lokal klub tier 2");
      if (merch) ledger(g, "Merch & konten", merch, "Jersey, merchandise dan konten");
      ledger(g, "Fasilitas", house, "Sewa gedung, peralatan dan ruangan");
      continue;
    }
    if (t.tier) continue;
    const m = monthlyFlows(t, g);
    const net = m.partner + m.sponsor + m.merch + m.facilities + m.travel;
    t.balance += net;
    if (t.id === user.id) {
      ledger(g, "Partner Riot", m.partner, t.partner ? "Pembayaran partner dan kapsul tim" : "Milestone pay tim non-partner");
      ledger(g, "Sponsor", m.sponsor, "Kontrak sponsor dan sponsor lokal");
      ledger(g, "Merch & konten", m.merch, "Penjualan dan konten");
      ledger(g, "Fasilitas", m.facilities, "Sewa gedung, peralatan dan ruangan");
      ledger(g, "Perjalanan", m.travel, "Perjalanan dan bootcamp");
    }
  }
  if (["02", "05", "08", "11"].includes(g.date.slice(5, 7))) clubFinanceReview(g);
  for (const p of Object.values(g.players)) {
    const ca = computeCA(p);
    p.caHistory.push({ date: g.date, ca });
    p.peakCA = Math.max(p.peakCA ?? 0, ca);
    // two years of monthly history for the user's own people, one year (what retirement and
    // dropout checks read) for everyone else: the history is the biggest part of a save
    const keep = p.teamId === user.id || p.academyOf === user.id || g.shortlist.includes(p.id) || (p.loan?.from === user.id) ? 24 : 13;
    if (p.caHistory.length > keep) p.caHistory.splice(0, p.caHistory.length - keep);
    const a = ageOn(p.birth, g.date);
    if (a <= 21 && p.hidden.ambisi >= 14 && rng.chance(0.03) && ca < p.pa - 5) {
      const jump = rng.int(3, 6);
      const k = rng.pick(ATTR_KEYS);
      for (const key of ATTR_KEYS) p.attrs[key] = clamp(p.attrs[key] + (jump / 10) * (key === k ? 2 : 1), 1, 20);
      if (p.teamId === user.id || g.shortlist.includes(p.id)) addMsg(g, { from: "Staf pelatih", kind: "staff", subject: `Terobosan: ${p.handle} berkembang pesat`,
        body: `${p.handle} menunjukkan lonjakan kemampuan bulan ini, terutama di ${ATTR_LABEL[k]}.`, link: `/player/${p.id}` });
    }
  }
  // coach report
  const hc = staffOf(g, user, "headCoach")[0];
  const ps = user.playerIds.map((id) => g.players[id]);
  const delta = (p: Player) => { const h = p.caHistory; return h.length >= 2 ? h[h.length - 1].ca - h[h.length - 2].ca : 0; };
  const best = [...ps].sort((a, b) => delta(b) - delta(a))[0];
  const tired = ps.filter((p) => p.fatigue > 65).map((p) => p.handle);
  const lowMor = ps.filter((p) => p.morale < 45).map((p) => p.handle);
  addMsg(g, { from: hc ? `${hc.name} (Head Coach)` : "Staf pelatih", kind: "staff", subject: "Laporan bulanan tim",
    body: [best ? `Perkembangan terbaik bulan ini: ${best.handle} (${delta(best) >= 0 ? "+" : ""}${delta(best)} CA).` : "",
      tired.length ? `Fatigue tinggi: ${tired.join(", ")}. Pertimbangkan sesi istirahat.` : "Kondisi fisik tim aman.",
      lowMor.length ? `Morale rendah: ${lowMor.join(", ")}.` : "Suasana tim positif.",
      `Saldo klub: $${Math.round(user.balance).toLocaleString("id-ID")}.`].filter(Boolean).join("\n") });
  // scout report
  const scouts = staffOf(g, user, "scout");
  if (scouts.length) {
    const known = Object.values(g.players).filter((p) => p.teamId !== user.id && (g.knowledge[p.id] ?? 0) >= 45 && ageOn(p.birth, g.date) <= 21)
      .sort((a, b) => b.pa - a.pa).slice(0, 3);
    if (known.length) addMsg(g, { from: `${scouts[0].name} (Scout)`, kind: "scout", subject: "Laporan talenta muda",
      body: known.map((p) => `• ${p.handle} (${ageOn(p.birth, g.date)} th, ${COUNTRIES[p.nationality]?.name}), ${p.club ?? g.teams[p.teamId ?? ""]?.name ?? ""}`).join("\n") + "\nLihat detail di layar Scouting.", link: "/scouting" });
  }
  // owner
  const loss = netSince(g, `${g.season - 1}-11-01`);
  if (loss < -600000) trust(g, -3, "Kerugian besar musim ini");
}

const netSince = (g: GameState, from: string) => g.ledger.filter((l) => l.date >= from).reduce((s, l) => s + l.amount, 0);
export const seasonNet = (g: GameState) => netSince(g, `${g.season - 1}-12-01`);

function nextFixtureFor(g: GameState, teamId: string) {
  return g.fixtures.filter((f) => !f.result && (f.home === teamId || f.away === teamId)).sort((a, b) => a.date.localeCompare(b.date))[0];
}

// ---------------------------------------------------------------- competitions

function placeStage(g: GameState, c: Competition) {
  const fin = g.fixtures.find((f) => f.compId === c.id && f.round === "Final");
  if (!fin?.result) return;
  const sfs = g.fixtures.filter((f) => f.compId === c.id && f.round.startsWith("Semifinal"));
  const champ = fin.result.winner, runner = fin.result.winner === fin.home ? fin.away : fin.home;
  const semis = sfs.map((f) => (f.result!.winner === f.home ? f.away : f.home));
  c.champion = champ;
  const mine = !c.region || c.region === g.region;
  if (mine && !g.unemployed && champ === g.userTeamId) { managerRep(g, 8); fansEvent(g, 12, `${g.teams[champ].name} juara ${c.name}!`); }
  c.placings = { [champ]: "Juara", [runner]: "Runner-up", ...Object.fromEntries(semis.map((s) => [s, "Semifinal"])) };
  const order = [champ, runner, ...semis];
  order.forEach((id, i) => {
    const t = g.teams[id];
    const prize = c.prize?.[i] ?? 0;
    t.balance += prize;
    t.champPoints += c.champPoints?.[i] ?? 0;
    t.reputation = clamp(t.reputation + [300, 180, 90, 90][i], 500, 10000);
    t.fans += [40000, 20000, 8000, 8000][i];
    if (id === g.userTeamId && prize) ledger(g, "Hadiah turnamen", prize, `${c.name}: ${c.placings![id]}`);
  });
  c.status = "done";
  recordComp(g, c);
  const next = /kickoff-/.test(c.id) ? "masters1" : /stage1-/.test(c.id) ? "masters2" : "champions";
  const ev = g.comps.find((x) => x.id === `${next}-${g.season}`);
  const region = c.region ?? g.region;
  if (ev) {
    // Masters: 3 per region (champion, runner-up, best semifinalist). Champions: Stage 2 finalists + top 2 by CP.
    let q = [champ, runner];
    if (next === "champions") {
      const rest = Object.values(g.teams).filter((t) => !t.tier && t.region === region && !q.includes(t.id)).sort((a, b) => b.champPoints - a.champPoints);
      q = [...q, ...rest.slice(0, 2).map((t) => t.id)];
    } else q = [...q, semis.sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints)[0]];
    ev.qualifiedBy = { ...(ev.qualifiedBy ?? {}), [region]: q };
    if (mine) ev.qualified = q;
  }
  if (!mine) return;
  const userIn = order.includes(g.userTeamId);
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${g.teams[champ].name} juara ${c.name}`,
    body: `${g.teams[champ].name} mengalahkan ${g.teams[runner].name} ${fin.result.score.join("-")} di final.` +
      (ev ? `\nLolos ke ${ev.name}: ${(ev.qualified ?? []).map((id) => g.teams[id].name).join(", ")}.` : "") +
      (userIn ? `\nTim kamu: ${c.placings![g.userTeamId]}.` : ""), link: `/competitions/${c.id}` });
  for (const tg of g.owner.targets) if (tg.key === "playoff" && order.includes(g.userTeamId) && tg.status === "berjalan" && !tg.label.includes("setiap")) setTarget(g, tg, "tercapai");
}

function makePlayoffs(g: GameState, c: Competition) {
  const groupFx = g.fixtures.filter((f) => f.compId === c.id && f.group);
  if (!groupFx.length || groupFx.some((f) => !f.result)) return;
  const has = (r: string) => g.fixtures.some((f) => f.compId === c.id && f.round.startsWith(r));
  if (!has("Semifinal")) {
    const A = standings(g, c, "A"), B = standings(g, c, "B");
    const pairs: [string, string][] = [[A[0].teamId, B[1].teamId], [B[0].teamId, A[1].teamId]];
    pairs.forEach(([h, a], i) => g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round: `Semifinal ${i + 1}`, date: c.playoff!.sf, home: h, away: a, bestOf: 3 }));
    if (c.region && c.region !== g.region) return;
    const user = g.userTeamId;
    const inPO = pairs.flat().includes(user);
    for (const tg of g.owner.targets) {
      if (tg.key === "notLast" && tg.status === "berjalan") {
        const last = [A[A.length - 1].teamId, B[B.length - 1].teamId];
        if (last.includes(user)) setTarget(g, tg, "gagal");
      }
      if (tg.key === "playoff" && tg.label.includes("setiap") && !inPO) setTarget(g, tg, "gagal");
    }
    addMsg(g, { from: "Riot Games", kind: "riot", subject: `${c.short}: fase grup selesai`, body: `Semifinal: ${pairs.map(([h, a]) => `${g.teams[h].short} vs ${g.teams[a].short}`).join(" dan ")}. ${inPO ? "Tim kamu lolos playoff!" : "Tim kamu tidak lolos playoff."}`, important: true, link: `/competitions/${c.id}` });
    trust(g, inPO ? 4 : -3, inPO ? `Lolos playoff ${c.short}` : `Gagal ke playoff ${c.short}`);
    return;
  }
  const sfs = g.fixtures.filter((f) => f.compId === c.id && f.round.startsWith("Semifinal"));
  if (sfs.some((f) => !f.result)) return;
  if (!has("Final")) {
    g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round: "Final", date: c.playoff!.final, home: sfs[0].result!.winner, away: sfs[1].result!.winner, bestOf: 5 });
    return;
  }
  placeStage(g, c);
}

const EVENT_LABELS = ["Juara", "Runner-up", "3-4", "3-4", "5-8", "5-8", "5-8", "5-8"];

const starterStrength = (g: GameState, id: string) => {
  const t = g.teams[id];
  return lineupFor(g, t).reduce((s, pid) => s + computeCA(g.players[pid]), 0) / 5;
};

const ALL_REGIONS: RegionId[] = ["americas", "emea", "pacific", "china"];
const fxOf = (g: GameState, c: Competition, r: string) => g.fixtures.filter((f) => f.compId === c.id && f.round.startsWith(r));
const loserOf = (f: Fixture) => (f.result!.winner === f.home ? f.away : f.home);
const pushFx = (g: GameState, c: Competition, round: string, date: string, home: string, away: string, bestOf = 3) =>
  g.fixtures.push({ id: newId(g, "fx"), compId: c.id, round, date, home, away, bestOf });

/** Qualifiers per region, topped up by strength when a league did not record them (older saves). */
function eventField(g: GameState, rng: Rng, c: Competition, per: number): Record<RegionId, string[]> {
  const out = {} as Record<RegionId, string[]>;
  for (const r of ALL_REGIONS) {
    const q = [...((r === g.region ? c.qualified : undefined) ?? c.qualifiedBy?.[r] ?? [])].slice(0, per);
    const rest = Object.values(g.teams).filter((t) => !t.tier && t.region === r && !q.includes(t.id))
      .map((t) => ({ id: t.id, s: starterStrength(g, t.id) + rng.gauss(0, 3) })).sort((a, b) => b.s - a.s);
    while (q.length < per && rest.length) q.push(rest.shift()!.id);
    out[r] = q;
  }
  return out;
}

/**
 * Masters (12 teams): the four Stage champions go straight to the playoffs, the other eight play a
 * Swiss stage (Bo3, two wins advance, two losses out). Champions (16 teams): four GSL groups of four
 * (one team per league in each group), top two advance. Both then play an 8-team double-elimination
 * playoff with a Bo5 grand final.
 */
function startEvent(g: GameState, rng: Rng, c: Competition) {
  ensureInternationalTeams(g, rng);
  const champs = c.id.startsWith("champions");
  const by = eventField(g, rng, c, champs ? 4 : 3);
  const all = ALL_REGIONS.flatMap((r) => by[r]);
  const str = (id: string) => starterStrength(g, id);
  if (champs) {
    // Draw: a league's k-th qualifier goes to group (k + league index) % 4, so every group has one
    // team from each league and one first seed. Inside the group, seed order is the qualifying order.
    c.format = "double";
    c.field = [...all].sort((a, b) => str(b) - str(a));
    c.gsl = Object.fromEntries(GSL_GROUPS.map((grp) => [grp, [] as string[]]));
    ALL_REGIONS.forEach((r, ri) => by[r].forEach((id, k) => c.gsl![GSL_GROUPS[(k + ri) % 4]][k] = id));
    for (const grp of GSL_GROUPS) c.gsl[grp] = c.gsl[grp].filter(Boolean);
    c.playoff = { qf: addDays(c.start, GSL_DAYS + 4), sf: addDays(c.start, GSL_DAYS + 6), final: addDays(c.start, GSL_DAYS + 11) };
    for (const grp of GSL_GROUPS) progressBracket(g, c, gslNodes(grp), c.gsl[grp], c.start, (round, date, h, a, bo) => pushFx(g, c, round, date, h, a, bo));
  } else {
    const direct = ALL_REGIONS.map((r) => by[r][0]).sort((a, b) => str(b) - str(a));
    const swiss = all.filter((id) => !direct.includes(id)).sort((a, b) => str(b) - str(a));
    c.field = direct; c.swiss = swiss;
    c.playoff = { qf: addDays(c.start, 8), sf: addDays(c.start, 12), final: addDays(c.end, -1) };
    [[0, 7], [1, 6], [2, 5], [3, 4]].forEach(([h, a], i) => pushFx(g, c, `Swiss R1 · ${i + 1}`, addDays(c.start, 1), swiss[h], swiss[a]));
  }
  const user = g.userTeamId;
  if (all.includes(user)) {
    for (const tg of g.owner.targets) if ((tg.key === "masters" && c.id.startsWith("masters")) || (tg.key === "champions" && champs)) setTarget(g, tg, "tercapai");
    const opp = g.fixtures.find((f) => f.compId === c.id && (f.home === user || f.away === user));
    const o = opp && g.teams[opp.home === user ? opp.away : opp.home];
    addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Tim kamu tampil di ${c.name}`,
      body: (champs ? `16 tim dalam empat grup GSL (Bo3, kalah dua kali gugur). Dua teratas tiap grup lolos ke playoff double elimination, grand final Bo5. Tim kamu di Grup ${GSL_GROUPS.find((grp) => c.gsl![grp].includes(user))}.` : "12 tim. Juara tiap liga langsung ke playoff, delapan lainnya main Swiss stage (2 menang lolos, 2 kalah gugur).") +
        (o ? `\nLawan pertama (Bo3) ${opp!.date}: ${o.name} (${o.region.toUpperCase()}).` : `\nKamu juara liga, langsung ke playoff ${c.playoff!.qf}.`), link: `/competitions/${c.id}` });
  }
}

/** Swiss records from the fixtures played so far. */
export function swissRecord(g: GameState, c: Competition) {
  const rec: Record<string, { w: number; l: number }> = {};
  for (const id of c.swiss ?? []) rec[id] = { w: 0, l: 0 };
  for (const f of fxOf(g, c, "Swiss")) if (f.result) { rec[f.result.winner].w++; rec[loserOf(f)].l++; }
  return rec;
}

/** Advances the Swiss stage; returns the four qualifiers once it is finished. */
function progressSwiss(g: GameState, c: Competition): string[] | null {
  const sw = fxOf(g, c, "Swiss");
  if (sw.some((f) => !f.result)) return null;
  const rec = swissRecord(g, c);
  const at = (w: number, l: number) => (c.swiss ?? []).filter((id) => rec[id].w === w && rec[id].l === l);
  const r2 = fxOf(g, c, "Swiss R2"), r3 = fxOf(g, c, "Swiss R3");
  if (!r2.length) {
    const hi = at(1, 0), lo = at(0, 1);
    [[hi[0], hi[3]], [hi[1], hi[2]]].forEach(([h, a], i) => pushFx(g, c, `Swiss R2 (1-0) · ${i + 1}`, addDays(c.start, 3), h, a));
    [[lo[0], lo[3]], [lo[1], lo[2]]].forEach(([h, a], i) => pushFx(g, c, `Swiss R2 (0-1) · ${i + 1}`, addDays(c.start, 3), h, a));
    return null;
  }
  if (!r3.length) {
    const mid = at(1, 1);
    [[mid[0], mid[3]], [mid[1], mid[2]]].forEach(([h, a], i) => pushFx(g, c, `Swiss R3 (1-1) · ${i + 1}`, addDays(c.start, 5), h, a));
    return null;
  }
  return [...at(2, 0), ...r3.map((f) => f.result!.winner)];
}

/** Champions group stage; returns the 8 playoff seeds once every group is finished. */
function progressGroups(g: GameState, c: Competition): string[] | null {
  let done = true;
  for (const grp of GSL_GROUPS)
    if (!progressBracket(g, c, gslNodes(grp), c.gsl![grp], c.start, (round, date, h, a, bo) => pushFx(g, c, round, date, h, a, bo))) done = false;
  if (!done) return null;
  const pl = Object.fromEntries(GSL_GROUPS.map((grp) => [grp, gslPlacing(g, c, grp)!]));
  const seeds = gslSeeds(pl);
  const user = g.userTeamId;
  if (Object.values(c.gsl!).some((ids) => ids.includes(user))) addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${c.short}: fase grup selesai`,
    body: `Lolos ke playoff: ${seeds.map((id) => g.teams[id].short).join(", ")}. Juara grup mulai di upper bracket melawan runner-up grup lain. ${seeds.includes(user) ? "Tim kamu masih bertahan." : "Tim kamu tersingkir di fase grup."}`, link: `/competitions/${c.id}` });
  return seeds;
}

/** Teams knocked out before the playoffs, best first (Swiss record, or group 3rd places then 4th places). */
function preOut(g: GameState, c: Competition): string[] {
  if (c.gsl) {
    const pl = GSL_GROUPS.map((grp) => gslPlacing(g, c, grp) ?? []);
    const str = (id: string) => starterStrength(g, id);
    return [...pl.map((p) => p[2]).filter(Boolean).sort((a, b) => str(b) - str(a)), ...pl.map((p) => p[3]).filter(Boolean).sort((a, b) => str(b) - str(a))];
  }
  const rec = swissRecord(g, c);
  return (c.swiss ?? []).filter((id) => rec[id].l >= 2).sort((a, b) => rec[b].w - rec[a].w);
}

/** International playoffs: 8-team double elimination after the Swiss stage (Masters) or the groups (Champions). */
function progressDouble(g: GameState, c: Competition) {
  if (!c.seeds) {
    if (c.gsl) {
      const s = progressGroups(g, c);
      if (!s) return;
      c.seeds = s;
    } else {
      const q = progressSwiss(g, c);
      if (!q) return;
      const d = c.field ?? [];
      c.seeds = [d[0], d[1], d[2], d[3], q[0], q[1], q[2], q[3]];
      if ((c.swiss ?? []).includes(g.userTeamId) || d.includes(g.userTeamId)) addMsg(g, { from: "Riot Games", kind: "riot", subject: `${c.short}: Swiss stage selesai`,
        body: `Lolos ke playoff: ${q.map((id) => g.teams[id].short).join(", ")}. Playoff double elimination: kalah sekali turun ke lower bracket, kalah dua kali gugur. ${[...q, ...d].includes(g.userTeamId) ? "Tim kamu masih bertahan." : "Tim kamu tersingkir di Swiss stage."}`, important: true, link: `/competitions/${c.id}` });
    }
  }
  const done = progressBracket(g, c, DOUBLE8, c.seeds, c.playoff!.qf!, (round, date, h, a, bo) => pushFx(g, c, round, date, h, a, bo));
  if (!done || c.status === "done") return;
  const gf = fxOf(g, c, "Grand Final")[0];
  const order = [...bracketOrder(g, c, DOUBLE8, [gf.result!.winner]), ...preOut(g, c)];
  finishEvent(g, c, order, gf, ["Juara", "Runner-up", "3", "4", "5-6", "5-6", "7-8", "7-8", ...(c.gsl ? [...Array(4).fill("9-12"), ...Array(4).fill("13-16")] : [])]);
}

function progressEvent(g: GameState, c: Competition) {
  if (c.format === "double") { progressDouble(g, c); return; }
  let qf = fxOf(g, c, "Perempat");
  if (c.swiss && !qf.length) {
    const q = progressSwiss(g, c);
    if (!q) return;
    const d = c.field ?? [];
    [[d[0], q[3]], [d[3], q[0]], [d[1], q[2]], [d[2], q[1]]].forEach(([h, a], i) =>
      pushFx(g, c, `Perempat final ${i + 1}`, addDays(c.playoff!.qf!, i < 2 ? 0 : 1), h, a));
    if ((c.swiss ?? []).includes(g.userTeamId) || d.includes(g.userTeamId)) addMsg(g, { from: "Riot Games", kind: "riot", subject: `${c.short}: Swiss stage selesai`,
      body: `Lolos ke playoff: ${q.map((id) => g.teams[id].short).join(", ")}. ${[...q, ...d].includes(g.userTeamId) ? "Tim kamu masih bertahan." : "Tim kamu tersingkir di Swiss stage."}`, important: true, link: `/competitions/${c.id}` });
    return;
  }
  const r16 = fxOf(g, c, "Babak 16");
  if (r16.length && r16.some((f) => !f.result)) return;
  if (r16.length && !qf.length) {
    for (let i = 0; i < 4; i++) pushFx(g, c, `Perempat final ${i + 1}`, addDays(c.playoff!.qf!, i < 2 ? 0 : 1), r16[i * 2].result!.winner, r16[i * 2 + 1].result!.winner);
    return;
  }
  qf = fxOf(g, c, "Perempat");
  const sf = fxOf(g, c, "Semifinal"), fin = fxOf(g, c, "Final");
  if (!qf.length || qf.some((f) => !f.result)) return;
  if (!sf.length) {
    [[0, 1], [2, 3]].forEach(([x, y], i) => pushFx(g, c, `Semifinal ${i + 1}`, c.playoff!.sf, qf[x].result!.winner, qf[y].result!.winner));
    return;
  }
  if (sf.some((f) => !f.result)) return;
  if (!fin.length) { pushFx(g, c, "Final", c.playoff!.final, sf[0].result!.winner, sf[1].result!.winner, 5); return; }
  if (!fin[0].result) return;
  const rec = swissRecord(g, c);
  const swissOut = (c.swiss ?? []).filter((id) => rec[id].l >= 2).sort((a, b) => rec[b].w - rec[a].w);
  const order = [fin[0].result.winner, loserOf(fin[0]), ...sf.map(loserOf), ...qf.map(loserOf), ...r16.map(loserOf), ...swissOut];
  finishEvent(g, c, order, fin[0], EVENT_LABELS);
}

function finishEvent(g: GameState, c: Competition, order: string[], final: Fixture, labels: string[]) {
  const lab = (i: number) => labels[i] ?? (order.length > 12 ? "9-16" : "9-12");
  c.placings = {};
  c.champion = order[0];
  if (!g.unemployed && order[0] === g.userTeamId) { managerRep(g, 12); fansEvent(g, 18, `Juara ${c.name}!`); }
  else if (!g.unemployed && order.slice(0, 4).includes(g.userTeamId)) managerRep(g, 4);
  order.forEach((id, i) => {
    const t = g.teams[id];
    c.placings![id] = lab(i);
    const prize = c.prize?.[i] ?? 15000;
    t.balance += prize;
    t.champPoints += c.champPoints?.[i] ?? 0;
    t.reputation = clamp(t.reputation + ([600, 400, 250, 250, 120, 120, 120, 120][i] ?? 60), 500, 10000);
    t.fans += [90000, 60000, 35000, 35000, 15000, 15000, 15000, 15000][i] ?? 8000;
    if (id === g.userTeamId && prize) ledger(g, "Hadiah turnamen", prize, `${c.name}: ${c.placings![id]}`);
  });
  c.status = "done";
  recordComp(g, c);
  const ours = order.filter((id) => g.teams[id].region === g.region);
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${g.teams[order[0]].name} juara ${c.name}`,
    body: `${g.teams[order[0]].name} mengalahkan ${g.teams[order[1]].name} ${final.result!.score.join("-")} di final.\n` +
      `Wakil liga kamu: ${ours.map((id) => `${g.teams[id].name} (${c.placings![id]})`).join(", ") || "-"}.`, link: `/competitions/${c.id}` });
}

/** Kickoff: 12-team triple elimination; the three bracket winners go to Masters. */
function progressKickoff(g: GameState, c: Competition) {
  const seeds = c.seeds ?? [];
  const done = progressBracket(g, c, KICKOFF, seeds, c.start, (round, date, h, a, bo) => pushFx(g, c, round, date, h, a, bo));
  if (!done || c.status === "done") return;
  const winners = KICKOFF_WINNERS.map((id) => nodeWinner(g, c, KICKOFF, id)!);
  const order = bracketOrder(g, c, KICKOFF, winners);
  const labels = ["Juara Upper", "Juara Middle", "Juara Lower", "4", "5", "6", "7-8", "7-8", "9-10", "9-10", "11-12", "11-12"];
  c.champion = winners[0];
  c.placings = Object.fromEntries(order.map((id, i) => [id, labels[i] ?? "-"]));
  order.forEach((id, i) => {
    const t = g.teams[id];
    const prize = c.prize?.[i] ?? 0;
    t.balance += prize;
    t.champPoints += c.champPoints?.[i] ?? 0;
    t.reputation = clamp(t.reputation + ([250, 160, 120, 60, 40, 30][i] ?? 0) - (i >= 10 ? 60 : 0), 500, 10000);
    if (id === g.userTeamId && prize) ledger(g, "Hadiah turnamen", prize, `${c.name}: ${c.placings![id]}`);
  });
  c.status = "done";
  recordComp(g, c);
  const mine = !c.region || c.region === g.region;
  const ev = g.comps.find((x) => x.id === `masters1-${g.season}`);
  const region = c.region ?? g.region;
  if (ev) { ev.qualifiedBy = { ...(ev.qualifiedBy ?? {}), [region]: winners }; if (mine) ev.qualified = winners; }
  if (!mine) return;
  const pos = order.indexOf(g.userTeamId);
  if (!g.unemployed && pos === 0) { managerRep(g, 6); fansEvent(g, 10, `${g.teams[winners[0]].name} juara upper bracket ${c.name}!`); }
  for (const tg of g.owner.targets) {
    if (tg.key === "notLast" && tg.status === "berjalan" && pos >= 10) setTarget(g, tg, "gagal");
    if (tg.key === "playoff" && tg.status === "berjalan" && !tg.label.includes("setiap") && pos >= 0 && pos < 6) setTarget(g, tg, "tercapai");
  }
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${c.name} selesai`,
    body: `Lolos ke ${ev?.name ?? "Masters"}: ${winners.map((id, i) => `${g.teams[id].name} (${["upper", "middle", "lower"][i]} bracket)`).join(", ")}.` +
      (pos >= 0 ? `\nTim kamu: ${c.placings[g.userTeamId]}.` : ""), link: `/competitions/${c.id}` });
}

/** VCT 2027 Cup: 12-team double elimination; the top three go to Masters 2 (Cup 1), Cup 2 feeds Champions. */
function progressCup(g: GameState, c: Competition) {
  const seeds = c.seeds ?? [];
  const done = progressBracket(g, c, CUP12, seeds, c.start, (round, date, h, a, bo) => pushFx(g, c, round, date, h, a, bo));
  if (!done || c.status === "done") return;
  const gf = fxOf(g, c, "Grand Final")[0];
  const order = bracketOrder(g, c, CUP12, [gf.result!.winner]);
  const champ = order[0];
  c.champion = champ;
  c.placings = Object.fromEntries(order.map((id, i) => [id, CUP12_LABELS[i] ?? "9-12"]));
  const mine = !c.region || c.region === g.region;
  if (mine && !g.unemployed && champ === g.userTeamId) { managerRep(g, 8); fansEvent(g, 12, `${g.teams[champ].name} juara ${c.name}!`); }
  order.forEach((id, i) => {
    const t = g.teams[id];
    const prize = c.prize?.[i] ?? 0;
    t.balance += prize;
    t.champPoints += c.champPoints?.[i] ?? 0;
    t.reputation = clamp(t.reputation + ([300, 180, 110, 90, 50, 50, 30, 30][i] ?? 0) - (i >= 8 ? 40 : 0), 500, 10000);
    t.fans += [40000, 20000, 10000, 8000, 4000, 4000, 2000, 2000][i] ?? 0;
    if (id === g.userTeamId && prize) ledger(g, "Hadiah turnamen", prize, `${c.name}: ${c.placings![id]}`);
  });
  c.status = "done";
  recordComp(g, c);
  const next = /stage1-/.test(c.id) ? "masters2" : "champions";
  const ev = g.comps.find((x) => x.id === `${next}-${g.season}`);
  const region = c.region ?? g.region;
  if (ev) {
    // Masters: the Cup's top three. Champions: the Cup 2 finalists plus the top two by Championship Points.
    let q = order.slice(0, 3);
    if (next === "champions") {
      q = order.slice(0, 2);
      const rest = Object.values(g.teams).filter((t) => !t.tier && t.region === region && !q.includes(t.id)).sort((a, b) => b.champPoints - a.champPoints);
      q = [...q, ...rest.slice(0, 2).map((t) => t.id)];
    }
    ev.qualifiedBy = { ...(ev.qualifiedBy ?? {}), [region]: q };
    if (mine) ev.qualified = q;
  }
  if (!mine) return;
  const pos = order.indexOf(g.userTeamId);
  for (const tg of g.owner.targets) {
    if (tg.key === "notLast" && tg.status === "berjalan" && pos >= 8) setTarget(g, tg, "gagal");
    if (tg.key === "playoff" && tg.status === "berjalan" && pos >= 0 && pos < 4 && !tg.label.includes("setiap")) setTarget(g, tg, "tercapai");
  }
  if (pos >= 0) trust(g, pos < 4 ? 4 : pos >= 8 ? -3 : 0, `Finis ${c.placings?.[g.userTeamId] ?? pos + 1} di ${c.short}`);
  addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `${g.teams[champ].name} juara ${c.name}`,
    body: `${g.teams[champ].name} mengalahkan ${g.teams[order[1]].name} ${gf.result!.score.join("-")} di grand final.` +
      (ev ? `\nLolos ke ${ev.name}: ${(ev.qualified ?? []).map((id) => g.teams[id].name).join(", ")}.` : "") +
      (pos >= 0 ? `\nTim kamu: ${c.placings[g.userTeamId]}.` : ""), link: `/competitions/${c.id}` });
}

function progressComps(g: GameState, rng: Rng) {
  for (const c of g.comps) {
    if (c.tier2) { progressTier2(g, rng, c); continue; }
    if (c.status === "upcoming" && g.date >= c.start) {
      c.status = "running";
      if (c.kind === "league" && c.region && c.region !== g.region) { /* background league */ }
      else if (c.kind === "league") addMsg(g, { from: "Riot Games", kind: "riot", subject: `${c.name} dimulai`,
        body: c.format === "triple"
          ? "Triple elimination 12 tim: kalah di upper turun ke middle, kalah di middle turun ke lower, kalah di lower gugur. Juara upper, middle, dan lower lolos ke Masters. Empat unggulan teratas langsung ke perempat final upper."
          : c.format === "cup"
          ? `Double elimination 12 tim: kalah sekali turun ke lower bracket, kalah dua kali gugur. Empat unggulan teratas langsung ke perempat final upper. Upper final, lower final, dan grand final Bo5. ${/stage1-/.test(c.id) ? "Tiga teratas lolos ke Masters." : "Dua finalis lolos ke Champions, dua kursi lagi lewat Championship Points."} Roster lock: ${c.rosterLock?.[0]} sampai ${c.rosterLock?.[1]}.`
          : `Fase grup Bo3, dua grup isi enam. Dua teratas tiap grup ke playoff. Roster lock: ${c.rosterLock?.[0]} sampai ${c.rosterLock?.[1]}.`, link: `/competitions/${c.id}` });
      else if (c.thirdParty) startThirdParty(g, rng, c);
      else startEvent(g, rng, c);
      if (!c.thirdParty) milestonePay(g, c);
    }
    if (c.kind === "league" && c.status === "running") { if (c.format === "triple") progressKickoff(g, c); else if (c.format === "cup") progressCup(g, c); else makePlayoffs(g, c); }
    if (c.kind === "event" && c.status === "running") { if (c.thirdParty) progressThirdParty(g, c); else progressEvent(g, c); }
  }
}

// ---------------------------------------------------------------- contracts & season

function contracts(g: GameState, rng: Rng) {
  for (const p of Object.values(g.players)) {
    if (!p.contract) continue;
    if (p.contract.end === addDays(g.date, 90) && p.teamId === g.userTeamId) {
      addMsg(g, { from: "Manajemen", kind: "player", important: true, subject: `Kontrak ${p.handle} habis dalam 3 bulan`, body: "Tawarkan kontrak baru dari profil pemain, atau ia pergi sebagai agen bebas.", link: `/player/${p.id}` });
    }
    if (p.contract.end <= g.date) {
      // AI clubs keep the players they rely on: a starter at or above the team's level is almost
      // always renewed; fringe and ageing players are let go more often.
      const own = p.teamId ? g.teams[p.teamId] : null;
      const avg = own ? own.playerIds.map((id) => computeCA(g.players[id])).sort((a, b) => b - a).slice(0, 5).reduce((s, x, _i, arr) => s + x / arr.length, 0) : 0;
      // a club in debt only keeps its core, and on flat or lower wages
      const broke = !!own && !own.tier && own.balance < 0;
      const core = !!own && own.starters.includes(p.id);
      const keep = clamp(0.5 + 0.45 * clamp((computeCA(p) - avg + 8) / 16, 0, 1) - clamp((ageOn(p.birth, g.date) - 26) * 0.07, 0, 0.3) - (broke && !core ? 0.3 : 0), 0.2, 0.96);
      if (p.teamId && p.teamId !== g.userTeamId && !p.preContract && !own?.academyOf && rng.chance(keep)) {
        p.contract.end = `${Number(g.date.slice(0, 4)) + rng.int(1, 2)}-11-30`;
        // a raise only where the club's budget has room for it (income minus running costs and wages)
        const room = own ? projectedYear(g, own).net + own.balance / 3 : 0;
        const raise = broke ? rng.range(0.8, 1) : room > p.contract.wage * 0.2 ? rng.range(1, 1.2) : rng.range(0.92, 1.05);
        p.contract.wage = Math.max(50000, Math.round(p.contract.wage * raise / 1000) * 1000);
        continue;
      }
      const t = p.teamId ? g.teams[p.teamId] : null;
      if (t?.id === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "player", important: true, subject: `${p.handle} pergi sebagai agen bebas`, body: "Kontraknya habis dan tidak diperpanjang." });
      releasePlayer(g, p, false);
    }
  }
  for (const p of Object.values(g.players)) {
    if (p.injuryUntil && p.injuryUntil === g.date) {
      p.injuryUntil = undefined;
      if (p.teamId === g.userTeamId) addMsg(g, { from: "Performance Center", kind: "staff", subject: `${p.handle} sudah pulih`, body: "Siap dimainkan lagi." });
    }
    if (p.visaUntil && p.visaUntil === g.date) {
      p.visaUntil = undefined;
      if (p.teamId === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "player", subject: `Visa ${p.handle} disetujui`, body: "Pemain impor ini sekarang bisa didaftarkan untuk match LAN." });
    }
  }
}

/**
 * Season end: forget what no screen or rule reads any more, so saves do not grow without limit.
 * Chemistry of pairs who are no longer teammates fades toward the default anyway, so only strong
 * old partnerships are kept; scouting knowledge of players who left the game goes.
 */
export function pruneSave(g: GameState) {
  const mate = new Set<string>();
  for (const t of Object.values(g.teams)) for (let i = 0; i < t.playerIds.length; i++) for (let j = i + 1; j < t.playerIds.length; j++) mate.add(pairKey(t.playerIds[i], t.playerIds[j]));
  for (const [k, v] of Object.entries(g.chemistry)) {
    const [a, b] = k.split("|");
    if (!g.players[a] || !g.players[b] || (!mate.has(k) && v < 60)) delete g.chemistry[k];
  }
  for (const id of Object.keys(g.knowledge)) if (!g.players[id]) delete g.knowledge[id];
  // a club that folded more than a season ago keeps its name, colours and history, not its playbook
  for (const t of Object.values(g.teams)) if (t.tier === 3 && !t.academyOf && t.id !== g.userTeamId && t.defunct && t.defunct < `${g.season - 1}-12-01`) {
    t.tactics = defaultTactics([]); t.tactics.comps = {};
    for (const id of t.staffIds) if (g.staff[id]) g.staff[id].teamId = null;
    t.staffIds = [];
  }
}

function newSeason(g: GameState, rng: Rng) {
  previewSeasonEnd(g);
  formSeason(g, rng);
  // final owner review of the season just finished
  // targets still open are settled now (each met or missed target moves trust as it happens, owner.ts)
  for (const t of g.owner.targets) if (t.status === "berjalan") setTarget(g, t, t.key === "profit" ? (seasonNet(g) > (t.label.includes("100rb") ? -100000 : t.label.includes("300rb") ? -300000 : -500000) ? "tercapai" : "gagal") : t.key === "notLast" ? "tercapai" : "gagal");
  if (!g.unemployed && g.owner.trust < 20 && isFounder(g)) founderCrisis(g);
  else if (!g.unemployed && g.owner.trust < 20) sack(g, rng);
  else careerSeasonEnd(g, rng);
  if (!g.unemployed) sponsorsSeasonEnd(g, rng);
  seasonAwards(g);
  seasonVerdict(g);
  for (const t of Object.values(g.teams)) {
    const bonus = t.champPoints * FIN.bonusPerCP;
    if (!bonus) continue;
    t.balance += bonus;
    if (t.id === g.userTeamId) ledger(g, "Bonus performa Riot", bonus, `${t.champPoints} Championship Points`);
  }
  clubDividends(g);
  seasonTraits(g);
  rotateMapPool(g, rng);
  const retired = seasonRetirements(g, rng);
  if (g.ruleset !== "2027") promoteRelegate(g);
  const move = takePendingMove(g);
  if (move) switchTo(g, g.teams[move]);
  g.season++;
  g.compStats = {};
  // VCT 2027: non-partner places are decided again every offseason by the Open Qualifier
  // (the places are then won in the Opens in November, opens.ts)
  if (g.ruleset === "2027") opensSeasonStart(g, rng);
  const missed: string[] = [];
  const ids = leagueTeams(g).map((t) => t.id).filter((id) => !missed.includes(id));
  const seedOrder = [...ids].sort((a, b) => g.teams[b].champPoints - g.teams[a].champPoints || g.teams[b].reputation - g.teams[a].reputation);
  for (const t of Object.values(g.teams)) t.champPoints = 0;
  const { comps, fixtures } = buildSeason(g.season, ids, rng, seedOrder, { ruleset: g.ruleset });
  g.comps = [...thirdPartyComps(g.season, g.date), ...comps];
  g.fixtures = fixtures.map((f) => ({ ...f, id: newId(g, "fx") }));
  ensureWorldLeagues(g, rng);
  applyHosts(g);
  foldCareerMaps(g);
  for (const p of Object.values(g.players)) p.stats = { maps: 0, rounds: 0, k: 0, d: 0, fk: 0, fd: 0, kast: 0, clutchWon: 0, mapsWon: 0, a: 0, dmg: 0, acs: 0 };
  seasonRegens(g, rng, retired);
  emergencyFill(g, rng);
  pruneSave(g);
  if (g.world === "asli") { seasonChurn(g, rng); ensureAcademyTeam(g); ensureChallengers(g); youthSeasonStart(g, rng); }
  academyIntake(g, rng);
  const rank = seedOrder.indexOf(g.userTeamId);
  g.owner.targets = g.teams[g.userTeamId]?.tier === 2 ? ownerTargetsTier2() : ownerTargets(rank < 0 ? 11 : Math.max(0, rank - 1));
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: `Target musim ${g.season}`,
    body: g.owner.targets.map((t) => `• [${t.level}] ${t.label}`).join("\n") + `\nKepercayaan owner: ${trustShown(g)}/100.`, link: "/club" });
  addMsg(g, { from: "Riot Games", kind: "riot", subject: `Kalender VCT ${g.season} dirilis`, body: g.ruleset === "2027" ? "Kickoff dimulai pertengahan Januari, lalu Masters, Cup 1, Masters, Cup 2, dan Champions. Peserta tiap Cup ditentukan lewat Open Playoffs seminggu sebelumnya. Jendela transfer terbuka sampai roster lock." : "Kickoff dimulai pertengahan Januari. Jendela transfer terbuka sampai roster lock.", link: "/schedule" });
  for (const t of Object.values(g.teams)) refillStarters(g, t);
}

/** A side that cannot field five loses by forfeit (no maps played). */
function forfeit(g: GameState, f: Fixture, homeWins: boolean) {
  const need = Math.ceil(f.bestOf / 2);
  f.result = { score: homeWins ? [need, 0] : [0, need], winner: homeWins ? f.home : f.away, maps: [], engine: "wo" };
  const loser = g.teams[homeWins ? f.away : f.home];
  if (!g.unemployed && loser.id === g.userTeamId) addMsg(g, { from: "Manajemen", kind: "player", important: true, subject: `Kalah WO: ${loser.name} tidak punya lima pemain`, body: "Tim tidak bisa menurunkan lima pemain yang sah, jadi pertandingan dinyatakan kalah walkover. Lengkapi roster di bursa transfer.", link: "/squad" });
}

// ---------------------------------------------------------------- the day

export function advanceDay(g: GameState, rng: Rng): DayResult {
  if (g.gameOver) return { stop: "gameover" };
  if (g.pendingMatch) return { stop: "match" };
  const before = g.inbox.filter((m) => m.important && !m.read).length;
  // the day that is ending: staff settle what was left open, then the team trains
  if (!g.unemployed) { daily(g); settleDue(g, rng); trainingDay(g, rng); }
  g.date = addDays(g.date, 1);
  // daily fatigue recovery
  infraDaily(g);
  const mine = clubFx(g, g.teams[g.userTeamId]).daily;
  for (const p of Object.values(g.players)) p.fatigue = clamp(p.fatigue - (p.teamId === g.userTeamId ? mine : 1 + 0.08 * (p.teamId ? g.teams[p.teamId]?.facilities ?? 2 : 2)), 0, 100);
  // a user match left behind (two on one day, a bracket that ran late) is played today instead of never
  if (!g.unemployed) for (const f of g.fixtures) if (f.date < g.date && !f.result && (f.home === g.userTeamId || f.away === g.userTeamId)) f.date = g.date;
  // AI matches today
  for (const f of g.fixtures) {
    if (f.date !== g.date || f.result) continue;
    if (!g.unemployed && (f.home === g.userTeamId || f.away === g.userTeamId)) continue;
    const h = g.teams[f.home], a = g.teams[f.away];
    if (f.compId.startsWith("t2-") && f.home !== g.userTeamId && f.away !== g.userTeamId) {
      // tier-2 brackets between two AI clubs: the light tier-2 model
      if (h.playerIds.length < 5 || a.playerIds.length < 5) { forfeit(g, f, h.playerIds.length >= 5); continue; }
      const s = { a: h.id, b: a.id, date: f.date, round: f.round } as ChSeries;
      lightSeries(g, rng, s, f.bestOf);
      f.result = { score: s.score!, winner: s.winner!, maps: [], engine: "light" };
      continue;
    }
    aiMatchdayLineup(g, h); aiMatchdayLineup(g, a);
    const lus: [string[], string[]] = [lineupFor(g, h), lineupFor(g, a)];
    if (lus[0].length < 5 || lus[1].length < 5) { forfeit(g, f, lus[0].length >= 5); continue; }
    const veto = autoVeto(g, h, a, f.bestOf);
    const res = simulateSeriesLocal(g, rng, h, a, f.bestOf, veto, lus, /^(masters|champions)/.test(f.compId));
    applySeries(g, f, res);
  }
  if (g.world === "asli") { challengersDaily(g, rng); circuitDaily(g, rng); youthDaily(g, rng); }
  academyDaily(g, rng);
  loansDaily(g, rng);
  contracts(g, rng);
  aiMarketDay(g, rng);
  // offseason (December): VCT clubs with holes in the roster sign daily, as real rosters are set
  // within weeks of contracts running out
  // Any time of year, a VCT club without a legal five (a club that just came through the Opens with
  // an under-18 or too few residents) signs at once
  { const win = transferWindowOpen(g); for (const t of Object.values(g.teams)) if (!t.tier && t.id !== userClubId(g) && !eligibleFive(g, t)) aiRoster(g, rng, t, win.open); }
  staffContractsDaily(g);
  if (weekday(g.date) === 1) { weekly(g, rng); gprWeekly(g); formWeekly(g, rng); }
  if (g.date.endsWith("-01")) monthly(g, rng);
  opensDaily(g, rng);
  if (!g.unemployed) { promisesDaily(g); travelDaily(g); }
  progressComps(g, rng);
  ownerDaily(g);
  if (!g.unemployed) { mediaDaily(g, rng); socialDaily(g, rng); }
  careerDaily(g, rng);
  jobsDaily(g, rng);
  jobsWeekly(g, rng);
  leadershipWeekly(g, rng);
  wellbeingWeekly(g, rng);
  if (weekday(g.date) === 1) contentWeekly(g);
  previewDaily(g);
  if (g.date === seasonEnd(g.season)) newSeason(g, rng);
  if (g.gameOver) return { stop: "gameover" };
  analystReport(g);
  const work = agendaDaily(g, rng);
  const uf = g.unemployed ? undefined : g.fixtures.find((f) => f.date === g.date && !f.result && (f.home === g.userTeamId || f.away === g.userTeamId));
  if (uf) {
    const opp = g.teams[uf.home === g.userTeamId ? uf.away : uf.home];
    if (lineupFor(g, opp).length < 5) {
      forfeit(g, uf, uf.home === g.userTeamId);
      addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `Menang WO atas ${opp.name}`, body: `${opp.name} tidak bisa menurunkan lima pemain, jadi tim kita menang walkover ${uf.result!.score.join("-")}.` });
      return { stop: "inbox" };
    }
    const me = g.teams[g.userTeamId];
    const cyc = opensCycleOfFixture(uf.compId);
    if (cyc && me.region !== "china") {
      const fit = me.playerIds.map((id) => g.players[id]).filter((p) => p && !(p.injuryUntil && p.injuryUntil > g.date));
      const res = fit.filter((p) => isHomeResident(p, me)).length;
      if (res < MIN_LANE_RESIDENTS) {
        forfeit(g, uf, uf.home !== g.userTeamId);
        addMsg(g, { from: "Riot Games", kind: "match", important: true, subject: `Kalah WO lawan ${opp.name}`, body: `Aturan Opens: minimal ${MIN_LANE_RESIDENTS} dari 5 starter harus residen subregion kandang kita (${teamHome(me)}). Roster kita hanya punya ${res} pemain yang memenuhi syarat, jadi match ini kalah walkover.` });
        return { stop: "inbox" };
      }
    }
    const short = 5 - lineupFor(g, me).length;
    if (short > 0) {
      // match day without five fit players: the club signs emergency stand-ins from the free agents
      const before = new Set(me.playerIds);
      fillUserSquad(g, rng, me, me.playerIds.length + short);
      const added = me.playerIds.filter((id) => !before.has(id)).map((id) => g.players[id]?.handle);
      if (lineupFor(g, me).length < 5) {
        forfeit(g, uf, uf.home !== g.userTeamId);
        addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: `Kalah WO lawan ${opp.name}`, body: `Kita tidak punya lima pemain yang bisa main, jadi pertandingan ini kalah walkover. Segera rekrut pemain di Transfer.` });
        return { stop: "inbox" };
      }
      addMsg(g, { from: "Manajemen", kind: "match", important: true, subject: "Pemain darurat dikontrak", body: `Hari ini ada pertandingan tapi kita kurang pemain, jadi manajemen mengontrak pemain bebas: ${added.join(", ")}. Cek kontraknya di Skuad.` });
    }
    g.pendingMatch = uf.id; return { stop: "match" };
  }
  // the day before a match: stop for preparation (report, lineup, plan, last session)
  if (prepDaily(g) === "prep") return { stop: "prep" };
  const pace = g.daily?.pace ?? "kerja";
  if (work && pace !== "penting") return { stop: "agenda" };
  const after = g.inbox.filter((m) => m.important && !m.read).length;
  if (after > before) return { stop: "inbox" };
  return { stop: pace === "harian" && !g.unemployed ? "agenda" : null };
}

// A tier-2 career: the user's series in the Opens and on the circuit are played on the spot with the
// full match engine (they are single-day brackets), recorded as fixtures and reported to the inbox.
setUserSeriesHook((g, rng, s, bestOf, label) => {
  const h = g.teams[s.a], a = g.teams[s.b];
  const user = h.id === g.userTeamId ? h : a;
  if (user.playerIds.length < 5) fillUserSquad(g, rng, user, 5);
  const lus: [string[], string[]] = [lineupFor(g, h), lineupFor(g, a)];
  if (lus[0].length < 5 || lus[1].length < 5) {
    // a side that cannot field five forfeits
    const hOk = lus[0].length >= 5;
    s.winner = hOk ? h.id : a.id; s.score = hOk ? [2, 0] : [0, 2];
    return;
  }
  const f: Fixture = { id: newId(g, "fx"), compId: `t2-${label || "tier2"}`.slice(0, 60), round: `${label ? `${label} · ` : ""}${s.round || "Bracket"}`, date: g.date, home: h.id, away: a.id, bestOf };
  g.fixtures.push(f);
  const res = simulateSeriesLocal(g, rng, h, a, bestOf, autoVeto(g, h, a, bestOf), lus);
  applySeries(g, f, res);
  s.winner = f.result!.winner;
  s.score = f.result!.score;
});

export function welcome(g: GameState) {
  const t = g.teams[g.userTeamId];
  addMsg(g, { from: "Owner", kind: "board", important: true, subject: `Selamat datang di ${t.name}`,
    body: `Halo ${g.manager.name}. Musim ${g.season} dimulai ${t.tier === 2 ? "dengan liga Challengers akhir Januari" : "dengan Kickoff pertengahan Januari"}. Target dari owner:\n` +
      g.owner.targets.map((x) => `• [${x.level}] ${x.label}`).join("\n") +
      `\n\nAnggaran awal: $${Math.round(t.balance).toLocaleString("id-ID")}. Jendela transfer terbuka sampai roster lock.`, link: "/club" });
  addMsg(g, { from: "Riot Games", kind: "riot", subject: "Aturan musim (Ruleset A)",
    body: "• Minimal 3 pemain lokal (residensi region liga) di starting lineup, jadi maksimal 2 impor\n• Umur minimal 18 untuk roster aktif (17 tahun boleh di cadangan)\n• Kontrak 1–4 musim, gaji minimum ~$50rb/tahun\n• Pemain impor butuh 2–8 minggu proses visa\n• Roster lock menjelang playoff dan Champions" });
  addMsg(g, { from: "Asisten manajer", kind: "staff", subject: "Cara kerja minggu pertamamu", link: "/agenda",
    body: "Semua kerjaanmu ada di Agenda. Tiap Senin kamu pilih program latihan dan partner scrim, setelah match kita evaluasi, dan tiap awal bulan kita bahas anggaran.\n\nKalau ragu, pilih kartu bertanda Saran staf. Kalau kebanyakan, serahkan sebagian ke staf di Latihan, tab Dibantu staf." });
  const rng = new Rng(g.rngSeed);
  sponsorsWelcome(g, rng);
  openAgenda(g, rng);
  g.rngSeed = rng.seed;
  void ledger;
}

export function seedRngFrom(g: GameState) { return new Rng(g.rngSeed); }

export function idleMarketPlayers(g: GameState) {
  return Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && !p.inactiveUntil);
}

export { clubResponse };
