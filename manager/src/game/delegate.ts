// Who does what at the club. Each area of daily work (a duty) is run by the manager or handed to a
// staff member. Staff do it as well as their attributes allow, so a good coach is worth his wage:
// he plans the week, books scrims or watches the players' load without being told. When the manager
// keeps a duty, the same staff member still gives a recommendation on every decision.
import { clamp, type Rng } from "./rng";
import type { GameState, Staff, StaffAttr, StaffRole } from "./types";

export type Duty = "latihan" | "scrim" | "beban" | "evaluasi" | "scouting" | "keuangan";

export const DUTIES: { key: Duty; label: string; help: string; you: string; roles: StaffRole[]; attr: StaffAttr[] }[] = [
  { key: "latihan", label: "Program latihan", help: "Memilih program tiap Senin sesuai jadwal dan kondisi tim.", you: "Kamu pilih program tiap Senin.", roles: ["headCoach", "tacticalCoach", "aimCoach"], attr: ["taktik", "manManagement", "latihTaktik", "latihMekanik"] },
  { key: "scrim", label: "Scrim", help: "Mencari partner, memilih map dan tujuan scrim tiap minggu.", you: "Kamu cari partner dan tentukan tujuan scrim.", roles: ["tacticalCoach", "analyst", "headCoach"], attr: ["latihTaktik", "analisis", "bacaLawan", "taktik"] },
  { key: "beban", label: "Beban & istirahat", help: "Mengatur beban tiap pemain dan memberi libur sebelum ada yang cedera atau burnout.", you: "Kamu atur beban dan libur tiap pemain.", roles: ["performanceCoach", "psychologist"], attr: ["kebugaran", "cegahCedera", "psikologi"] },
  { key: "evaluasi", label: "Evaluasi match", help: "Membedah match dan memilih apa yang dibenahi.", you: "Kamu pilih apa yang dibenahi setelah match.", roles: ["analyst", "headCoach", "tacticalCoach"], attr: ["analisis", "ketelitian", "taktik", "latihTaktik"] },
  { key: "scouting", label: "Scouting", help: "Mengirim scout sesuai kebutuhan skuad dan menyaring laporannya.", you: "Kamu kirim scout dan pilih targetnya.", roles: ["scout", "gm"], attr: ["nilaiKemampuan", "nilaiPotensi", "jaringan"] },
  { key: "keuangan", label: "Anggaran operasional", help: "Menyesuaikan anggaran bulanan dengan kondisi kas.", you: "Kamu tentukan anggaran tiap awal bulan.", roles: ["gm"], attr: ["negosiasi", "jaringan"] },
];
export const dutyOf = (k: Duty) => DUTIES.find((d) => d.key === k)!;

/** The staff member who runs or advises on a duty: the first role on the list the club employs. */
export function dutyStaff(g: GameState, duty: Duty): Staff | null {
  const own = (g.teams[g.userTeamId]?.staffIds ?? []).map((id) => g.staff[id]).filter(Boolean);
  const d = dutyOf(duty);
  for (const r of d.roles) {
    const s = own.filter((x) => x.role === r).sort((a, b) => dutySkill(b, duty) - dutySkill(a, duty))[0];
    if (s) return s;
  }
  return null;
}

/** How good a staff member is at a duty (1-20), from the attributes he has for it. */
export function dutySkill(s: Staff, duty: Duty): number {
  const v = dutyOf(duty).attr.map((a) => s.attrs[a]).filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 6;
}

/** A duty is delegated only while somebody on the staff can do it. */
export const delegated = (g: GameState, duty: Duty) => !!g.daily?.delegate[duty] && !!dutyStaff(g, duty);

/** Index a staff member picks: the best option most of the time, a poorer one when he is weak. */
export function staffPick(s: Staff | null, duty: Duty, rng: Rng, best: number, n: number): number {
  const p = s ? clamp(0.55 + dutySkill(s, duty) * 0.025, 0.55, 0.98) : 0.6;
  return n <= 1 || rng.chance(p) ? best : rng.int(0, n - 1);
}
