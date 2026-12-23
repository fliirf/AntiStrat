// Club facilities, item by item. The user's club has a building (which sets how many rooms fit and how
// good they can be), four kinds of equipment that wear out, seven rooms, and an arena for the fans.
// The academy has five facilities of its own. Everything is built as a project that takes days and,
// once done, changes one specific thing: PCs train mechanics, chairs prevent RSI, internet keeps scrims
// from dropping, a VOD room speeds up the playbook, and so on (clubFx).
//
// AI clubs keep the single 1-5 rating (Team.facilities). The user's rating is worked out from the items
// (rating), and seedInfra turns a rating into items, so a club has about the same strength and running
// cost before and after the user takes over.
import { addDays, daysBetween } from "./dates";
import { addMsg, ledger } from "./inbox";
import { clamp, type Rng } from "./rng";
import type { GameState, Staff, StaffRole, Team } from "./types";

export type EquipKey = "pc" | "monitor" | "kursi" | "internet";
export type RoomKey = "kamar" | "dapur" | "vod" | "scrim" | "gym" | "santai" | "studio";
export type AcademyKey = "asrama" | "apc" | "kelas" | "pencarian" | "sekolah";
export type InfraKey = "gedung" | EquipKey | RoomKey | "arena" | AcademyKey;
export type ArenaProgram = "nobar" | "komunitas" | "meet";

export interface Project { key: InfraKey; to: number; start: string; end: string; cost: number }
export interface Issue { key: EquipKey; since: string; cost: number }
export interface Request { playerId: string; key: InfraKey; until: string }
export interface Infra {
  building: number;                       // 1-4
  equip: Record<EquipKey, number>;        // 1-5
  cond: Record<EquipKey, number>;         // 0-100, wears down every month
  rooms: Partial<Record<RoomKey, number>>;// 1-3, absent = not built
  arena: number;                          // 0-4
  program?: ArenaProgram;
  projects: Project[];
  issues: Issue[];
  request?: Request;
  grant?: { until: string; cap: number }; // the owner pays GRANT_SHARE of the next project
  auto?: boolean;                         // repairs and renewals handed to the GM
  lastArena?: number;                     // last month's arena result
}

export const EQUIP: EquipKey[] = ["pc", "monitor", "kursi", "internet"];
export const ROOMS: RoomKey[] = ["kamar", "dapur", "vod", "scrim", "gym", "santai", "studio"];
export const ACADEMY: AcademyKey[] = ["asrama", "apc", "kelas", "pencarian", "sekolah"];
export const isEquip = (k: InfraKey): k is EquipKey => (EQUIP as string[]).includes(k);
export const isRoom = (k: InfraKey): k is RoomKey => (ROOMS as string[]).includes(k);
export const isAcademyItem = (k: InfraKey): k is AcademyKey => (ACADEMY as string[]).includes(k);

interface Level { name: string; cost: number; days: number }
export interface ItemDef { name: string; what: string; levels: Level[]; upkeep: number; wear?: number; advisor: StaffRole }
const L = (name: string, cost: number, days: number): Level => ({ name, cost: cost * 1000, days });

/** Prices in USD for a VCT club; `upkeep` is per level per month. levels[0] is level 1. */
export const ITEMS: Record<InfraKey, ItemDef> = {
  gedung: { name: "Gedung", what: "Menentukan jumlah ruangan dan level tertinggi yang bisa dipasang.", advisor: "gm", upkeep: 0,
    levels: [L("Apartemen sewaan", 0, 0), L("Gaming house", 120, 45), L("Kantor latihan", 300, 75), L("Markas klub", 650, 120)] },
  pc: { name: "PC", what: "Latihan mekanik: aim, reaksi, movement.", advisor: "aimCoach", upkeep: 900, wear: 2.2,
    levels: [L("PC rakitan lama", 20, 5), L("PC gaming standar", 45, 7), L("PC setara turnamen", 80, 7), L("PC kelas atas", 130, 10), L("PC kelas atas + teknisi tetap", 190, 14)] },
  monitor: { name: "Monitor & periferal", what: "Latihan mekanik, bersama PC.", advisor: "aimCoach", upkeep: 500, wear: 1.8,
    levels: [L("144 Hz, periferal seadanya", 8, 3), L("240 Hz", 18, 3), L("240 Hz + periferal pilihan pemain", 32, 5), L("360 Hz", 50, 5), L("540 Hz, sama dengan panggung LAN", 75, 7)] },
  kursi: { name: "Kursi & meja", what: "Mencegah cedera pergelangan dan punggung.", advisor: "performanceCoach", upkeep: 200, wear: 1.5,
    levels: [L("Kursi kantor biasa", 4, 3), L("Kursi gaming", 10, 3), L("Kursi ergonomis", 18, 5), L("Kursi ergonomis + meja elektrik", 28, 7), L("Set ergonomis per pemain", 40, 10)] },
  internet: { name: "Internet", what: "Scrim tidak putus di tengah jalan.", advisor: "analyst", upkeep: 900, wear: 1,
    levels: [L("Internet rumahan", 5, 5), L("Fiber bisnis", 15, 7), L("Fiber khusus", 30, 10), L("Dua jalur fiber", 50, 14), L("Dua jalur + rute langsung ke server", 80, 21)] },
  kamar: { name: "Kamar tidur", what: "Pemain pulih lebih cepat tiap hari.", advisor: "performanceCoach", upkeep: 1800,
    levels: [L("Kamar berbagi", 40, 14), L("Kamar berdua", 70, 21), L("Kamar sendiri kedap suara", 120, 35)] },
  dapur: { name: "Dapur & gizi", what: "Pemulihan harian dan suasana tim.", advisor: "performanceCoach", upkeep: 1800,
    levels: [L("Dapur bersama", 35, 14), L("Juru masak harian", 60, 14), L("Chef + ahli gizi", 100, 21)] },
  vod: { name: "Ruang VOD", what: "Latihan taktik dan hafalan playbook.", advisor: "tacticalCoach", upkeep: 800,
    levels: [L("Layar dan papan tulis", 25, 10), L("Ruang analisis", 50, 14), L("Ruang analisis + software data", 90, 21)] },
  scrim: { name: "Ruang scrim", what: "Chemistry dan familiaritas map dari scrim.", advisor: "headCoach", upkeep: 900,
    levels: [L("Ruang tim tertutup", 40, 14), L("Ruang kedap suara", 75, 21), L("Replika panggung LAN", 130, 35)] },
  gym: { name: "Gym & fisio", what: "Cedera lebih jarang, badan lebih cepat pulih.", advisor: "performanceCoach", upkeep: 1300,
    levels: [L("Pojok peregangan", 45, 14), L("Gym kecil", 80, 21), L("Gym + ruang fisioterapi", 130, 35)] },
  santai: { name: "Ruang santai", what: "Menurunkan stres pemain.", advisor: "psychologist", upkeep: 800,
    levels: [L("Sofa dan konsol", 20, 7), L("Ruang santai", 40, 14), L("Ruang santai + ruang tenang", 75, 21)] },
  studio: { name: "Studio konten", what: "Pemasukan merch, streaming dan konten.", advisor: "gm", upkeep: 1500,
    levels: [L("Pojok streaming", 40, 14), L("Studio konten", 90, 21), L("Studio produksi", 170, 35)] },
  arena: { name: "Arena klub", what: "Tempat fans datang: tiket, toko, dan fans baru.", advisor: "gm", upkeep: 0,
    levels: [L("Ruang nobar", 40, 30), L("Fan hub & toko", 180, 60), L("Arena kecil", 600, 150), L("Arena klub", 1600, 270)] },
  asrama: { name: "Asrama", what: "Jumlah pemain yang bisa ditampung dan pemulihan mereka.", advisor: "gm", upkeep: 1600,
    levels: [L("Kamar kos", 0, 0), L("Asrama kecil", 45, 30), L("Asrama", 90, 45), L("Asrama lengkap", 180, 60)] },
  apc: { name: "Ruang PC akademi", what: "Latihan mekanik pemain akademi.", advisor: "aimCoach", upkeep: 1600,
    levels: [L("PC bekas tim utama", 0, 0), L("PC gaming standar", 35, 14), L("PC setara turnamen", 70, 21), L("Sama dengan tim utama", 140, 30)] },
  kelas: { name: "Kelas taktik", what: "Latihan taktik dan komunikasi pemain akademi.", advisor: "tacticalCoach", upkeep: 1600,
    levels: [L("Sesi VOD mingguan", 0, 0), L("Kelas taktik rutin", 25, 14), L("Kelas + tutor posisi", 50, 21), L("Kurikulum penuh", 100, 30)] },
  pencarian: { name: "Jaringan pencari bakat", what: "Jumlah dan kemampuan pemain baru tiap musim.", advisor: "scout", upkeep: 1600,
    levels: [L("Info dari kenalan", 0, 0), L("Pemantau di kota sendiri", 30, 14), L("Pemantau di seluruh region", 60, 30), L("Kemitraan sekolah dan komunitas", 120, 45)] },
  sekolah: { name: "Program sekolah", what: "Potensi pemain baru dan sikap profesional.", advisor: "psychologist", upkeep: 1600,
    levels: [L("Izin orang tua saja", 0, 0), L("Jadwal ikut jam sekolah", 15, 14), L("Tutor belajar", 30, 21), L("Kerja sama sekolah", 60, 30)] },
};

const RENT = [0, 7700, 17000, 26000, 30000];          // building, per month
const SLOTS = [0, 2, 4, 6, 7];
const EQUIP_CAP = [0, 3, 4, 5, 5];
const ROOM_CAP = [0, 1, 2, 3, 3];
export const MAX_PROJECTS = 2;
export const GRANT_SHARE = 0.7;
const SELL_SHARE = 0.2, RENEW_SHARE = 0.3;
// a tier-2 club fits out one team room; a VCT club also its reserves, staff and media obligations
const TIER2_COST = 0.25, TIER2_UPKEEP = 0.125;
const ARENA = [null, { cap: 120, events: 4, net: 6, upkeep: 1200, draw: 1 }, { cap: 400, events: 4, net: 8, upkeep: 4500, draw: 1 },
  { cap: 1200, events: 5, net: 9, upkeep: 14000, draw: 1.3 }, { cap: 3000, events: 6, net: 11, upkeep: 40000, draw: 1.8 }] as const;
const ARENA_FANS = [0, 0, 20000, 150000, 350000];     // fans needed before the owner allows it
export const PROGRAMS: Record<ArenaProgram, { label: string; help: string; money: number; fans: number; fatigue: number }> = {
  nobar: { label: "Nonton bareng", help: "Pemasukan standar.", money: 1, fans: 0.001, fatigue: 0 },
  komunitas: { label: "Turnamen komunitas", help: "Pemasukan turun 20%, fans tumbuh tiga kali lebih cepat.", money: 0.8, fans: 0.003, fatigue: 0 },
  meet: { label: "Meet & greet pemain", help: "Pemasukan naik 35%, tapi starter lebih lelah (+5 per bulan).", money: 1.35, fans: 0.0015, fatigue: 5 },
};

// ---------------------------------------------------------------- reading

export function rating(x: Infra): number {
  const eq = EQUIP.reduce((s, k) => s + x.equip[k], 0) / 4;
  const rooms = ROOMS.reduce((s, k) => s + (x.rooms[k] ?? 0), 0);
  return clamp(Math.round(0.5 * eq + 0.5 * (1 + (4 * Math.min(rooms, 15)) / 15)), 1, 5);
}

const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** Items for a club with a 1-5 rating: the same for a club every time, with one strong and one weak spot. */
export function seedInfra(id: string, f: number): Infra {
  const rooms: Infra["rooms"][] = [{}, { kamar: 1 }, { kamar: 1, vod: 1, dapur: 1 }, { kamar: 2, vod: 2, dapur: 1, scrim: 1 },
    { kamar: 2, vod: 2, dapur: 2, scrim: 2, gym: 1 }, { kamar: 3, vod: 3, dapur: 2, scrim: 3, gym: 2, santai: 2, studio: 1 }];
  const h = hash(id), lv = clamp(Math.round(f), 1, 5);
  const equip = { pc: lv, monitor: lv, kursi: lv, internet: lv };
  if (lv > 1 && lv < 5) { equip[EQUIP[h % 4]]++; equip[EQUIP[(h + 1 + ((h >>> 4) % 3)) % 4]]--; }
  const cond = Object.fromEntries(EQUIP.map((k, i) => [k, 58 + ((h >>> (i * 5)) % 38)])) as Record<EquipKey, number>;
  return { building: [0, 1, 2, 2, 3, 4][lv], equip, cond, rooms: { ...rooms[lv] }, arena: 0, projects: [], issues: [] };
}

/** The club's facilities (read only: a club the user has not touched yet is worked out from its rating). */
export function infraOf(t: Team): Infra {
  if (t.infra && rating(t.infra) === t.facilities) return t.infra;
  // never run by the user, or run by the AI since: its rating is the truth, the arena still stands
  return { ...seedInfra(t.id, t.facilities), arena: t.infra?.arena ?? 0 };
}
const own = (g: GameState) => { const t = g.teams[g.userTeamId]; return (t.infra = infraOf(t)); };
const sync = (g: GameState) => { const t = g.teams[g.userTeamId]; t.facilities = rating(t.infra!); };

export function levelOf(g: GameState, k: InfraKey): number {
  if (isAcademyItem(k)) return academyLevel(g, k);
  const x = infraOf(g.teams[g.userTeamId]);
  return k === "gedung" ? x.building : k === "arena" ? x.arena : isEquip(k) ? x.equip[k] : x.rooms[k as RoomKey] ?? 0;
}
export const academyLevel = (g: GameState, k: AcademyKey) => g.academy?.fac?.[k] ?? clamp(g.academy?.level ?? 1, 1, 4);

/** Equipment level in practice: worn or broken gear counts for less. */
export const effective = (x: Infra, k: EquipKey) =>
  Math.max(0.5, x.equip[k] - Math.max(0, 50 - x.cond[k]) / 25 - (x.issues.some((i) => i.key === k) ? 1 : 0));

const scale = (t: Team) => (t.tier ? TIER2_COST : 1);
const round = (n: number) => Math.round(n / 100) * 100;
export const itemCost = (g: GameState, k: InfraKey, level: number) =>
  round(ITEMS[k].levels[level - 1].cost * (isAcademyItem(k) ? 1 : scale(g.teams[g.userTeamId])));
export const itemUpkeep = (g: GameState, k: InfraKey, level: number) => {
  if (isAcademyItem(k)) return ITEMS[k].upkeep * level;
  const base = k === "gedung" ? RENT[level] : k === "arena" ? ARENA[level]?.upkeep ?? 0 : ITEMS[k].upkeep * level;
  return Math.round(base * (g.teams[g.userTeamId].tier ? TIER2_UPKEEP : 1));
};
/** Rent, staff and maintenance per month (the arena has its own line). */
export function infraUpkeep(t: Team): number {
  const x = infraOf(t);
  const full = RENT[x.building] + EQUIP.reduce((s, k) => s + x.equip[k] * ITEMS[k].upkeep, 0) + ROOMS.reduce((s, k) => s + (x.rooms[k] ?? 0) * ITEMS[k].upkeep, 0);
  return Math.round(full * (t.tier ? TIER2_UPKEEP : 1));
}

export const roomSlots = (x: Infra) => SLOTS[x.building];
/** Rooms standing or being built for the first time. */
export const roomsUsed = (x: Infra) => ROOMS.filter((k) => x.rooms[k] || x.projects.some((p) => p.key === k)).length;
export const maxLevel = (x: Infra, k: InfraKey) => (isEquip(k) ? EQUIP_CAP[x.building] : isRoom(k) ? ROOM_CAP[x.building] : ITEMS[k].levels.length);
export const grantOf = (g: GameState) => { const n = infraOf(g.teams[g.userTeamId]).grant; return n && n.until >= g.date ? n : null; };
/** What the club itself pays: the owner's promise covers most of the next project. */
export function clubPays(g: GameState, k: InfraKey, level: number): number {
  const cost = itemCost(g, k, level), gr = grantOf(g);
  return gr ? cost - Math.min(gr.cap, Math.round(cost * GRANT_SHARE)) : cost;
}

/** Why the next level can't be started now, or null. `structural` blocks need another building first. */
export function buildBlock(g: GameState, k: InfraKey): { why: string; structural?: boolean } | null {
  const t = g.teams[g.userTeamId], x = infraOf(t), next = levelOf(g, k) + 1;
  if (g.unemployed) return { why: "Kamu sedang tidak memegang klub." };
  if (isAcademyItem(k) && !g.academy?.open) return { why: "Buka akademi dulu." };
  if (next > ITEMS[k].levels.length) return { why: "Sudah level tertinggi." };
  const run = x.projects.find((p) => p.key === k);
  if (run) return { why: "Sedang dikerjakan." };
  if (isRoom(k) && !x.rooms[k] && roomsUsed(x) >= roomSlots(x)) return { why: `Semua ${roomSlots(x)} ruangan sudah terpakai. Pindah ke gedung lebih besar atau bongkar satu ruangan.`, structural: true };
  if ((isEquip(k) || isRoom(k)) && next > maxLevel(x, k)) return { why: `${ITEMS.gedung.levels[x.building - 1].name} hanya cukup sampai level ${maxLevel(x, k)}. Pindah gedung dulu.`, structural: true };
  if (k === "arena" && t.fans < ARENA_FANS[next] * (t.tier ? 0.25 : 1)) return { why: `Butuh ${(ARENA_FANS[next] * (t.tier ? 0.25 : 1)).toLocaleString("id-ID")} fans (sekarang ${t.fans.toLocaleString("id-ID")}).` };
  if (x.projects.length >= MAX_PROJECTS) return { why: `Maksimal ${MAX_PROJECTS} proyek sekaligus. Tunggu salah satu selesai.` };
  if (t.balance < clubPays(g, k, next)) return { why: "Saldo tidak cukup." };
  return null;
}

// ---------------------------------------------------------------- effects

export interface ClubFx {
  mech: number; tact: number;   // weekly training factor for mechanics and tactics
  tilt: number;                 // pull of the week's growth towards mechanics (1 = neutral)
  daily: number;                // fatigue recovered per day
  weekly: number;               // extra fatigue recovered per week
  injury: number;               // injury risk multiplier
  drop: number;                 // chance that a scrim is lost to the connection
  scrim: number; playbook: number; // chemistry and familiarity from scrims, familiarity from playbook sessions
  calm: number;                 // stress relief per week
  morale: number;               // morale per week
  content: number;              // merch, streaming and content income
}

export function fxOf(x: Infra): ClubFx {
  const r = (k: RoomKey) => x.rooms[k] ?? 0;
  const mechLv = 0.55 * effective(x, "pc") + 0.45 * effective(x, "monitor"), tactLv = 1 + (4 * r("vod")) / 3;
  const net = effective(x, "internet");
  return {
    mech: 0.94 + 0.03 * mechLv, tact: 0.94 + 0.03 * tactLv, tilt: clamp(1 + 0.05 * (mechLv - tactLv), 0.85, 1.15),
    daily: 1 + 0.08 * (1 + 4 * (0.6 * r("kamar") + 0.4 * r("dapur")) / 3),
    weekly: r("gym") * 0.5, injury: 1.15 - 0.05 * effective(x, "kursi") - 0.08 * r("gym"),
    drop: net >= 5 ? 0 : clamp(0.16 - 0.04 * net, 0.01, 0.16),
    scrim: 0.95 + 0.07 * r("scrim"), playbook: 0.96 + 0.05 * r("vod"),
    calm: r("santai") * 0.6, morale: r("dapur") * 0.15, content: 1 + 0.04 * r("studio"),
  };
}

/** Effects for any club. AI clubs get the plain rating. */
export function clubFx(g: GameState, t: Team): ClubFx {
  if (t.id === g.userTeamId && !g.unemployed) return fxOf(infraOf(t));
  const f = 0.94 + 0.03 * t.facilities;
  return { mech: f, tact: f, tilt: 1, daily: 1 + 0.08 * t.facilities, weekly: 0, injury: 1, drop: 0, scrim: 1, playbook: 1, calm: 0, morale: 0, content: 1 };
}

const p100 = (x: number) => `${x >= 1 ? "+" : "−"}${Math.abs(Math.round((x - 1) * 100))}%`;
const dec = (x: number) => x.toFixed(1).replace(".", ",");

/** What an item does at a level, in plain words. */
export function effectText(g: GameState, k: InfraKey, level: number): string {
  if (level < 1) return k === "arena" ? "Belum ada pemasukan dari fans yang datang" : "Belum ada efek";
  if (isAcademyItem(k)) return {
    asrama: `Tampung ${academyCapacity(level)} pemain`, apc: `Perhatian latihan mekanik ${45 + level * 10}%`, kelas: `Perhatian latihan taktik ${45 + level * 10}%`,
    pencarian: `${1 + level} pemain baru tiap musim, kemampuan awal +${(level - 1) * 4} CA`, sekolah: `Potensi pemain baru +${(level - 1) * 3} PA, profesionalisme naik ${dec(level * 0.4)} per tahun`,
  }[k];
  if (k === "gedung") return `${SLOTS[level]} ruangan · peralatan sampai level ${EQUIP_CAP[level]}, ruangan sampai level ${ROOM_CAP[level]}`;
  if (k === "arena") { const t = g.teams[g.userTeamId], n = arenaNet(g, t, level); return `Kapasitas ${ARENA[level]!.cap.toLocaleString("id-ID")} · perkiraan ${n >= 0 ? "untung" : "rugi"} $${Math.abs(n).toLocaleString("id-ID")}/bulan dengan fans sekarang`; }
  const x: Infra = { ...infraOf(g.teams[g.userTeamId]), issues: [], cond: { pc: 100, monitor: 100, kursi: 100, internet: 100 } };
  const y: Infra = isEquip(k) ? { ...x, equip: { ...x.equip, [k]: level } } : { ...x, rooms: { ...x.rooms, [k]: level } };
  const none: Infra = isEquip(k) ? { ...x, equip: { ...x.equip, [k]: 0.5 } } : { ...x, rooms: { ...x.rooms, [k]: 0 } };
  const f = fxOf(y), b = fxOf(none);
  switch (k as EquipKey | RoomKey) {
    case "pc": case "monitor": return `Latihan mekanik ${p100(f.mech)}`;
    case "kursi": return `Risiko cedera ${p100(1.15 - 0.05 * level)}`;
    case "internet": return f.drop ? `${Math.round(f.drop * 100)}% scrim putus di tengah jalan` : "Scrim tidak pernah putus";
    case "kamar": return `Pulih +${dec((f.daily - b.daily) * 7)} fatigue per minggu`;
    case "dapur": return `Pulih +${dec((f.daily - b.daily) * 7)} fatigue per minggu, morale +${dec(f.morale)} per minggu`;
    case "vod": return `Latihan taktik ${p100(f.tact)}, hafalan playbook ${p100(f.playbook)}`;
    case "scrim": return `Chemistry dan familiaritas dari scrim ${p100(f.scrim)}`;
    case "gym": return `Risiko cedera −${level * 8}%, pulih +${dec(f.weekly)} fatigue per minggu`;
    case "santai": return `Stres −${dec(f.calm)} per minggu`;
    case "studio": return `Merch, streaming dan konten ${p100(f.content)}`;
  }
}

export const academyCapacity = (asrama: number) => 4 + asrama * 2;

/** The arena's monthly result: a share of the fans comes to each event, up to the capacity. */
export function arenaNet(g: GameState, t: Team, level = infraOf(t).arena, program: ArenaProgram = infraOf(t).program ?? "nobar"): number {
  const a = ARENA[level];
  if (!a) return 0;
  const mood = 0.75 + (g.board?.fanMood ?? 60) / 200;
  const crowd = Math.min(a.cap, t.fans * 0.0012 * a.draw * mood);
  return round(crowd * a.events * a.net * PROGRAMS[program].money - a.upkeep * (t.tier ? TIER2_UPKEEP : 1));
}

// ---------------------------------------------------------------- actions

const pay = (g: GameState, amount: number, note: string, cat = "Fasilitas") => { g.teams[g.userTeamId].balance -= amount; ledger(g, cat, -amount, note); };

export function startProject(g: GameState, k: InfraKey): string {
  const bad = buildBlock(g, k);
  if (bad) return bad.why;
  const x = own(g), to = levelOf(g, k) + 1, lv = ITEMS[k].levels[to - 1], cost = clubPays(g, k, to);
  pay(g, cost, `${ITEMS[k].name}: ${lv.name}${grantOf(g) ? " (dibantu owner)" : ""}`, isAcademyItem(k) ? "Akademi" : "Fasilitas");
  x.grant = undefined;
  x.projects.push({ key: k, to, start: g.date, end: addDays(g.date, lv.days), cost });
  return `${lv.name} mulai dikerjakan, selesai dalam ${lv.days} hari.`;
}

/** Call a project off: half the money comes back. */
export function cancelProject(g: GameState, k: InfraKey): string {
  const x = own(g), p = x.projects.find((q) => q.key === k);
  if (!p) return "Tidak ada proyek itu.";
  x.projects = x.projects.filter((q) => q !== p);
  pay(g, -Math.round(p.cost / 2), `Proyek ${ITEMS[k].name} dibatalkan`, isAcademyItem(k) ? "Akademi" : "Fasilitas");
  return "Proyek dibatalkan, setengah biaya kembali.";
}

export const renewCost = (g: GameState, k: EquipKey) => round(itemCost(g, k, levelOf(g, k)) * RENEW_SHARE);
/** Replace worn units: condition back to 100 and any fault gone. */
export function renew(g: GameState, k: EquipKey): string {
  const x = own(g), cost = renewCost(g, k);
  if (g.teams[g.userTeamId].balance < cost) return "Saldo tidak cukup.";
  pay(g, cost, `Peremajaan ${ITEMS[k].name}`);
  x.cond[k] = 100;
  x.issues = x.issues.filter((i) => i.key !== k);
  return `${ITEMS[k].name} kembali seperti baru.`;
}
export function repair(g: GameState, k: EquipKey): string {
  const x = own(g), i = x.issues.find((q) => q.key === k);
  if (!i) return "Tidak ada yang rusak.";
  if (g.teams[g.userTeamId].balance < i.cost) return "Saldo tidak cukup.";
  pay(g, i.cost, `Perbaikan ${ITEMS[k].name}`);
  x.issues = x.issues.filter((q) => q !== i);
  x.cond[k] = clamp(x.cond[k] + 10, 0, 100);
  return `${ITEMS[k].name} sudah diperbaiki.`;
}

export const sellValue = (g: GameState, k: InfraKey) => round(itemCost(g, k, levelOf(g, k)) * SELL_SHARE);
/** Rooms can go to nothing and the arena can close; equipment stays at level 1 or higher. */
export const canSell = (g: GameState, k: InfraKey) => {
  const lv = levelOf(g, k);
  return (isRoom(k) || k === "arena" ? lv > 0 : isEquip(k) && lv > 1) && !infraOf(g.teams[g.userTeamId]).projects.some((p) => p.key === k);
};
export function sell(g: GameState, k: InfraKey): string {
  if (!canSell(g, k)) return "Ini tidak bisa diturunkan.";
  const back = sellValue(g, k), x = own(g), lv = levelOf(g, k) - 1;
  setLevel(g, x, k, lv);
  pay(g, -back, `${ITEMS[k].name} diturunkan`);
  sync(g);
  return lv ? `${ITEMS[k].name} turun ke level ${lv}.` : `${ITEMS[k].name} dibongkar.`;
}

function setLevel(g: GameState, x: Infra, k: InfraKey, lv: number) {
  if (k === "gedung") x.building = lv;
  else if (k === "arena") x.arena = lv;
  else if (isEquip(k)) { x.equip[k] = lv; }
  else if (isRoom(k)) { if (lv) x.rooms[k] = lv; else delete x.rooms[k]; }
  else if (g.academy) {
    g.academy.fac = { ...(Object.fromEntries(ACADEMY.map((a) => [a, academyLevel(g, a)])) as Record<AcademyKey, number>), [k]: lv };
    g.academy.level = Math.round(ACADEMY.reduce((s, a) => s + g.academy!.fac![a], 0) / ACADEMY.length);
  }
}

/** Crisis: move to the package of the rating below, keeping nothing better than it (board.ts). */
export function downsizeAll(g: GameState) {
  const x = own(g), t = g.teams[g.userTeamId], low = seedInfra("", Math.max(1, t.facilities - 1));
  x.building = Math.min(x.building, low.building);
  for (const k of EQUIP) x.equip[k] = Math.min(x.equip[k], Math.max(1, t.facilities - 1));
  for (const k of ROOMS) { const lv = Math.min(x.rooms[k] ?? 0, low.rooms[k] ?? 0); if (lv) x.rooms[k] = lv; else delete x.rooms[k]; }
  x.projects = x.projects.filter((p) => !isRoom(p.key) && !isEquip(p.key) && p.key !== "gedung");
  sync(g);
}

export const setAuto = (g: GameState, on: boolean) => { own(g).auto = on; };
export const setProgram = (g: GameState, p: ArenaProgram) => { own(g).program = p; };
export const grantCap = (t: Team) => (t.tier ? 50000 : 350000);
export function giveGrant(g: GameState) { own(g).grant = { until: addDays(g.date, 60), cap: grantCap(g.teams[g.userTeamId]) }; }

// ---------------------------------------------------------------- advice

/** Months of wages the club could still pay after spending `cost`. */
export function wageMonthsAfter(g: GameState, cost: number): number {
  const t = g.teams[g.userTeamId];
  const year = t.playerIds.reduce((s, id) => s + (g.players[id]?.contract?.wage ?? 0), 0) + t.staffIds.reduce((s, id) => s + (g.staff[id]?.wage ?? 0), 0);
  return year ? Math.max(0, ((t.balance - cost) * 12) / year) : 99;
}
export const SAFE_MONTHS = 4;

const staffWith = (g: GameState, role: StaffRole): Staff | undefined => g.teams[g.userTeamId].staffIds.map((id) => g.staff[id]).find((s) => s?.role === role);
export const hasGm = (g: GameState) => !!staffWith(g, "gm");
export interface Advice { key: InfraKey; why: string; by: string }

/** What the staff would build next, from how the team is doing. Most pressing first. */
export function advice(g: GameState): Advice[] {
  const t = g.teams[g.userTeamId], x = infraOf(t);
  const ps = t.playerIds.map((id) => g.players[id]).filter(Boolean);
  const mean = (f: (p: (typeof ps)[number]) => number) => (ps.length ? ps.reduce((s, p) => s + f(p), 0) / ps.length : 0);
  const fatigue = mean((p) => p.fatigue), stress = mean((p) => p.stress ?? 20), hurt = ps.filter((p) => p.injuryUntil && p.injuryUntil > g.date);
  const scrims = t.tactics.training.week.flat().filter((s) => s === "scrim").length;
  const c: [number, InfraKey, string][] = [];
  if (hurt.length) { c.push([90, "kursi", `${hurt.map((p) => p.handle).join(", ")} sedang cedera. Kursi dan meja yang baik menurunkan risikonya.`], [70, "gym", "Tim perlu tempat peregangan dan fisio supaya cedera tidak berulang."]); }
  if (fatigue > 45) c.push([60 + fatigue / 3, "kamar", `Rata-rata fatigue ${Math.round(fatigue)}. Tidur yang benar mempercepat pemulihan.`], [55 + fatigue / 4, "dapur", "Pemain lelah dan makannya belum teratur."]);
  if (stress > 40) c.push([50 + stress / 2, "santai", `Rata-rata stres ${Math.round(stress)}. Pemain butuh tempat lepas dari layar.`]);
  if (scrims) { c.push([58 - 9 * effective(x, "internet"), "internet", `Ada ${scrims} sesi scrim seminggu, sayang kalau putus karena koneksi.`], [40 - 10 * (x.rooms.scrim ?? 0), "scrim", "Komunikasi tim lebih jelas kalau scrim di ruangan sendiri."]); }
  c.push([56 - 9 * x.equip.pc, "pc", "PC yang lebih kencang membuat latihan aim lebih berguna."], [52 - 9 * x.equip.monitor, "monitor", "Latihan di layar yang sama cepatnya dengan panggung turnamen."],
    [50 - 9 * x.equip.kursi, "kursi", "Investasi murah untuk mencegah cedera pergelangan."], [48 - 12 * (x.rooms.vod ?? 0), "vod", "Playbook lebih cepat hafal kalau ada ruang bedah VOD."],
    [30 - 10 * (x.rooms.studio ?? 0) + (t.fans > 250000 ? 8 : 0), "studio", "Fanbase kita cukup besar untuk menghasilkan uang dari konten."]);
  if (arenaNet(g, t, Math.min(4, x.arena + 1)) - arenaNet(g, t) > 0) c.push([28, "arena", "Fans kita cukup banyak, tempat berkumpul akan menghasilkan uang."]);
  const seen = new Set<InfraKey>(), out: Advice[] = [];
  let moved = false;
  for (const [, key, why] of c.sort((a, b) => b[0] - a[0])) {
    if (seen.has(key) || out.length >= 3) continue;
    seen.add(key);
    const by = (k: InfraKey) => { const s = staffWith(g, ITEMS[k].advisor); return s ? s.name : "Asisten manajer"; };
    const b = buildBlock(g, key);
    const safe = (k: InfraKey) => wageMonthsAfter(g, clubPays(g, k, levelOf(g, k) + 1)) >= SAFE_MONTHS;
    if (b?.structural) { if (!moved && !buildBlock(g, "gedung") && safe("gedung")) { moved = true; out.push({ key: "gedung", why: `Gedung sekarang sudah mentok. ${why}`, by: by("gedung") }); } continue; }
    if (b || !safe(key)) continue;
    out.push({ key, why, by: by(key) });
  }
  return out;
}

const REQUEST_LINE: Partial<Record<InfraKey, string>> = {
  pc: "PC di sini suka drop frame waktu utility penuh. Susah latihan serius.", monitor: "Monitor di panggung LAN jauh lebih cepat dari yang di sini. Tiap turnamen harus adaptasi lagi.",
  kursi: "Punggung mulai pegal tiap habis scrim. Kursinya bisa diganti?", internet: "Scrim kemarin putus lagi. Lawan sampai malas main sama kita.",
  kamar: "Susah tidur nyenyak dengan kondisi kamar sekarang.", dapur: "Kami makan pesan antar terus. Badan rasanya berat.",
  santai: "Butuh tempat yang bukan depan PC buat lepas penat.", gym: "Boleh ada tempat olahraga? Pergelangan butuh dijaga.",
};

const FAULT: Record<EquipKey, string> = {
  pc: "Beberapa PC mati di tengah latihan.", monitor: "Dua monitor berkedip dan mouse mulai double click.",
  kursi: "Sandaran kursi patah, pemain duduk seadanya.", internet: "Koneksi putus-putus, lawan scrim protes.",
};

// ---------------------------------------------------------------- time

/** Daily: finished projects, and requests that ran out. */
export function infraDaily(g: GameState) {
  if (g.unemployed) return;
  const x = own(g), t = g.teams[g.userTeamId];
  for (const p of x.projects.filter((q) => q.end <= g.date)) {
    x.projects = x.projects.filter((q) => q !== p);
    setLevel(g, x, p.key, p.to);
    if (isEquip(p.key)) { x.cond[p.key] = 100; x.issues = x.issues.filter((i) => i.key !== p.key); }
    sync(g);
    if (isAcademyItem(p.key)) { const side = g.teams[`${t.id}__academy`]; if (side) side.facilities = Math.min(5, academyLevel(g, "asrama") + 1); }
    if (p.key === "arena" && g.board) g.board.fanMood = clamp(g.board.fanMood + 6, 0, 100);
    let extra = "";
    if (x.request?.key === p.key) {
      const who = g.players[x.request.playerId];
      if (who?.teamId === t.id) { who.morale = clamp(who.morale + 10, 0, 100); extra = ` ${who.handle} senang permintaannya didengar (morale +10).`; }
      x.request = undefined;
    }
    addMsg(g, { from: "Manajemen", kind: "board", important: true, subject: `${ITEMS[p.key].levels[p.to - 1].name} selesai`,
      body: `${ITEMS[p.key].name} sekarang level ${p.to}. ${effectText(g, p.key, p.to)}.${extra}${p.key === "gedung" ? " Ada ruang kosong yang bisa kamu isi." : ""}`, link: isAcademyItem(p.key) ? "/academy" : "/facilities" });
  }
  const r = x.request, who = r && g.players[r.playerId];
  if (r && (!who || who.teamId !== t.id)) x.request = undefined;
  else if (r && who && g.date > r.until && !x.projects.some((p) => p.key === r.key)) {
    x.request = undefined;
    who.morale = clamp(who.morale - 6, 0, 100);
    addMsg(g, { from: who.handle, kind: "player", subject: `${who.handle} kecewa soal fasilitas`, body: `Permintaan ${ITEMS[r.key].name} tidak ditindaklanjuti. Morale ${who.handle} turun.`, link: "/facilities" });
  }
}

/** Weekly: faults in worn equipment, mood and stress at home. */
export function infraWeekly(g: GameState, rng: Rng) {
  if (g.unemployed) return;
  const x = own(g), t = g.teams[g.userTeamId], fx = fxOf(x), byGm = !!x.auto && hasGm(g);
  for (const id of t.playerIds) {
    const p = g.players[id];
    if (!p) continue;
    if (p.morale < 80) p.morale = clamp(p.morale + fx.morale, 0, 100);
    if (fx.calm) p.stress = clamp((p.stress ?? 20) - fx.calm, 0, 100);
  }
  for (const k of EQUIP) {
    if (x.issues.some((i) => i.key === k) || x.projects.some((p) => p.key === k)) continue;
    if (byGm && x.cond[k] < 50 && t.balance > renewCost(g, k) * 4) { renew(g, k); continue; }
    if (x.cond[k] >= 55 || !rng.chance((55 - x.cond[k]) / 55 * 0.35)) continue;
    const cost = Math.max(100, round(itemCost(g, k, x.equip[k]) * 0.08));
    x.issues.push({ key: k, since: g.date, cost });
    if (byGm && t.balance > cost) { repair(g, k); continue; }
    addMsg(g, { from: "Manajemen", kind: "board", important: true, subject: `Gangguan: ${ITEMS[k].name}`,
      body: `${FAULT[k]} Selama belum beres, ${ITEMS[k].name.toLowerCase()} dihitung satu level lebih rendah. Perbaikan $${cost.toLocaleString("id-ID")}, atau ganti baru $${renewCost(g, k).toLocaleString("id-ID")}.`, link: "/facilities" });
  }
}

/** Monthly: wear, the arena's books, and now and then a player who asks for something. */
export function infraMonthly(g: GameState, rng: Rng) {
  if (g.unemployed) return;
  const x = own(g), t = g.teams[g.userTeamId];
  for (const k of EQUIP) x.cond[k] = Math.round(clamp(x.cond[k] - ITEMS[k].wear! * rng.range(0.7, 1.3), 0, 100) * 10) / 10;
  if (x.arena) {
    const pr = PROGRAMS[x.program ?? "nobar"], net = arenaNet(g, t);
    t.balance += net;
    x.lastArena = net;
    ledger(g, "Arena klub", net, `${ITEMS.arena.levels[x.arena - 1].name}: ${pr.label.toLowerCase()}`);
    t.fans = Math.round(t.fans * (1 + pr.fans * x.arena));
    if (pr.fatigue) for (const id of t.starters) { const p = g.players[id]; if (p) p.fatigue = clamp(p.fatigue + pr.fatigue, 0, 100); }
  }
  if (g.academy?.open) for (const p of Object.values(g.players)) if (p.academyOf === t.id && p.hidden.profesionalisme < 16)
    p.hidden.profesionalisme = Math.min(16, p.hidden.profesionalisme + academyLevel(g, "sekolah") * 0.4 / 12);
  if (!x.request && t.playerIds.length && rng.chance(0.4)) {
    const lv = (k: InfraKey) => levelOf(g, k) + (isRoom(k) ? 1 : 0);
    const pool = (Object.keys(REQUEST_LINE) as InfraKey[]).filter((k) => { const b = buildBlock(g, k); return !b || b.why === "Saldo tidak cukup."; }).sort((a, b) => lv(a) - lv(b)).slice(0, 3);
    if (pool.length) {
      const key = rng.pick(pool), who = g.players[rng.pick(t.starters.length ? t.starters : t.playerIds)];
      if (who) {
        x.request = { playerId: who.id, key, until: addDays(g.date, 75) };
        addMsg(g, { from: who.handle, kind: "player", important: true, subject: `${who.handle} minta ${ITEMS[key].name.toLowerCase()} yang lebih baik`,
          body: `"${REQUEST_LINE[key]}"\n\nKalau dipenuhi sebelum ${x.request.until}, morale ${who.handle} naik. Kalau diabaikan, ia kecewa.`, link: "/facilities" });
      }
    }
  }
}

/** Open jobs for the dashboard. */
export function infraTodos(g: GameState): { key: string; title: string; sub: string; tone: "warn" | "accent" }[] {
  const x = infraOf(g.teams[g.userTeamId]);
  const out: ReturnType<typeof infraTodos> = x.issues.map((i) => ({ key: `fac-${i.key}`, tone: "warn", title: `${ITEMS[i.key].name} bermasalah`, sub: `Perbaiki $${i.cost.toLocaleString("id-ID")}. Efeknya turun satu level sampai beres` }));
  const r = x.request, who = r && g.players[r.playerId];
  if (r && who && !x.projects.some((p) => p.key === r.key)) out.push({ key: "fac-req", tone: "accent", title: `${who.handle} minta ${ITEMS[r.key].name.toLowerCase()} yang lebih baik`, sub: `Jawab dalam ${daysBetween(g.date, r.until)} hari` });
  const gr = grantOf(g);
  if (gr) out.push({ key: "fac-grant", tone: "accent", title: "Owner mau bantu biaya fasilitas", sub: `Menanggung ${GRANT_SHARE * 100}% proyek berikutnya, ${daysBetween(g.date, gr.until)} hari lagi` });
  return out;
}
