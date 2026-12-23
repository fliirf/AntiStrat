// The manager's agenda: decisions that come up as days pass. Monday's training meeting and scrim
// booking, the review after a match, scout reports, the monthly budget, breaks between events, the
// end-of-season meeting and everyday situations. Every item has a staff recommendation. An item
// left open is settled by staff when its day is over, so nothing ever blocks the calendar.
import { MAP_NAMES } from "./data/agents";
import { budgetCost, chargeBudget, daily, focusMap, isOut, log, me, mondayOf, onLeave, snapshot, squad, type BudgetLevel, type BudgetLine } from "./daily";
import { delegated, dutySkill, dutyStaff, staffPick, type Duty } from "./delegate";
import { addDays, daysBetween, fmtShort, monthName, weekday } from "./dates";
import { suggestDrill } from "./drills";
import { findings, standout, type Finding } from "./debrief";
import { nextUserEvent } from "./competition";
import { money } from "./format";
import { cardLabel, masteryOf } from "./gameplan";
import { newId } from "./inbox";
import { computeCA } from "./player";
import { phase } from "./phase";
import { applyProgram, matchProgram, programOf, PROGRAMS, type ProgramKey } from "./programs";
import { clamp, type Rng } from "./rng";
import { askPartner, autoBook, booking, partners, scrimLog, scrimSessions } from "./scrims";
import { autoScout, BRIEFS, missionReport, type Lead } from "./scoutmissions";
import { applyScene, nextScene } from "./situations";
import { campBlock, campCost, campNow, startCamp } from "./travel";
import { giveBreak, canBreak } from "./wellbeing";
import type { AttrKey, GameState } from "./types";

export type WorkKind = "rapat" | "scrim" | "hasilscrim" | "evaluasi" | "scout" | "keuangan" | "jeda" | "offseason" | "situasi";
export interface WorkOption { label: string; help: string; to?: string }
export interface WorkItem {
  id: string; kind: WorkKind; date: string; due: string;
  title: string; body: string;
  facts?: [string, string, ("good" | "bad" | "warn")?][];
  options: WorkOption[];
  rec: number; why: string;              // staff recommendation
  by?: string;                           // staff id behind the recommendation
  chosen?: number; outcome?: string; auto?: boolean; closed?: string;
  d: { keys?: string[]; leads?: Lead[]; fixture?: string; scene?: string; data?: Record<string, string | number>; fixes?: { attrs?: AttrKey[]; map?: string; player?: string; label: string }[] };
}

export const KIND: Record<WorkKind, { label: string; duty?: Duty; icon: "team" | "swap" | "flag" | "scout" | "money" | "home" | "cup" | "mood" | "search" }> = {
  rapat: { label: "Rapat latihan", duty: "latihan", icon: "team" },
  scrim: { label: "Scrim", duty: "scrim", icon: "swap" },
  hasilscrim: { label: "Hasil scrim", duty: "scrim", icon: "swap" },
  evaluasi: { label: "Evaluasi match", duty: "evaluasi", icon: "search" },
  scout: { label: "Laporan scout", duty: "scouting", icon: "scout" },
  keuangan: { label: "Anggaran", duty: "keuangan", icon: "money" },
  jeda: { label: "Rencana jeda", icon: "flag" },
  offseason: { label: "Rapat akhir musim", icon: "cup" },
  situasi: { label: "Situasi tim", icon: "mood" },
};

export const openItems = (g: GameState): WorkItem[] => (g.unemployed ? [] : (g.daily?.items ?? []).filter((x) => x.chosen === undefined));
/** Items that make Lanjut stop at the agenda first. */
export const mustSee = (g: GameState) => (g.daily?.pace === "penting" ? [] : openItems(g).filter((x) => x.due <= g.date));

function push(g: GameState, it: Omit<WorkItem, "id" | "date" | "due"> & { due?: number }) {
  const d = daily(g);
  const { due, ...rest } = it;
  const item: WorkItem = { ...rest, id: newId(g, "ag"), date: g.date, due: addDays(g.date, due ?? 0) };
  d.items.unshift(item);
  // keep every open item and the latest closed ones
  const closed = d.items.filter((x) => x.chosen !== undefined);
  if (closed.length > 24) { const drop = new Set(closed.slice(24).map((x) => x.id)); d.items = d.items.filter((x) => !drop.has(x.id)); }
  return item;
}

// ---------------------------------------------------------------- answers

const COACH = "Staf pelatih";
const nm = (g: GameState, id?: string) => (id && g.staff[id]?.name) || COACH;

function apply(g: GameState, rng: Rng, x: WorkItem, i: number): string {
  const d = daily(g), t = me(g);
  const key = x.d.keys?.[i];
  switch (x.kind) {
    case "rapat": {
      if (key === "tetap") return "Jadwal minggu lalu dipakai lagi.";
      applyProgram(g, key as ProgramKey);
      return `Program minggu ini: ${programOf(key!)!.label}.`;
    }
    case "scrim": {
      if (key === "auto") { const p = autoBook(g, rng); return p ? `${p.name} setuju scrim minggu ini.` : "Tidak ada tim yang mau scrim minggu ini. Sesi scrim diganti latihan internal."; }
      const p = g.teams[key!];
      return askPartner(g, rng, key!, g.manager.name) ? `${p.name} setuju. Scrim minggu ini lawan mereka.` : `${p.name} menolak.`;
    }
    case "hasilscrim": {
      const s = scrimLog(g).filter((l) => l.date >= mondayOf(x.date));
      if (key === "vod") { for (const m of new Set(s.map((l) => l.map))) t.tactics.familiarity[m] = clamp((t.tactics.familiarity[m] ?? 50) + 2, 0, 100); for (const p of squad(g)) p.fatigue = clamp(p.fatigue + 2, 0, 100); return "Tim membedah rekaman scrim. Familiaritas map yang dimainkan naik."; }
      const p = g.players[String(x.d.data?.p)];
      if (key === "dampingi" && p) { p.morale = clamp(p.morale + 5, 0, 100); p.stress = clamp((p.stress ?? 20) - 5, 0, 100); if (!p.focus || p.focus === "umum") p.focus = "aim"; return `${p.handle} dapat pendampingan dan fokus latihan mekanik.`; }
      for (const q of squad(g)) q.fatigue = clamp(q.fatigue - 3, 0, 100);
      return "Tim pulang lebih awal dan istirahat.";
    }
    case "evaluasi": {
      const f = x.d.fixes?.[i];
      if (!f) { for (const p of squad(g)) { d.rest[p.id] = g.date > (d.rest[p.id] ?? "") ? g.date : d.rest[p.id]; p.stress = clamp((p.stress ?? 20) - 5, 0, 100); p.morale = clamp(p.morale + 2, 0, 100); } return "Tim libur sehari penuh."; }
      if (f.map) { t.tactics.familiarity[f.map] = clamp((t.tactics.familiarity[f.map] ?? 50) + 5, 0, 100); focusMap(g, f.map); return `Tim membedah ulang ${MAP_NAMES[f.map]}. Latihan playbook fokus ke sana.`; }
      if (f.player) { const p = g.players[f.player]; if (p) { p.morale = clamp(p.morale + 7, 0, 100); p.stress = clamp((p.stress ?? 20) - 8, 0, 100); } return `${p?.handle ?? "Pemain"} merasa didukung setelah review pribadi.`; }
      d.fix = { attrs: f.attrs ?? [], label: f.label, until: addDays(g.date, 8) };
      return `Fokus seminggu ke depan: ${f.label.toLowerCase()}.`;
    }
    case "scout": {
      const ids = (x.d.leads ?? []).map((l) => l.id);
      const take = key === "semua" ? ids : key === "teratas" ? ids.slice(0, 1) : [];
      for (const id of take) if (!g.shortlist.includes(id)) g.shortlist.push(id);
      return take.length ? `${take.map((id) => g.players[id]?.handle).filter(Boolean).join(", ")} masuk shortlist.` : "Laporan disimpan.";
    }
    case "keuangan": {
      const lv = { hemat: [0, 0, 0], normal: [1, 1, 1], fisik: [2, 1, 1], scrim: [1, 2, 1], scouting: [1, 1, 2] }[key ?? ""];
      if (lv) (["fisik", "scrim", "scouting"] as BudgetLine[]).forEach((k, n) => { d.budget[k] = lv[n] as BudgetLevel; });
      const c = budgetCost(t, d.budget);
      chargeBudget(g);
      return key === "tetap" ? "Anggaran tidak berubah." : c > 0 ? `Anggaran operasional naik ${money(c)} per bulan.` : c < 0 ? `Operasional dihemat ${money(-c)} per bulan.` : "Anggaran operasional normal.";
    }
    case "jeda":
    case "offseason": {
      const n = Number(x.d.data?.[key ?? ""] ?? 0);
      if (key === "camp") { const err = startCamp(g, "markas", "strategi", 7); return err ? `Bootcamp batal: ${err}` : "Bootcamp seminggu di markas dimulai hari ini."; }
      if (key === "map") { const m = String(x.d.data?.m); applyProgram(g, "taktik"); focusMap(g, m); return `Program Bangun strategi, fokus ${MAP_NAMES[m]}.`; }
      if (n > 0) {
        for (const p of squad(g)) { d.rest[p.id] = addDays(g.date, n - 1); p.morale = clamp(p.morale + Math.min(6, n * 0.5 + 1), 0, 100); }
        if (key === "libur") applyProgram(g, x.kind === "offseason" ? "dasar" : "seimbang");
        return `Tim libur ${n} hari. ${x.kind === "offseason" ? "Setelah itu lanjut program Bangun fondasi." : "Setelah itu latihan normal lagi."}`;
      }
      applyProgram(g, x.kind === "offseason" ? "dasar" : "scrim");
      for (const p of squad(g)) { p.morale = clamp(p.morale - (x.kind === "offseason" ? 5 : 2), 0, 100); p.stress = clamp((p.stress ?? 20) + (x.kind === "offseason" ? 8 : 4), 0, 100); }
      return "Tim langsung latihan. Ada yang menggerutu, tapi tidak ada waktu terbuang.";
    }
    case "situasi": return applyScene(g, rng, x.d.scene!, x.d.data ?? {}, i);
  }
}

/** The manager (or staff, when `auto`) settles an item. A refused scrim request leaves it open. */
export function answerItem(g: GameState, rng: Rng, id: string, choice: number, auto = false): string | null {
  const x = daily(g).items.find((y) => y.id === id);
  if (!x || x.chosen !== undefined || !x.options[choice]) return null;
  const text = apply(g, rng, x, choice);
  if (x.kind === "scrim" && x.d.keys?.[choice] !== "auto" && !booking(g).partner) {
    x.outcome = text;
    x.options.splice(choice, 1); x.d.keys!.splice(choice, 1);
    x.rec = x.options.length > 1 ? 0 : x.options.length - 1;
    return text;
  }
  x.chosen = choice; x.outcome = text; x.auto = auto || undefined; x.closed = g.date;
  if (x.kind !== "situasi") log(g, `${auto ? `${nm(g, x.by)}: ` : ""}${text}`);
  return text;
}

/** One item handed over right now: the staff member decides, as well as he can. */
export function staffAnswer(g: GameState, rng: Rng, id: string): string | null {
  const x = daily(g).items.find((y) => y.id === id);
  if (!x || x.chosen !== undefined) return null;
  const duty = KIND[x.kind].duty;
  if (x.kind === "scrim") return answerItem(g, rng, id, x.d.keys!.indexOf("auto"), true);
  return answerItem(g, rng, id, duty ? staffPick(x.by ? g.staff[x.by] ?? null : null, duty, rng, x.rec, x.options.length) : x.rec, true);
}

/** Pick a training programme from any screen; closes this week's meeting when it is still open. */
export function chooseProgram(g: GameState, rng: Rng, key: ProgramKey): string {
  const x = openItems(g).find((y) => y.kind === "rapat"), i = x?.d.keys?.indexOf(key) ?? -1;
  if (x && i >= 0) return answerItem(g, rng, x.id, i)!;
  applyProgram(g, key);
  return `Program latihan sekarang: ${programOf(key)!.label}.`;
}

/** Ask a club for scrims (or "auto" to let staff search) from any screen; closes the open booking item once agreed. */
export function chooseScrim(g: GameState, rng: Rng, key: string): string {
  const x = openItems(g).find((y) => y.kind === "scrim"), i = x?.d.keys?.indexOf(key) ?? -1;
  if (x && i >= 0) return answerItem(g, rng, x.id, i)!;
  let text: string;
  if (key === "auto") { const p = autoBook(g, rng); text = p ? `${p.name} setuju scrim minggu ini.` : "Tidak ada tim yang mau scrim minggu ini."; }
  else { const p = g.teams[key]; text = askPartner(g, rng, key, g.manager.name) ? `${p.name} setuju. Scrim minggu ini lawan mereka.` : `${p.name} menolak.`; }
  if (booking(g).partner) { log(g, text); if (x) { x.chosen = 0; x.outcome = text; x.closed = g.date; } }
  return text;
}

/** End of the day: staff settle what the manager left open. */
export function settleDue(g: GameState, rng: Rng) {
  for (const x of openItems(g)) if (x.due <= g.date) {
    const s = x.by ? g.staff[x.by] ?? null : null;
    const duty = KIND[x.kind].duty;
    if (x.kind === "scrim") { if (!booking(g).partner) autoBook(g, rng); x.chosen = Math.max(0, x.d.keys!.indexOf("auto")); x.auto = true; x.closed = g.date; const p = booking(g).partner; x.outcome = p ? `Staf mengatur scrim dengan ${g.teams[p].name}.` : "Tidak ada partner scrim minggu ini."; continue; }
    answerItem(g, rng, x.id, duty ? staffPick(s, duty, rng, x.rec, x.options.length) : x.rec, true);
  }
}

// ---------------------------------------------------------------- items

/** The programme staff would pick for the coming week, and why. */
export function recommendProgram(g: GameState): { key: ProgramKey; why: string } {
  const t = me(g), ph = phase(g);
  const st = t.starters.map((id) => g.players[id]).filter(Boolean);
  const fatg = st.reduce((s, p) => s + p.fatigue, 0) / Math.max(1, st.length);
  const stress = st.reduce((s, p) => s + (p.stress ?? 20), 0) / Math.max(1, st.length);
  const sn = snapshot(g);
  if (fatg > 58 || stress > 62) return { key: "pemulihan", why: `Rata-rata kelelahan starter ${Math.round(fatg)} dan beban mental ${Math.round(stress)}. Paksa latihan sekarang bisa berujung cedera.` };
  if (ph.key === "turnamen") return { key: "lawan", why: `Ada match ${ph.target ? fmtShort(ph.target.date) : "minggu ini"}. Pemain harus datang dalam kondisi segar.` };
  if (sn.chem < 48) return { key: "scrim", why: `Chemistry starter baru ${Math.round(sn.chem)}. Main bareng cara tercepat menaikkannya.` };
  if (sn.fam < 55) return { key: "taktik", why: `Familiaritas map andalan baru ${Math.round(sn.fam)}. Strategi belum hafal.` };
  if (ph.key === "offseason") return { key: "dasar", why: "Belum ada match dekat. Waktu terbaik buat perkembangan individu." };
  if (sn.mek < sn.tak - 0.6 && ph.key === "jeda") return { key: "mekanik", why: "Mekanik tim tertinggal dari taktiknya, dan masih ada waktu buat mengejar." };
  if (ph.key === "persiapan" && fatg < 40) return { key: "scrim", why: "Turnamen mulai dekat dan pemain masih segar. Perbanyak scrim." };
  return { key: "seimbang", why: "Tidak ada yang mendesak. Jaga semua sisi tetap jalan." };
}

const sign = (x: number, dp = 0) => `${x >= 0 ? "+" : ""}${x.toFixed(dp)}`;

function weeklyMeeting(g: GameState, rng: Rng) {
  const d = daily(g), t = me(g);
  d.prevSnap = d.snap; d.snap = snapshot(g);
  if (campNow(g)) return;                                    // the bootcamp sets the week
  const s = dutyStaff(g, "latihan"), rec = recommendProgram(g);
  if (delegated(g, "latihan")) {
    const order = PROGRAMS.map((p) => p.key), i = staffPick(s, "latihan", rng, order.indexOf(rec.key), order.length);
    applyProgram(g, order[i]);
    d.drill = suggestDrill(g);
    log(g, `${s!.name} memilih program ${programOf(order[i])!.label}.`);
    return;
  }
  const cur = matchProgram(t.tactics.training);
  const keys: string[] = PROGRAMS.map((p) => p.key).sort((a, b) => Number(b === rec.key) - Number(a === rec.key));
  const opts: WorkOption[] = keys.map((k) => { const p = programOf(k)!; return { label: p.label, help: p.help }; });
  // an edited week can be kept as it is
  if (!cur) { keys.push("tetap"); opts.push({ label: "Pakai jadwal sendiri", help: "Jadwal yang sudah kamu ubah di layar Latihan." }); }
  const a = d.prevSnap, b = d.snap, facts: NonNullable<WorkItem["facts"]> = [];
  if (a) {
    const tone = (x: number) => (x >= 0.5 ? "good" as const : x <= -0.5 ? "bad" as const : undefined);
    facts.push(["Mekanik", `${b.mek.toFixed(1)} (${sign(b.mek - a.mek, 2)})`, b.mek - a.mek > 0.005 ? "good" : undefined], ["Taktik", `${b.tak.toFixed(1)} (${sign(b.tak - a.tak, 2)})`, b.tak - a.tak > 0.005 ? "good" : undefined],
      ["Chemistry", `${Math.round(b.chem)} (${sign(b.chem - a.chem)})`, tone(b.chem - a.chem)], ["Familiaritas map", `${Math.round(b.fam)} (${sign(b.fam - a.fam)})`, tone(b.fam - a.fam)],
      ["Kelelahan starter", `${Math.round(b.fat)} (${sign(b.fat - a.fat)})`, b.fat > 55 ? "bad" : b.fat > 45 ? "warn" : undefined]);
  }
  const rated = Object.entries(d.lastRate).filter(([id]) => g.players[id]).sort((x, y) => y[1] - x[1]);
  if (rated.length > 1) facts.push(["Latihan terbaik", `${g.players[rated[0][0]].handle} ${rated[0][1].toFixed(1)}`, "good"], ["Latihan terburuk", `${g.players[rated[rated.length - 1][0]].handle} ${rated[rated.length - 1][1].toFixed(1)}`, rated[rated.length - 1][1] < 6 ? "bad" : undefined]);
  for (const k of d.drill ?? []) facts.push([`Kartu ${cardLabel(k)}`, `${Math.round(masteryOf(t, k))} terlatih`]);
  const ph = phase(g);
  push(g, { kind: "rapat", title: "Program latihan minggu ini", body: `${ph.label}${ph.target ? `, ${ph.days} hari menuju ${ph.target.name}` : ""}. ${ph.goal}`, facts, options: opts, rec: 0, why: rec.why, by: s?.id, d: { keys } });
}

function scrimBooking(g: GameState, rng: Rng) {
  if (campNow(g)) return;
  const n = scrimSessions(g, g.date);
  const s = dutyStaff(g, "scrim");
  if (delegated(g, "scrim")) {
    if (!n) return;
    const b = booking(g), t = me(g);
    const weak = [...t.tactics.mapPriority.slice(0, 5)].sort((x, y) => (t.tactics.familiarity[x] ?? 50) - (t.tactics.familiarity[y] ?? 50))[0];
    b.map = dutySkill(s!, "scrim") >= 11 ? weak : "auto";
    b.goal = phase(g).key === "turnamen" ? "strategi" : rng.chance(0.25) && t.playerIds.length > 6 ? "cadangan" : rng.chance(0.5) ? "serius" : "strategi";
    const p = autoBook(g, rng);
    log(g, p ? `${s!.name} mengatur scrim lawan ${p.name}.` : `${s!.name} tidak menemukan partner scrim minggu ini.`);
    return;
  }
  const list = partners(g);
  if (!list.length) return;
  const want = me(g).starters.some((id) => (g.players[id]?.morale ?? 60) < 45) ? "santai" : phase(g).key === "persiapan" || phase(g).key === "jeda" ? "kuat" : "setara";
  const rec = Math.max(0, list.findIndex((p) => p.kind === want && p.chance >= 0.45));
  push(g, { kind: "scrim", title: "Cari partner scrim", body: "Pilih tim, tujuan, dan map. Partner berlaku untuk semua sesi scrim minggu ini.",
    options: [...list.map((p) => ({ label: p.team.name, help: p.help })), { label: "Biar staf yang cari", help: "Staf menghubungi beberapa tim sampai ada yang mau." }],
    rec, why: want === "santai" ? "Morale beberapa starter rendah. Mereka butuh menang dulu." : want === "kuat" && list[rec].kind === "kuat" ? "Masih ada waktu buat kalah dan belajar dari tim yang lebih kuat." : "Lawan setara paling jarang menolak dan hasilnya paling jujur.", by: s?.id, d: { keys: [...list.map((p) => p.team.id), "auto"] } });
}

function scrimReview(g: GameState) {
  const d = daily(g);
  const wk = d.marks.scrimReview;
  if (!wk || wk === d.marks.scrimReviewed) return;
  d.marks.scrimReviewed = wk;
  const s = scrimLog(g).filter((l) => l.date >= wk && l.map !== "-");
  if (s.length < 2 || delegated(g, "scrim")) return;
  const won = s.filter((l) => l.score[0] > l.score[1]).length;
  const low = new Map<string, number>();
  for (const l of s) if (l.low) low.set(l.low, (low.get(l.low) ?? 0) + 1);
  const worst = [...low.entries()].sort((a, b) => b[1] - a[1])[0];
  const p = worst && g.players[worst[0]]?.teamId === g.userTeamId ? g.players[worst[0]] : undefined;
  const keys = ["vod", ...(p ? ["dampingi"] : []), "pulang"];
  const st = dutyStaff(g, "scrim");
  const rec = p && worst[1] >= Math.max(2, s.length / 2) ? 1 : 0;
  push(g, { kind: "hasilscrim", title: `Scrim minggu ini: ${won} menang, ${s.length - won} kalah`, body: `Lawan ${[...new Set(s.map((l) => g.teams[l.partner]?.short ?? "-"))].join(", ")}. Mau ditutup dengan apa?`,
    facts: s.slice(0, 5).map((l) => [MAP_NAMES[l.map] ?? l.map, `${l.score[0]}-${l.score[1]}. ${l.note}`, l.score[0] > l.score[1] ? "good" : "bad"]),
    options: [{ label: "Bedah rekaman bareng", help: "Familiaritas map yang dimainkan +2, kelelahan +2." }, ...(p ? [{ label: `Dampingi ${p.handle}`, help: `Paling sering kesulitan minggu ini. Morale +5, beban mental -5${!p.focus || p.focus === "umum" ? ", fokus latihan mekanik" : ""}.` }] : []), { label: "Pulang lebih awal", help: "Kelelahan semua pemain -3." }],
    rec, why: rec === 1 ? `${p!.handle} jadi yang terlemah di ${worst[1]} dari ${s.length} map.` : "Rekaman scrim sayang kalau tidak dibahas selagi masih ingat.", by: st?.id, d: { keys, data: p ? { p: p.id } : {} } });
}

function matchReview(g: GameState, rng: Rng) {
  const y = addDays(g.date, -1);
  const f = g.fixtures.find((x) => x.date === y && x.result && (x.home === g.userTeamId || x.away === g.userTeamId) && g.reports[x.id]?.maps.length);
  const d = daily(g);
  if (!f || d.marks.review === f.id) return;
  d.marks.review = f.id;
  const r = g.reports[f.id], opp = g.teams[f.home === g.userTeamId ? f.away : f.home];
  const won = f.result!.winner === g.userTeamId, us = f.home === g.userTeamId ? 0 : 1;
  const fs: Finding[] = findings(g, f, r).slice(0, 3), top = standout(g, f, r), s = dutyStaff(g, "evaluasi");
  const tired = me(g).starters.reduce((x, id) => x + (g.players[id]?.fatigue ?? 0), 0) / 5;
  const fixes = fs.map((x) => ({ attrs: x.attrs, map: x.map, player: x.player, label: x.fix }));
  const rec = !fs.length || tired > 62 ? fs.length : 0;
  const item = push(g, { kind: "evaluasi", title: `Evaluasi ${won ? "kemenangan" : "kekalahan"} lawan ${opp.short}`,
    body: `${f.result!.score[us]}-${f.result!.score[1 - us]}. ${top ? `${top.p.handle} paling menonjol dengan rating ${top.v.toFixed(2)}. ` : ""}${fs.length ? "Analis menemukan ini dari data round:" : "Tidak ada kelemahan yang menonjol."}`,
    facts: fs.map((x) => [x.title, x.fact, x.severity > 0.6 ? "bad" : "warn"]),
    options: [...fs.map((x) => ({ label: x.fix, help: x.help })), { label: "Libur sehari", help: "Tidak ada latihan hari ini. Beban mental -5, morale +2, kelelahan turun." }],
    rec, why: rec === 0 && fs.length ? `${fs[0].title} paling besar pengaruhnya di match itu.` : fs.length ? "Starter lebih butuh istirahat daripada evaluasi panjang." : "Mainnya sudah bagus. Tim pantas dapat napas.", by: s?.id, d: { fixture: f.id, fixes } });
  if (delegated(g, "evaluasi")) answerItem(g, rng, item.id, staffPick(s, "evaluasi", rng, rec, item.options.length), true);
}

function scoutReports(g: GameState, rng: Rng) {
  const d = daily(g);
  for (const m of d.missions.filter((x) => x.end <= g.date)) {
    d.missions = d.missions.filter((x) => x.id !== m.id);
    const s = g.staff[m.scout];
    if (!s || !me(g).staffIds.includes(m.scout)) continue;
    const leads = missionReport(g, rng, m);
    const item = push(g, { kind: "scout", due: 3, title: leads.length ? `${s.name} pulang dengan ${leads.length} nama` : `${s.name} pulang tanpa hasil`,
      body: leads.length ? `Misi: ${BRIEFS[m.brief].label}. Urutan menurut penilaiannya sendiri${(s.attrs.nilaiKemampuan ?? 8) < 9 ? ", yang belum terlalu tajam" : ""}.` : "Tidak ada pemain yang cocok dengan pesananmu di wilayah itu. Coba longgarkan kriterianya.",
      options: leads.length ? [{ label: "Simpan semua ke shortlist", help: "Scout terus memantau mereka tiap minggu." }, { label: "Simpan yang teratas saja", help: "Shortlist tetap pendek dan fokus." }, { label: "Lewati", help: "Belum ada yang menarik." }] : [{ label: "Oke", help: "Scout siap untuk misi berikutnya." }],
      rec: 0, why: leads.length ? "Memantau dulu tidak ada biayanya." : "Scout bisa langsung dikirim lagi.", by: s.id, d: { keys: leads.length ? ["semua", "teratas", "lewati"] : ["ok"], leads } });
    if (delegated(g, "scouting")) answerItem(g, rng, item.id, 0, true);
  }
}

/** Income and costs of a month from the ledger, biggest first. */
export function monthBook(g: GameState, ym: string) {
  const cat = new Map<string, number>();
  for (const l of g.ledger) if (l.date.startsWith(ym)) cat.set(l.cat, (cat.get(l.cat) ?? 0) + l.amount);
  const list = [...cat.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  return { list, net: list.reduce((s, [, v]) => s + v, 0) };
}

function financeMeeting(g: GameState, rng: Rng) {
  if (!g.date.endsWith("-01")) return;
  const t = me(g), d = daily(g), s = dutyStaff(g, "keuangan");
  const prev = addDays(g.date, -1).slice(0, 7), { list, net } = monthBook(g, prev);
  if (!list.length) return;
  const months = net < 0 ? t.balance / -net : Infinity;
  const k = opsBig(g);
  const keys = ["tetap", "normal", "hemat", "fisik", "scrim", "scouting"].filter((x) => x !== "normal" || Object.values(d.budget).some((v) => v !== 1));
  const opt: Record<string, WorkOption> = {
    tetap: { label: "Pertahankan", help: "Anggaran operasional sama seperti bulan lalu." },
    normal: { label: "Kembali normal", help: "Semua pos kembali ke level standar." },
    hemat: { label: "Hemat semua pos", help: `Hemat ${money(k * 12000)} per bulan. Pemulihan lebih lambat, scrim lebih sulit, scouting lebih lama.` },
    fisik: { label: "Investasi kebugaran", help: `${money(k * 8000)} per bulan. Pemulihan harian 25% lebih cepat.` },
    scrim: { label: "Investasi scrim & analisis", help: `${money(k * 8000)} per bulan. Hasil scrim 20% lebih besar dan partner lebih sering mau.` },
    scouting: { label: "Investasi scouting", help: `${money(k * 8000)} per bulan. Misi 30% lebih cepat dan dapat satu nama tambahan.` },
  };
  const tired = squad(g).reduce((x, p) => x + p.fatigue, 0) / Math.max(1, squad(g).length);
  const want = t.balance < 0 || months < 6 ? "hemat" : months > 24 && t.balance > k * 300000 ? (tired > 45 ? "fisik" : phase(g).key === "offseason" ? "scouting" : "scrim") : "tetap";
  const why = want === "hemat" ? (t.balance < 0 ? "Kas sudah minus." : `Dengan pengeluaran sekarang, kas habis dalam ${Math.max(1, Math.round(months))} bulan.`) : want === "tetap" ? "Arus kas masih terkendali." : "Kas aman, jadi uangnya lebih berguna di tim.";
  const facts: NonNullable<WorkItem["facts"]> = [["Saldo", money(t.balance), t.balance < 0 ? "bad" : undefined], [`Hasil ${monthName(Number(prev.slice(5)) - 1)}`, `${net > 0 ? "+" : ""}${money(net)}`, net < 0 ? "bad" : "good"],
    ...list.slice(0, 4).map(([c, v]) => [c, `${v > 0 ? "+" : ""}${money(v)}`] as [string, string])];
  const item = push(g, { kind: "keuangan", title: `Anggaran ${monthName(Number(g.date.slice(5, 7)) - 1)}`, body: "Tentukan berapa yang dipakai untuk menjalankan tim bulan ini.", facts, options: keys.map((x) => opt[x]), rec: Math.max(0, keys.indexOf(want)), why, by: s?.id, d: { keys } });
  if (delegated(g, "keuangan")) answerItem(g, rng, item.id, staffPick(s, "keuangan", rng, item.rec, keys.length), true);
}
const opsBig = (g: GameState) => (me(g).tier ? 0.3 : 1);

/** Knocked out or done with an event, with time before the next one: how to spend the break. */
function breakPlan(g: GameState) {
  const d = daily(g), t = me(g);
  const last = g.fixtures.filter((f) => f.result && (f.home === t.id || f.away === t.id)).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!last || d.marks.jeda === last.id || daysBetween(last.date, g.date) !== 2) return;
  const { fixture, slot } = nextUserEvent(g);
  const next = fixture?.date ?? slot?.date, ph = phase(g), days = next ? daysBetween(g.date, next) : ph.days ?? 60;
  if (days < 14 || campNow(g)) return;
  d.marks.jeda = last.id;
  const comp = g.comps.find((c) => c.id === last.compId), place = comp?.placings?.[t.id];
  const weak = [...t.tactics.mapPriority.slice(0, 5)].sort((a, b) => (t.tactics.familiarity[a] ?? 50) - (t.tactics.familiarity[b] ?? 50))[0];
  const camp = !campBlock(g, "markas", 7);
  const tired = t.starters.reduce((x, id) => x + (g.players[id]?.fatigue ?? 0) + (g.players[id]?.stress ?? 20), 0) / 10;
  const keys = ["libur", ...(camp ? ["camp"] : []), "map", "gas"];
  push(g, { kind: "jeda", title: `${days} hari sebelum ${ph.target?.name ?? "turnamen berikutnya"}`, body: `${comp ? `${comp.short} selesai buat kita${place ? ` di posisi ${place}` : ""}. ` : ""}Jeda ini mau dipakai untuk apa?`,
    options: [{ label: "Libur 4 hari", help: "Kelelahan dan beban mental turun banyak, morale naik. Setelah itu program seimbang." }, ...(camp ? [{ label: `Bootcamp di markas (${money(campCost(g, "markas", 7))})`, help: "Seminggu garap strategi. Untuk kota lain atau fokus lain, buka layar Latihan." }] : []),
      { label: `Garap ${MAP_NAMES[weak]}`, help: `Program Bangun strategi dengan fokus map terlemah (familiaritas ${Math.round(t.tactics.familiarity[weak] ?? 50)}).` }, { label: "Langsung padat scrim", help: "Pengalaman dan chemistry naik, tapi morale turun dan beban mental naik." }],
    rec: tired > 40 ? 0 : camp && t.balance > campCost(g, "markas", 7) * 10 ? 1 : camp ? 2 : 1, why: tired > 40 ? "Pemain baru saja melewati jadwal berat." : "Pemain masih segar, jadi waktu ini bisa dipakai berkembang.", d: { keys, data: { libur: 4, m: weak } } });
}

function seasonMeeting(g: GameState) {
  const d = daily(g);
  if (g.date.slice(5, 7) !== "11" || d.marks.offseason === String(g.season)) return;
  d.marks.offseason = String(g.season);
  const t = me(g);
  const arc = (g.archive ?? []).filter((a) => a.season === g.season - 1).map((a) => ({ a, p: a.top.find(([id]) => id === t.id)?.[1] })).filter((x) => x.p).slice(0, 5);
  const ps = squad(g), out = ps.filter((p) => p.contract && p.contract.end <= `${g.season - 1}-12-31`);
  const stress = ps.reduce((s, p) => s + (p.stress ?? 20), 0) / Math.max(1, ps.length);
  push(g, { kind: "offseason", title: `Musim ${g.season - 1} selesai`, body: `${out.length ? `Kontrak ${out.map((p) => p.handle).join(", ")} habis akhir bulan ini. ` : ""}Tentukan bagaimana tim menghabiskan awal offseason.`,
    facts: arc.map((x) => [x.a.short, x.p!, /Juara/.test(x.p!) ? "good" : undefined]),
    options: [{ label: "Libur dua minggu", help: "Pemain benar-benar pulih dan senang. Setelah itu program Bangun fondasi." }, { label: "Libur seminggu", help: "Pemulihan cukup, latihan mulai lebih cepat." }, { label: "Langsung latihan", help: "Dua minggu ekstra, tapi morale turun dan beban mental naik." }],
    rec: stress > 35 ? 0 : 1, why: stress > 35 ? "Beban mental tim masih tinggi setelah musim panjang." : "Pemain cukup segar, seminggu sudah pas.", d: { keys: ["panjang", "libur", "gas"], data: { panjang: 14, libur: 7 } } });
}

/** Performance staff watch the load: lighter weeks for tired players, time off before it goes wrong. */
function loadWatch(g: GameState) {
  if (!delegated(g, "beban")) return;
  const s = dutyStaff(g, "beban")!, cut = dutySkill(s, "beban") >= 12 ? 48 : 58;
  const eased: string[] = [], off: string[] = [];
  for (const p of squad(g)) {
    if (isOut(g, p)) continue;
    const was = p.load ?? "normal";
    p.load = p.fatigue > cut || (p.stress ?? 20) > 60 ? "ringan" : p.fatigue < 22 && computeCA(p) < p.pa - 8 && phase(g).key !== "turnamen" ? "berat" : "normal";
    if (p.load === "ringan" && was !== "ringan") eased.push(p.handle);
    if ((p.stress ?? 20) > 72 && canBreak(g, p) && !onLeave(g, p)) { giveBreak(g, p.id); off.push(p.handle); }
  }
  if (eased.length) log(g, `${s.name} menurunkan beban ${eased.join(", ")}.`);
  if (off.length) log(g, `${s.name} memberi libur ${off.join(", ")}.`, "warn");
}

/** New work for today. Returns true when something needs the manager. */
export function agendaDaily(g: GameState, rng: Rng): boolean {
  if (g.unemployed) return false;
  const d = daily(g), had = new Set(d.items.map((x) => x.id));
  const match = g.fixtures.some((f) => f.date === g.date && (f.home === g.userTeamId || f.away === g.userTeamId));
  seasonMeeting(g);
  matchReview(g, rng);
  scoutReports(g, rng);
  scrimReview(g);
  if (weekday(g.date) === 1) { loadWatch(g); weeklyMeeting(g, rng); scrimBooking(g, rng); autoScoutLog(g, rng); }
  financeMeeting(g, rng);
  breakPlan(g);
  const fresh = d.items.some((x) => !had.has(x.id) && x.chosen === undefined);
  const gap = d.lastEvent ? daysBetween(d.lastEvent, g.date) : 9;
  if (!fresh && !match && weekday(g.date) !== 0 && gap >= 4 && rng.chance(0.4)) {
    const s = nextScene(g, rng);
    if (s) push(g, { kind: "situasi", title: s.title, body: s.body, options: s.options, rec: s.rec, why: s.why, by: s.by, d: { scene: s.key, data: s.d } });
  }
  return d.items.some((x) => !had.has(x.id) && x.chosen === undefined);
}

function autoScoutLog(g: GameState, rng: Rng) {
  const r = autoScout(g, rng);
  if (r) log(g, `${r.by?.name ?? r.s.name} mengirim ${r.s.name}: ${BRIEFS[r.brief].label.toLowerCase()}.`);
}

/** First day at a club: hold the opening meetings at once so there is something to decide. */
export function openAgenda(g: GameState, rng: Rng) {
  daily(g);
  if (g.unemployed || !me(g)?.tactics || daily(g).items.length) return;
  weeklyMeeting(g, rng); scrimBooking(g, rng);
}

/** Next day on which the calendar brings something, for the Lanjut button. */
export function nextStop(g: GameState): { date: string; label: string } {
  const { fixture } = nextUserEvent(g);
  const mon = addDays(mondayOf(g.date), 7);
  const list: { date: string; label: string }[] = [];
  if (g.daily?.pace === "harian") list.push({ date: addDays(g.date, 1), label: "hari berikutnya" });
  if (fixture && fixture.date > g.date) { const h1 = addDays(fixture.date, -1); list.push(h1 > g.date ? { date: h1, label: "persiapan match" } : { date: fixture.date, label: "match" }); }
  if (g.daily?.pace !== "penting" && !(delegated(g, "latihan") && delegated(g, "scrim"))) list.push({ date: mon, label: "rapat mingguan" });
  if (g.daily?.pace !== "penting") for (const m of g.daily?.missions ?? []) list.push({ date: m.end, label: "laporan scout" });
  return list.filter((x) => x.date > g.date).sort((a, b) => a.date.localeCompare(b.date))[0] ?? { date: addDays(g.date, 1), label: "hari berikutnya" };
}

