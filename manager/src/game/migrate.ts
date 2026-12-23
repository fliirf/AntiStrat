// Save migrations. Saves are plain JSON, so new fields are filled in on load instead of breaking
// older files. Each step is idempotent and safe to run on a save that already has the field.
import { openAgenda } from "./agenda";
import { APPROACHES, defaultPlan, type Approach } from "./gameplan";
import { ownerMigrate } from "./owner";
import { addMsg } from "./inbox";
import { assignHomes, isImport, teamHome, wageMarket } from "./subregions";
import { academyPlayers, ensureAcademyTeam } from "./academy";
import { ensureYouthTeams } from "./youth";
import { Rng } from "./rng";
import { chDates, ensureChallengers, isAcademyTeam } from "./challengers";
import { stageWeeks } from "./calendar";
import { ensureGpr, gprSeries, gprWeekly } from "./gpr";
import { applyHosts, archiveOf, recordComp } from "./history";
import type { GameState } from "./types";

export const SAVE_VERSION = 5;

export function migrate(g: GameState): GameState {
  // v2: host cities, competition archive, academy sides marked
  if ((g.version ?? 1) < 2) {
    applyHosts(g);
    // finished competitions of the current season had no archive entry and gave no honours
    const arc = archiveOf(g);
    for (const c of g.comps) if (c.status === "done" && c.placings && !arc.some((a) => a.compId === c.id && a.season === g.season)) recordComp(g, c);
    // keep the old promotion log readable next to the new archive
    for (const t of Object.values(g.teams)) if (isAcademyTeam(t) && !t.academyOf) {
      const key = (n: string) => n.toLowerCase().replace(/\b(academy|academia|academie|global|esports|e-sports|gaming|team|club)\b/g, "").replace(/[^a-z0-9]+/g, "");
      const base = key(t.name);
      const parent = Object.values(g.teams).find((x) => x.id !== t.id && !isAcademyTeam(x) && key(x.name) === base)
        ?? Object.values(g.teams).find((x) => x.id !== t.id && !isAcademyTeam(x) && base.length >= 2 && key(x.name).startsWith(base));
      t.academyOf = parent?.id ?? "?";
    }
    g.version = 2;
  }
  // v3: the academy is a real Challengers side. If this season's Challengers has not started yet it is
  // redrawn with the academy in it; otherwise the side joins from next season.
  if (g.version < 3) {
    if (g.world === "asli") {
      ensureAcademyTeam(g);
      const ch = g.challengers;
      if (ch && ch.season === g.season && g.date < chDates(g.season).split1[0]) { ch.season = -1; ensureChallengers(g); }
    }
    g.version = 3;
  }
  // v4: the real world plays the VCT 2027 format. Stage 1 / Stage 2 of the current season that have
  // not started yet become Cups: their fixtures go, the field is decided by the Open Playoffs.
  if (g.version < 4) {
    if (g.world === "asli") {
      g.ruleset = "2027";
      const y = g.season;
      for (const c of g.comps) {
        const m = /^(?:(?:americas|emea|pacific|china)-)?(stage1|stage2)-(\d{4})$/.exec(c.id);
        if (!m || Number(m[2]) !== y || c.status !== "upcoming") continue;
        const n = m[1] === "stage1" ? 1 : 2;
        const start = n === 1 ? `${y}-04-29` : `${y}-08-05`;
        if (c.start <= g.date || start <= addDaysIso(g.date, 7)) continue;
        c.name = c.name.replace(/Stage \d/, `Cup ${n}`);
        c.short = `Cup ${n}`;
        const weeks = stageWeeks(c);
        const sf = n === 1 ? `${y}-05-20` : `${y}-08-26`, fin = n === 1 ? `${y}-05-23` : `${y}-08-29`;
        g.fixtures = g.fixtures.filter((f) => f.compId !== c.id);
        Object.assign(c, { start: weeks[0], end: fin, groups: { A: [], B: [] }, pending: true, playoff: { sf, final: fin },
          rosterLock: n === 1 ? [`${y}-05-09`, fin] : [`${y}-08-15`, fin] });
      }
      for (const c of g.comps) if (/^masters[12]-|^champions-/.test(c.id) && c.status === "upcoming") {
        if (c.id.startsWith("masters1")) Object.assign(c, { end: `${y}-03-07` });
        if (c.id.startsWith("masters2")) Object.assign(c, { start: `${y}-06-05`, end: `${y}-06-20` });
        if (c.id.startsWith("champions")) Object.assign(c, { start: `${y}-09-16`, end: `${y}-10-10`, rosterLock: [`${y}-08-30`, `${y}-10-10`] });
      }
    }
    g.version = 4;
  }
  // v5: Global Power Ranking, warmed up with this season's results
  if (g.version < 5) {
    if (!g.gpr) {
      ensureGpr(g);
      for (const f of [...g.fixtures].filter((x) => x.result).sort((a, b) => a.date.localeCompare(b.date))) gprSeries(g, f);
      gprWeekly(g);
    }
    g.version = 5;
  }
  // a founder sacked from his own organisation (before founders could not be): back in charge
  if (g.unemployed && g.unemployed.from === g.userTeamId && g.userTeamId.startsWith("org-user-")) {
    g.unemployed = undefined;
    g.owner.trust = Math.max(g.owner.trust, 35);
  }
  // VCT 2027 residency by home sub-region (with legacy exceptions for partners' imports)
  if (assignHomes(g) && !g.unemployed && g.teams[g.userTeamId]) {
    const t = g.teams[g.userTeamId];
    const imp = t.playerIds.map((id) => g.players[id]).filter((p) => p && isImport(g, p, t));
    addMsg(g, { from: "Riot Games", kind: "riot", important: true, subject: `Aturan residensi 2027: kandang ${teamHome(t)}`,
      body: `Mulai sekarang residensi dihitung per subregion: ${t.name} berkandang di ${teamHome(t)}, dan minimal 3 dari 5 starter harus residen ${teamHome(t)} (maksimal 2 import), di Opens maupun event VCT.` +
        (imp.length ? `\nDihitung import di roster kita: ${imp.map((p) => p.handle).join(", ")}.` : "") +
        (t.partner ? "\nImport yang sudah ada di roster partner dapat pengecualian legacy selama tetap di klub." : "") +
        (t.playerIds.length - imp.length < 3 ? "\nRoster kita belum punya 3 residen: rekrut pemain lokal sebelum match berikutnya, atau kita kalah WO." : ""), link: "/roster" });
  }
  // tier-2 wages follow the local market (subregions.ts wageMarket): rescale old estimates once
  if (g.world === "asli" && !g.wageMarket) {
    g.wageMarket = true;
    let mine = 0;
    for (const p of Object.values(g.players)) {
      const t = p.contract && p.teamId ? g.teams[p.teamId] : null;
      if (!t || t.tier !== 2 || t.youth) continue;
      const mk = wageMarket(t);
      if (mk >= 1) continue;
      const nw = Math.max(Math.round(12000 * mk / 1000) * 1000, Math.round(p.contract!.wage * mk / 1000) * 1000);
      if (t.id === g.userTeamId) mine += p.contract!.wage - nw;
      p.contract!.wage = nw;
    }
    if (mine > 0) addMsg(g, { from: "Manajemen", kind: "board", important: true, subject: "Gaji tier 2 disesuaikan dengan pasar lokal",
      body: `Gaji pemain tier 2 sekarang mengikuti standar scene lokal (${teamHome(g.teams[g.userTeamId])}). Total gaji tahunan roster kita turun $${Math.round(mine / 1000)}k.`, link: "/finances" });
  }
  // optional academy: a save that already runs one keeps it open
  if (g.academy && g.academy.open === undefined) g.academy.open = academyPlayers(g).length > 0 || g.academy.level > 1;
  if (g.world === "asli" && g.ruleset === "2027" && !g.youthCircuit) {
    g.youthCircuit = true;
    const side = g.teams[`${g.userTeamId}__academy`];
    if (side && g.academy?.open && !g.unemployed) ensureAcademyTeam(g);
    ensureYouthTeams(g, new Rng(g.rngSeed ^ 0x5eed));
    addMsg(g, { from: "Riot Games", kind: "riot", subject: "Akademi di VCT 2027: sirkuit Youth & Campus",
      body: "Riot cuma mengizinkan satu tim VCT per pemilik (Art. 15, kecuali tim Game Changers), jadi tim akademi tidak bisa ikut Opens. Akademi, tim youth dan tim kampus sekarang main di Youth & Campus Cup regional (Februari, Mei, Agustus, dan LAN Oktober). " +
        "Akademi sekarang opsional: buka atau tutup dari layar Akademi. Kalau mau akademi ikut Opens, ajukan pengecualian ke Riot (Art. 17) dengan nama dan brand terpisah; kalau disetujui, tim itu jalan sendiri tanpa diatur klub.", link: "/academy" });
  }
  // the old per-map playbook became round cards: keep what the manager had chosen
  for (const t of Object.values(g.teams)) {
    const old = (t.tactics as { playbook?: Record<string, { atk?: string; def?: string }> } | undefined)?.playbook;
    if (!old) continue;
    for (const [m, pb] of Object.entries(old)) if (!t.tactics.plans?.[m]) {
      const p = defaultPlan(t, m);
      if (pb.atk && pb.atk in APPROACHES) { p.atk.approach = pb.atk as Approach; p.atk.mix = { ...p.atk.mix, [pb.atk]: 2 }; }
      if (pb.def === "aggro") { p.def.setup = "agresif"; p.def.mix = { ...p.def.mix, agresif: 2 }; }
      t.tactics.plans = { ...(t.tactics.plans ?? {}), [m]: p };
    }
    delete (t.tactics as { playbook?: unknown }).playbook;
  }
  ownerMigrate(g);
  // daily work (agenda.ts): an older save gets this week's meetings straight away
  if (!g.daily && !g.unemployed && !g.gameOver && g.teams[g.userTeamId]) { const rng = new Rng(g.rngSeed ^ 0xda11); openAgenda(g, rng); }
  return g;
}

const addDaysIso = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
