// What the dashboard shows, worked out from the game state (read only).
import { isMine } from "../game/competition";
import { addDays, daysBetween, fmtDate, fmtShort, weekday } from "../game/dates";
import { infraTodos } from "../game/infra";
import { opensDates } from "../game/opens";
import { nextUserFixture } from "../game/competition";
import { lineupIssues, rosterIssues } from "../game/rules";
import { SESSION_LABEL } from "../game/tactics";
import type { Competition, Fixture, GameState, InboxAction } from "../game/types";
import type { IconName } from "./icons";

export interface Todo { key: string; icon: IconName; tone: "bad" | "warn" | "accent"; title: string; sub: string; to: string; state?: { id: string } }

const ACTION: Partial<Record<InboxAction["type"], [IconName, string]>> = {
  transferBid: ["swap", "Tawaran transfer menunggu jawaban"],
  sponsorOffer: ["money", "Tawaran sponsor menunggu jawaban"],
  press: ["mic", "Media menunggu jawabanmu"],
  jobOffer: ["briefcase", "Tawaran pekerjaan menunggu jawaban"],
};
const names = (g: GameState, ids: string[]) => {
  const n = ids.map((id) => g.players[id].handle);
  return n.length > 3 ? `${n.slice(0, 3).join(", ")} dan ${n.length - 3} lainnya` : n.join(", ");
};

/** Things that need the manager, most urgent first. */
export function todos(g: GameState): Todo[] {
  const out: Todo[] = [];
  const team = g.teams[g.userTeamId];
  if (!g.unemployed) {
    for (const x of rosterIssues(g, team)) out.push({ key: x, icon: "flag", tone: "bad", title: "Roster belum memenuhi aturan", sub: x, to: /coach|manager/.test(x) ? "/staff" : "/roster" });
    lineupIssues(g, team, team.starters).forEach((x, i) => out.push({ key: `lineup${i}`, icon: "team", tone: "bad", title: "Starter belum sah", sub: x, to: "/roster" }));
    const nf = nextUserFixture(g);
    if (nf && daysBetween(g.date, nf.date) === 1 && !(g.prep?.fixture === nf.id && g.prep.focus))
      out.push({ key: "prep", icon: "flag", tone: "accent", title: "Pilih sesi terakhir sebelum match", sub: "Bedah lawan, latihan map pick, atau istirahat", to: `/match/${nf.id}` });
  }
  if (!g.unemployed) for (const x of infraTodos(g)) out.push({ ...x, icon: "home", to: "/facilities" });
  if (!g.unemployed && g.academy?.trial) out.push({ key: "trial", icon: "team", tone: "accent", title: "Hasil seleksi akademi menunggu", sub: `Pilih pemain sebelum ${fmtShort(g.academy.trial.until)}`, to: "/academy" });
  if (g.press?.open) out.push({ key: "press", icon: "mic", tone: "accent", title: "Konferensi pers menunggu", sub: "Wartawan sudah siap dengan pertanyaan", to: "/press" });
  for (const m of g.inbox) {
    const a = m.action && !m.resolved ? ACTION[m.action.type] : undefined;
    if (a) out.push({ key: m.id, icon: a[0], tone: "accent", title: m.subject, sub: a[1], to: "/inbox", state: { id: m.id } });
  }
  for (const n of g.circuit?.next ?? []) if (n.user === "invited" && n.date >= g.date) out.push({ key: n.id, icon: "cup", tone: "accent", title: `Undangan ${n.name}`, sub: `Jawab sebelum ${fmtShort(n.date)}`, to: "/challengers/sirkuit" });
  if (g.unemployed) return out;
  const ps = team.playerIds.map((id) => g.players[id]);
  const one = (key: string, icon: IconName, ids: string[], title: string, sub: string, to: string) => {
    if (ids.length) out.push({ key, icon, tone: "warn", title, sub, to: ids.length === 1 ? `/player/${ids[0]}` : to });
  };
  const hurt = ps.filter((p) => p.injuryUntil && p.injuryUntil > g.date && !team.starters.includes(p.id));
  one("hurt", "medical", hurt.map((p) => p.id), `${names(g, hurt.map((p) => p.id))} cedera`, hurt.map((p) => `${p.handle} sampai ${fmtShort(p.injuryUntil!)}`).join(", "), "/roster");
  const tired = ps.filter((p) => p.fatigue > 65).map((p) => p.id);
  one("tired", "medical", tired, `${names(g, tired)} kelelahan`, "Fatigue di atas 65, risiko cedera naik", "/training");
  const low = ps.filter((p) => p.morale < 40).map((p) => p.id);
  one("low", "mood", low, `Morale ${names(g, low)} rendah`, "Di bawah 40, performa ikut turun", "/dynamics");
  const ending = ps.filter((p) => p.contract && !p.loan && !p.preContract && daysBetween(g.date, p.contract.end) < 120).sort((a, b) => a.contract!.end.localeCompare(b.contract!.end));
  one("ending", "contract", ending.map((p) => p.id), `Kontrak ${names(g, ending.map((p) => p.id))} hampir habis`, `Paling dekat ${fmtDate(ending[0]?.contract?.end ?? g.date)}`, "/roster");
  return out;
}

export interface SeasonStep { c: Competition; state: "done" | "now" | "next"; when: string; note: string }

/** The season's main competitions with the club's result in each. */
export function seasonSteps(g: GameState): SeasonStep[] {
  const me = g.userTeamId;
  return g.comps.filter((c) => isMine(g, c) && (c.kind === "league" || c.kind === "event") && (!(c.thirdParty || c.tier2) || (c.field ?? c.seeds)?.includes(me)))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((c) => {
      const mine = g.fixtures.filter((f) => f.compId === c.id && (f.home === me || f.away === me));
      const won = mine.filter((f) => f.result?.winner === me).length, lost = mine.filter((f) => f.result && f.result.winner !== me).length;
      const state = c.status === "done" || g.date > c.end ? "done" : g.date >= c.start ? "now" : "next";
      const left = daysBetween(g.date, c.start);
      const place = c.placings?.[me];
      const note = state === "next" ? (mine.length || c.qualified?.includes(me) || c.field?.includes(me) ? `Lolos, ${left} hari lagi` : `${left} hari lagi`)
        : !mine.length ? (c.seeds?.includes(me) ? "Tanpa match" : "Tidak ikut") : place ? (/^\d/.test(place) ? `Peringkat ${place}` : place) : `${won} menang, ${lost} kalah`;
      return { c, state, when: `${fmtShort(c.start)} – ${fmtShort(c.end)}`, note };
    });
}

/** With no match on the calendar: what the club can aim for next. */
export function nextChance(g: GameState): { name: string; date: string } | null {
  const me = g.userTeamId;
  const list = g.comps.filter((c) => c.start > g.date && isMine(g, c) && (g.ruleset !== "2027" ? c.kind === "league" : (c.field ?? c.seeds ?? c.qualified)?.includes(me))).map((c) => ({ name: c.name, date: c.start }));
  if (g.ruleset === "2027" && g.region !== "china") for (const o of opensDates(g.season)) if (o.oq > g.date) list.push({ name: `Opens ${o.cycle === "cup1" ? "Cup 1" : o.cycle === "cup2" ? "Cup 2" : "Kickoff"}`, date: o.oq });
  return list.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

export interface Day { date: string; match?: Fixture; sessions: string[] }

/** The coming seven days: training sessions, or the match that replaces them. */
export function week(g: GameState): Day[] {
  const plan = g.teams[g.userTeamId].tactics.training.week;
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(g.date, i);
    const match = g.fixtures.find((f) => f.date === date && (f.home === g.userTeamId || f.away === g.userTeamId));
    return { date, match, sessions: [...new Set(plan[weekday(date)].map((s) => SESSION_LABEL[s]))] };
  });
}

/** Net cash per month of the season so far. */
export function monthlyNet(g: GameState): [string, number][] {
  const m = new Map<string, number>();
  for (const l of g.ledger) if (l.date >= `${g.season - 1}-12-01`) m.set(l.date.slice(0, 7), (m.get(l.date.slice(0, 7)) ?? 0) + l.amount);
  return [...m.entries()].sort();
}
