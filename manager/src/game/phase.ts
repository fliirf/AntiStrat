// Where the club is in the year, and what a manager should have in order at that point. The phase
// drives the recommended training, the dashboard's checklist and the beginner's guide.
import { MAP_NAMES } from "./data/agents";
import { delegated } from "./delegate";
import { addDays, daysBetween, fmtShort } from "./dates";
import { isMine, nextUserEvent } from "./competition";
import { opensDates } from "./opens";
import { matchProgram } from "./programs";
import { lineupIssues, rosterIssues } from "./rules";
import { bookingView, scrimSessions } from "./scrims";
import { squad } from "./daily";
import { upcomingTrips } from "./travel";
import type { GameState } from "./types";

export type PhaseKey = "offseason" | "persiapan" | "turnamen" | "jeda";
export interface Phase { key: PhaseKey; label: string; goal: string; target?: { name: string; date: string }; days?: number }

/** With no match on the calendar: what the club can aim for next. */
export function nextChance(g: GameState): { name: string; date: string } | null {
  const mine = g.userTeamId;
  const list = g.comps.filter((c) => c.start > g.date && isMine(g, c) && (g.ruleset !== "2027" ? c.kind === "league" : (c.field ?? c.seeds ?? c.qualified)?.includes(mine))).map((c) => ({ name: c.name, date: c.start }));
  if (g.ruleset === "2027" && g.region !== "china") for (const o of opensDates(g.season)) if (o.oq > g.date) list.push({ name: `Opens ${o.cycle === "cup1" ? "Cup 1" : o.cycle === "cup2" ? "Cup 2" : "Kickoff"}`, date: o.oq });
  return list.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

export function phase(g: GameState): Phase {
  const { fixture, slot } = nextUserEvent(g);
  const next = fixture ? { name: `vs ${g.teams[fixture.home === g.userTeamId ? fixture.away : fixture.home].short}`, date: fixture.date } : slot ? { name: slot.label, date: slot.date } : nextChance(g);
  const days = next ? daysBetween(g.date, next.date) : undefined;
  const t = { target: next ?? undefined, days };
  if (days !== undefined && days <= 7 && (fixture || slot)) return { key: "turnamen", label: "Minggu pertandingan", goal: "Pemain segar, strategi siap, dan lawan sudah dipelajari.", ...t };
  if (days !== undefined && days <= 28) return { key: "persiapan", label: "Persiapan turnamen", goal: "Bangun strategi lewat scrim dan playbook, lalu kurangi beban menjelang match.", ...t };
  const m = Number(g.date.slice(5, 7));
  if (m >= 11) return { key: "offseason", label: "Offseason", goal: "Waktunya merombak skuad, memulihkan pemain, dan membangun fondasi musim depan.", ...t };
  return { key: "jeda", label: "Jeda antar turnamen", goal: "Benahi kelemahan dari turnamen terakhir sebelum yang berikutnya mulai.", ...t };
}

export interface Task { key: string; label: string; why: string; to: string; done: boolean; staff?: boolean }

/** What should be in order in this phase. Ticks itself from the state of the club. */
export function phaseTasks(g: GameState): Task[] {
  if (g.unemployed) return [];
  const t = g.teams[g.userTeamId], p = phase(g), d = g.daily, ps = squad(g);
  const out: Task[] = [];
  const add = (key: string, label: string, why: string, to: string, done: boolean, staff = false) => out.push({ key, label, why, to, done, staff });
  const legal = !rosterIssues(g, t).length && !lineupIssues(g, t, t.starters).length;
  const booked = !!bookingView(g).partner || !scrimSessions(g, g.date);
  const program = matchProgram(t.tactics.training)?.key;
  const tired = ps.filter((x) => t.starters.includes(x.id) && x.fatigue > 55);
  const top3 = t.tactics.mapPriority.slice(0, 3);
  const weak = top3.filter((m) => (t.tactics.familiarity[m] ?? 50) < 60);
  const ending = ps.filter((x) => x.contract && !x.loan && !x.preContract && daysBetween(g.date, x.contract.end) < 150);
  const scouting = !!d?.missions.length || g.shortlist.length >= 3;
  if (p.key === "offseason") {
    add("roster", "Lengkapi skuad yang sah", "Minimal enam pemain dan lima starter sesuai aturan region.", "/roster", legal && t.playerIds.length >= 6);
    add("kontrak", ending.length ? `Putuskan kontrak ${ending.slice(0, 2).map((x) => x.handle).join(", ")}${ending.length > 2 ? ` dan ${ending.length - 2} lainnya` : ""}` : "Kontrak pemain aman", "Pemain yang kontraknya habis pergi gratis.", ending.length === 1 ? `/player/${ending[0].id}` : "/roster", !ending.length);
    add("scout", "Kirim scout cari pemain", "Offseason waktu paling mudah merekrut. Laporan butuh sekitar 10 hari.", "/scouting", scouting, delegated(g, "scouting"));
    add("camp", "Rencanakan bootcamp", "Tanpa match, seminggu latihan intensif paling terasa hasilnya.", "/training/bootcamp", !!g.travel?.lastCamp && daysBetween(g.travel.lastCamp, g.date) < 90);
  } else if (p.key === "persiapan") {
    add("roster", "Pastikan lima starter sah", "Lineup yang melanggar aturan bisa kalah WO.", "/roster", legal);
    add("scrim", "Cari partner scrim minggu ini", "Scrim menaikkan chemistry dan pengalaman paling cepat.", "/training/scrim", booked, delegated(g, "scrim"));
    add("map", weak.length ? `Kuatkan ${weak.map((m) => MAP_NAMES[m]).join(", ")}` : "Tiga map andalan siap", "Familiaritas di bawah 60 bikin eksekusi strategi gagal.", "/training", !weak.length);
    const trip = upcomingTrips(g).find((x) => x.gap >= 3 && !x.locked);
    if (trip) add("trip", `Atur keberangkatan ke ${trip.comp.host!.city}`, `Beda waktu ${trip.gap} jam. Berangkat lebih awal menghilangkan jet lag.`, "/training/bootcamp", !!g.travel?.plans[trip.comp.id]);
  } else if (p.key === "turnamen") {
    const f = nextUserEvent(g).fixture;
    add("roster", "Pastikan lima starter sah", "Lineup yang melanggar aturan bisa kalah WO.", "/roster", legal);
    add("fit", tired.length ? `Turunkan beban ${tired.map((x) => x.handle).join(", ")}` : "Starter cukup segar", "Kelelahan di atas 55 menurunkan performa di match.", "/training/pemain", !tired.length, delegated(g, "beban"));
    add("prog", "Pakai program ringan menjelang match", "Persiapan match dan Pemulihan menjaga pemain tetap segar.", "/training", ["lawan", "pemulihan", "taktik"].includes(program ?? "") || t.tactics.training.intensity <= 55, delegated(g, "latihan"));
    if (f) add("lawan", "Baca laporan lawan", `Match ${fmtShort(f.date)}. Lihat map kuat mereka dan atur strategi.`, `/match/${f.id}`, g.prep?.fixture === f.id && !!g.prep.focus);
  } else {
    const all = Object.entries(t.tactics.familiarity).filter(([m]) => t.tactics.mapPriority.slice(0, 5).includes(m)).sort((a, b) => a[1] - b[1])[0];
    add("map", all && all[1] < 60 ? `Garap map terlemah: ${MAP_NAMES[all[0]]}` : "Map pool cukup kuat", "Lawan memilih map yang kita hindari.", "/training", !all || all[1] >= 60 || d?.mapFocus === all[0]);
    add("scrim", "Cari partner scrim minggu ini", "Tanpa match, scrim satu-satunya sumber pengalaman.", "/training/scrim", booked, delegated(g, "scrim"));
    add("scout", "Kirim scout", "Cari pengganti sebelum jendela transfer berikutnya.", "/scouting", scouting, delegated(g, "scouting"));
    add("fit", tired.length ? `Pulihkan ${tired.map((x) => x.handle).join(", ")}` : "Pemain sudah pulih", "Jeda waktu terbaik buat istirahat.", "/training/pemain", !tired.length, delegated(g, "beban"));
  }
  return out;
}

export interface GuideStep { key: string; label: string; help: string; to: string; done: boolean }
/** First steps for a new manager; each one ticks itself when done. */
export function guide(g: GameState): GuideStep[] | null {
  const d = g.daily;
  if (!d || d.guideOff || g.unemployed) return null;
  const seen = (p: string) => !!d.seen?.includes(p);
  const did = (kind: string) => d.items.some((x) => x.kind === kind && x.chosen !== undefined && !x.auto);
  const steps: GuideStep[] = [
    { key: "roster", label: "Kenalan sama pemainmu", help: "Lima starter main di match. CA adalah kemampuan sekarang.", to: "/roster", done: seen("/roster") },
    { key: "rapat", label: "Pilih program latihan minggu ini", help: "Kartu yang ditandai Saran staf selalu aman dipilih.", to: "/agenda", done: did("rapat") || delegated(g, "latihan") },
    { key: "scrim", label: "Ajak satu tim scrim", help: "Latihan lawan tim lain. Pilih yang peluang maunya tinggi dulu.", to: "/training/scrim", done: !!bookingView(g).partner || did("scrim") || delegated(g, "scrim") },
    { key: "taktik", label: "Lihat strategi tim", help: "Agent dan rencana per map. Boleh dibiarkan dulu.", to: "/tactics", done: seen("/tactics") },
    { key: "scout", label: "Kirim scout cari pemain", help: "Hasilnya datang beberapa hari lagi di Agenda.", to: "/scouting", done: d.missions.length > 0 || did("scout") || delegated(g, "scouting") },
    { key: "owner", label: "Cek target owner", help: "Kepercayaan owner menentukan nasibmu di akhir musim.", to: "/club", done: seen("/club") },
    { key: "staf", label: "Putuskan apa yang dipegang staf", help: "Terlalu banyak kerjaan? Serahkan sebagian ke staf.", to: "/training/staf", done: seen("/training/staf") || Object.values(d.delegate).some(Boolean) },
  ];
  return steps.every((s) => s.done) ? null : steps;
}
export const GUIDE_PAGES = ["/roster", "/tactics", "/club", "/training/staf"];

export const daysLeft = (g: GameState, date: string) => daysBetween(g.date, date);
export const soon = (g: GameState, n: number) => addDays(g.date, n);
