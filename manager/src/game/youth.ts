// Youth & campus circuit (VCT 2027). Riot ended academy rosters in official play: an owner may control
// one VCT team (plus one Game Changers team), so an academy side cannot enter the Opens (VCT Global
// Policies 2027, Art. 15-18). Academies, youth teams and university teams play their own third-party
// events instead: the "Youth & Campus Cup" of the user's region, a few times a season, an 8-team
// (16 with enough sides) double elimination. Youth and university teams are light clubs with no
// finances; they refill each season from new teenagers and students.
//
// An academy can still play the Opens as a separate team only with Riot's case-by-case exception
// (Art. 17): its own name with none of the parent's brand (Art. 40, 43), its own coach (Art. 116), and
// the parent club gives up operational control (Art. 19-20). See requestOpensException in academy.ts.
import { publicKnowledge } from "./freeagents";
import { onTier2Done } from "./tier2events";
import { COUNTRIES, REGION_NAMES, TALENT_MAP } from "./data/countries";
import { ageOn } from "./dates";
import { addMsg, ledger, newId } from "./inbox";
import { caFromDesign, computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import { defaultTactics } from "./tactics";
import { countryHome, teamHome } from "./subregions";
import type { GameState, Player, Team } from "./types";
import { IdGen, makePlayer } from "./world";

const CITIES: Record<string, string[]> = {
  ID: ["Jakarta", "Bandung", "Surabaya", "Yogyakarta", "Medan", "Makassar"], PH: ["Manila", "Cebu", "Davao", "Quezon"], MY: ["Kuala Lumpur", "Penang"],
  SG: ["Singapore"], TH: ["Bangkok", "Chiang Mai", "Khon Kaen"], VN: ["Hanoi", "Saigon", "Da Nang"], KR: ["Seoul", "Busan", "Daegu", "Incheon"],
  JP: ["Tokyo", "Osaka", "Nagoya", "Fukuoka"], AU: ["Sydney", "Melbourne"], IN: ["Mumbai", "Bengaluru"], US: ["Austin", "Boston", "Seattle", "Atlanta", "Chicago"],
  CA: ["Toronto", "Vancouver"], BR: ["São Paulo", "Rio", "Curitiba", "Recife"], AR: ["Buenos Aires", "Córdoba"], CL: ["Santiago"], MX: ["Mexico City", "Monterrey"],
  TR: ["Istanbul", "Ankara", "Izmir"], FR: ["Paris", "Lyon"], GB: ["London", "Manchester"], ES: ["Madrid", "Barcelona"], DE: ["Berlin", "Munich"],
  PL: ["Warsaw", "Kraków"], UA: ["Kyiv"], FI: ["Helsinki"], SE: ["Stockholm"], MA: ["Casablanca"], SA: ["Riyadh"], CN: ["Shanghai", "Chengdu", "Wuhan", "Hangzhou"],
};
const UNI = ["University", "Institute of Technology", "Polytechnic", "Digital University"];
const YOUTH = ["Youth", "Juniors", "Rising"];

/** Cup dates (season s runs Nov s-1 to Oct s); the last one is a LAN. */
const SLOTS = [{ md: "02-07" }, { md: "05-02" }, { md: "08-01" }, { md: "10-10", lan: true }];
const PRIZE = 12000, LAN_PRIZE = 25000;
const SPLIT: Record<8 | 16, number[]> = { 8: [0.5, 0.25, 0.125, 0.125], 16: [0.4, 0.2, 0.1, 0.1, 0.05, 0.05, 0.05, 0.05] };
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export const youthCupDates = (s: number) => SLOTS.map((sl) => `${s}-${sl.md}`);
const isYouthSide = (t: Team) => !!t.youth;
const ROSTER = 6;

const strength = (g: GameState, t: Team) => {
  const cas = t.playerIds.map((id) => g.players[id]).filter(Boolean).map(computeCA).sort((a, b) => b - a).slice(0, 5);
  return cas.length ? cas.reduce((x, y) => x + y, 0) / 5 : 0;
};

/** A nationality near the user's club: half from its home sub-region, the rest from the region. */
function nationalityFor(g: GameState, rng: Rng): string {
  const user = g.teams[g.userTeamId];
  if (user && rng.chance(0.5)) {
    const home = teamHome(user);
    const pool = Object.keys(COUNTRIES).filter((c) => COUNTRIES[c].region === g.region && countryHome(c, g.region) === home);
    if (pool.length) return rng.pick(pool);
  }
  return rng.weighted(TALENT_MAP[g.region]);
}

function newPlayer(g: GameState, rng: Rng, gen: IdGen, used: Set<string>, t: Team): Player {
  const uni = t.youth === "uni";
  const nat = t.country && rng.chance(0.75) ? t.country : nationalityFor(g, rng);
  const ca = Math.round(clamp(rng.gauss(uni ? 96 : 88, 9), 65, 120));
  const p = makePlayer(rng, gen, used, { region: g.region, nationality: nat, ca: caFromDesign(ca), age: uni ? rng.int(18, 22) : rng.int(15, 17), tier: "challengers", date: g.date,
    pa: caFromDesign(Math.round(clamp(rng.gauss(uni ? 118 : 126, 18), ca + 5, 190))) });
  p.club = t.name;
  p.story = [uni ? `Mahasiswa, main untuk tim kampus ${t.name}.` : `Pemain muda binaan ${t.name}.`];
  return p;
}

/** Fill a youth or campus side back up to its roster size. */
export function fill(g: GameState, rng: Rng, t: Team) {
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  while (t.playerIds.length < ROSTER) {
    const p = newPlayer(g, rng, gen, used, t);
    p.teamId = t.id;
    g.players[p.id] = p;
    g.knowledge[p.id] = publicKnowledge(g, p);
    t.playerIds.push(p.id);
  }
  g.idCounter = gen.n;
  const best = t.playerIds.map((id) => g.players[id]).sort((a, b) => computeCA(b) - computeCA(a));
  t.starters = best.slice(0, 5).map((p) => p.id);
  t.tactics = defaultTactics(t.starters.map((id) => g.players[id]));
}

/** Four university and four youth teams in the user's region (idempotent). */
export function ensureYouthTeams(g: GameState, rng: Rng) {
  if (g.world !== "asli" || g.ruleset !== "2027") return;
  const have = Object.values(g.teams).filter((t) => isYouthSide(t) && t.region === g.region && !t.defunct);
  const taken = new Set(Object.values(g.teams).map((t) => t.name));
  for (const kind of ["uni", "youth"] as const) {
    let n = have.filter((t) => t.youth === kind).length;
    for (let tries = 0; n < 4 && tries < 30; tries++) {
      const country = nationalityFor(g, rng);
      const city = rng.pick(CITIES[country] ?? [COUNTRIES[country]?.name ?? REGION_NAMES[g.region]]);
      const name = kind === "uni" ? `${city} ${rng.pick(UNI)}` : `${city} ${rng.pick(YOUTH)}`;
      if (taken.has(name)) continue;
      taken.add(name);
      const t = {
        id: newId(g, "t_yth"), name, short: name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 4), region: g.region,
        colors: [rng.pick(["#1d3557", "#2a9d8f", "#6a4c93", "#264653", "#9d0208"]), "#f1faee"], reputation: 300, partner: false, balance: 0, fans: rng.int(1, 6) * 500,
        facilities: 1, playerIds: [], starters: [], staffIds: [], tactics: defaultTactics([]), aiStyle: "pengembang", champPoints: 0, country, tier: 2, youth: kind,
      } as Team;
      g.teams[t.id] = t;
      fill(g, rng, t);
      n++;
    }
  }
}

/** Season start: students graduate and teenagers age out; new ones join. */
export function youthSeasonStart(g: GameState, rng: Rng) {
  for (const t of Object.values(g.teams)) {
    if (!isYouthSide(t) || t.defunct) continue;
    for (const id of [...t.playerIds]) {
      const p = g.players[id];
      const age = p ? ageOn(p.birth, g.date) : 99;
      if (!p || p.teamId !== t.id || age > (t.youth === "uni" ? 23 : 18)) {
        t.playerIds = t.playerIds.filter((x) => x !== id);
        t.starters = t.starters.filter((x) => x !== id);
        if (p && p.teamId === t.id) { p.teamId = null; p.club = `Tanpa tim (eks ${t.name})`; }
      }
    }
    fill(g, rng, t);
  }
  ensureYouthTeams(g, rng);
}

/** Daily: start today's Youth & Campus Cup. */
export function youthDaily(g: GameState, rng: Rng) {
  if (g.world !== "asli" || g.ruleset !== "2027") return;
  const k = SLOTS.findIndex((sl) => `${g.season}-${sl.md}` === g.date);
  if (k < 0) return;
  ensureYouthTeams(g, rng);
  const lan = !!SLOTS[k].lan;
  const busy = new Set<string>();
  for (const c of g.comps) if (c.tier2 && c.status !== "done") for (const id of c.seeds ?? []) busy.add(id);
  const pool = Object.values(g.teams).filter((t) => t.region === g.region && !t.defunct && t.playerIds.length >= 5 && !busy.has(t.id)
    && (isYouthSide(t) || (t.academyOf && t.academyOf !== "?" && !g.teams[t.academyOf]?.defunct) || (t.tier === 2 && /\bAcadem(y|ia|ie)\b/i.test(t.name))));
  const mine = (t: Team) => Number(t.academyOf === g.userTeamId);
  const ranked = pool.sort((a, b) => mine(b) - mine(a) || strength(g, b) - strength(g, a));
  const size: 8 | 16 = ranked.length >= 16 ? 16 : 8;
  const field = ranked.slice(0, size);
  if (field.length < 8) return;
  const prize = lan ? LAN_PRIZE : PRIZE;
  const name = `${REGION_NAMES[g.region]} Youth & Campus ${lan ? "LAN" : "Cup"} ${g.season}${lan ? "" : ` #${k + 1}`}`;
  const seeds = [...field].sort((a, b) => strength(g, b) - strength(g, a)).map((t) => t.id);
  g.comps.push({ id: `t2-yc-${g.region}-${g.season}-${k}`, name, short: "Youth", kind: "event", start: g.date, end: addDays(g.date, size === 16 ? 9 : 8),
    status: "upcoming", format: size === 16 ? "de16" : "de8", seeds, region: g.region,
    prize: SPLIT[size].map((x) => Math.round(prize * x / 500) * 500), tier2: { kind: "youth", prize, lan } });
  const side = field.find((t) => t.academyOf === g.userTeamId);
  if (side) addMsg(g, { from: "Akademi", kind: "staff", subject: `Akademi main di ${name}`,
    body: `${size} tim akademi, youth dan kampus, double elimination. Tim akademi dijalankan pelatih akademi; hasilnya masuk laporan bulanan.`, link: `/competitions/t2-yc-${g.region}-${g.season}-${k}` });
}

onTier2Done("youth", (g, _rng, c, order) => {
  order.forEach((id, k) => {
    const t = g.teams[id];
    if (!t) return;
    const money = c.prize?.[k] ?? 0;
    if (t.academyOf === g.userTeamId && money) {
      const parent = g.teams[g.userTeamId];
      parent.balance += money;
      ledger(g, "Akademi", money, `Hadiah ${c.name}`);
    }
    if (k === 0) t.history = [`Juara ${c.name}`, ...(t.history ?? [])].slice(0, 40);
    for (const pid of t.starters) { const p = g.players[pid]; if (p) p.morale = clamp(p.morale + (k === 0 ? 6 : k < 2 ? 3 : 0), 0, 100); }
  });
  const side = order.find((id) => g.teams[id]?.academyOf === g.userTeamId);
  if (side) {
    const k = order.indexOf(side);
    const lan = !!c.tier2?.lan;
    const perks: string[] = [];
    if (k <= 1) {
      // the club's name grows with its academy; a title draws better teenagers to the next intake
      const parent = g.teams[g.userTeamId], a = g.academy!;
      const rep = k === 0 ? (lan ? 30 : 15) : 6, fans = k === 0 ? (lan ? 3000 : 1200) : 400;
      parent.reputation += rep; parent.fans += fans;
      a.prestige = Math.min(10, (a.prestige ?? 0) + (k === 0 ? (lan ? 4 : 2) : 1));
      perks.push(`reputasi klub +${rep}, fans +${fans.toLocaleString("id-ID")}`, `intake musim depan lebih berkualitas (prestise akademi ${a.prestige}/10)`);
      // the standout of the run: more of his ceiling becomes visible and reachable
      const xs = g.teams[side].starters.map((id) => g.players[id]).filter(Boolean);
      const star = xs.sort((x, y) => (y.pa - computeCA(y)) - (x.pa - computeCA(x)))[0];
      if (star) {
        const up = k === 0 ? (lan ? 4 : 3) : 1;
        star.pa = Math.min(200, star.pa + up);
        if (star.paSample) star.paSample.base += up;
        star.morale = clamp(star.morale + 5, 0, 100);
        perks.push(`${star.handle} bersinar: potensinya naik`);
      }
    }
    addMsg(g, { from: "Akademi", kind: "staff", important: k === 0, subject: `${c.name}: akademi ${k === 0 ? "juara!" : `finis ${c.placings?.[side]}`}`,
      body: `Juara: ${g.teams[order[0]]?.name}.${perks.length ? ` Dampaknya: ${perks.join("; ")}.` : ""}${k === 0 ? " Cek siapa yang siap naik ke tim utama." : ""}`, link: `/competitions/${c.id}` });
  }
});
