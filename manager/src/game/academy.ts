// Youth academy and its Challengers side (GDD "Akademi & regen"). Unsigned teenagers can join the
// academy; they train with the first-team coaches at lower attention, play a monthly Challengers
// block that gives them minutes, and can be promoted to the main roster from age 18. Each new season
// brings an intake of regens whose quality depends on the academy level.
import { addXp, LEVEL } from "./growth";
import { ageOn } from "./dates";
import { COUNTRIES } from "./data/countries";
import { addMsg, ledger } from "./inbox";
import { computeCA } from "./player";
import { clamp, Rng, sigmoid } from "./rng";
import { MAX_ROSTER, MIN_WAGE, signPlayer, transferWindowOpen } from "./transfers";
import type { GameState, Player } from "./types";
import { IdGen, makePlayer } from "./world";

type AcademyState = NonNullable<GameState["academy"]>;

export const academy = (g: GameState): AcademyState => (g.academy ??= { level: 1, season: { w: 0, l: 0 } });
export const academyPlayers = (g: GameState) => Object.values(g.players).filter((p) => p.academyOf === g.userTeamId);
export const capacity = (g: GameState) => 4 + academy(g).level * 2;
export const upgradeCost = (level: number) => (level === 1 ? 150000 : level === 2 ? 300000 : 0);
export const monthlyCost = (g: GameState) => academy(g).level * 8000 + academyPlayers(g).length * 1500;
export const academyAttention = (g: GameState) => 0.45 + academy(g).level * 0.1;

/** Unsigned teenagers the user could bring into the academy. */
export const academyCandidates = (g: GameState) => Object.values(g.players).filter((p) => !p.teamId && !p.academyOf && ageOn(p.birth, g.date) <= 20);

export function joinAcademy(g: GameState, p: Player): string {
  if (p.teamId || p.academyOf) return "Pemain ini tidak tersedia.";
  if (academyPlayers(g).length >= capacity(g)) return `Akademi penuh (${capacity(g)} pemain). Tingkatkan level untuk menambah kapasitas.`;
  if (computeCA(p) >= 128) return `${p.handle} merasa sudah siap untuk kontrak tim utama, bukan akademi.`;
  p.academyOf = g.userTeamId;
  p.club = `${g.teams[g.userTeamId].short} Academy`;
  g.knowledge[p.id] = clamp((g.knowledge[p.id] ?? 0) + 25, 0, 95);
  return `${p.handle} bergabung dengan akademi.`;
}

export function releaseFromAcademy(p: Player) {
  p.academyOf = undefined;
  p.club = "Tanpa tim (Premier)";
}

export function promote(g: GameState, rng: Rng, p: Player): string {
  const t = g.teams[g.userTeamId];
  if (ageOn(p.birth, g.date) < 18) return "Umur minimal 18 untuk tim utama di liga partner.";
  if (t.playerIds.length >= MAX_ROSTER) return "Roster tim utama sudah penuh.";
  const w = transferWindowOpen(g);
  if (!w.open) return w.reason!;
  p.academyOf = undefined;
  signPlayer(g, rng, p, t, 0, { wage: MIN_WAGE, years: 3, signingBonus: 0, buyout: 500000, starter: false, streaming: false });
  addMsg(g, { from: "Akademi", kind: "player", subject: `${p.handle} naik ke tim utama`, body: `Kontrak 3 musim dengan gaji minimum liga. Dari akademi ke panggung VCT.`, link: `/player/${p.id}` });
  return `${p.handle} dipromosikan.`;
}

export function upgradeAcademy(g: GameState): string {
  const a = academy(g);
  const cost = upgradeCost(a.level);
  const t = g.teams[g.userTeamId];
  if (!cost) return "Akademi sudah level maksimum.";
  if (t.balance < cost) return "Saldo tidak cukup.";
  t.balance -= cost;
  ledger(g, "Akademi", -cost, `Upgrade ke level ${a.level + 1}`);
  a.level++;
  return `Akademi naik ke level ${a.level}.`;
}

/** Monthly: running costs and a block of four Challengers matches. */
export function academyMonthly(g: GameState, rng: Rng) {
  const a = academy(g);
  const t = g.teams[g.userTeamId];
  const cost = monthlyCost(g);
  t.balance -= cost;
  ledger(g, "Akademi", -cost, "Operasional dan uang saku pemain akademi");
  const squad = academyPlayers(g).sort((x, y) => computeCA(y) - computeCA(x));
  if (squad.length < 5) { a.lastMonth = "Kurang dari 5 pemain: tim Challengers tidak bisa bertanding."; return; }
  const top = squad.slice(0, 5);
  const str = top.reduce((s, p) => s + computeCA(p), 0) / 5;
  let w = 0;
  for (let i = 0; i < 4; i++) if (rng.chance(sigmoid((str - (106 + rng.gauss(0, 8))) / 7))) w++;
  a.season.w += w; a.season.l += 4 - w;
  for (const p of top) { p.morale = clamp(p.morale + (w >= 3 ? 3 : w <= 1 ? -2 : 0), 0, 100); p.fatigue = clamp(p.fatigue + 4, 0, 100); addXp(p, 8, LEVEL.challengers); }
  const star = rng.pick(top);
  a.lastMonth = `Challengers bulan ini: ${w}-${4 - w}. ${w >= 3 ? `${star.handle} menonjol.` : ""}`.trim();
  if (w === 4) addMsg(g, { from: "Akademi", kind: "staff", subject: `Akademi menyapu bersih Challengers bulan ini`, body: `${star.handle} jadi bintang. Pertimbangkan promosi ke tim utama.`, link: "/academy" });
}

/** Season start: intake of regens straight into the academy. */
export function academyIntake(g: GameState, rng: Rng) {
  const a = academy(g);
  a.season = { w: 0, l: 0 };
  const slots = Math.min(1 + a.level, capacity(g) - academyPlayers(g).length);
  if (slots <= 0) return;
  const gen = new IdGen(g.idCounter);
  const used = new Set(Object.values(g.players).map((p) => p.handle));
  const names: string[] = [];
  for (let i = 0; i < slots; i++) {
    const ca = Math.round(clamp(rng.gauss(88 + a.level * 4, 8), 65, 118));
    const p = makePlayer(rng, gen, used, { region: g.region, ca, age: rng.int(16, 17), tier: "challengers", date: g.date,
      pa: Math.round(clamp(rng.gauss(120 + a.level * 8, 20), ca + 10, 195)) });
    p.story = [`Lulus seleksi akademi ${g.teams[g.userTeamId].short} dari ${COUNTRIES[p.nationality].name}.`];
    p.academyOf = g.userTeamId;
    p.club = `${g.teams[g.userTeamId].short} Academy`;
    g.players[p.id] = p;
    g.knowledge[p.id] = 45;
    names.push(p.handle);
  }
  g.idCounter = gen.n;
  addMsg(g, { from: "Akademi", kind: "staff", important: true, subject: `Intake akademi: ${names.length} pemain baru`, body: `${names.join(", ")} bergabung lewat seleksi musim ini.`, link: "/academy" });
}
