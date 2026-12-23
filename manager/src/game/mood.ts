// Nerves during a map. Each player carries confidence (-100..100, own form and results) and stress
// (0..100, the scoreboard, losing runs, clutches), both damped by composure; heart rate follows
// stress and action. They move a player's duels a little, so a timeout spent on calming a shaken
// team is a real decision, and they are shown live next to the replay.
import { clamp, type Rng } from "./rng";

export interface Vital { conf: number; stress: number; hr: number }
export type Mood = "api" | "pede" | "fokus" | "tegang" | "frustrasi" | "goyah";
export const MOODS: Record<Mood, { label: string; tone: "good" | "bad" | "warn" | "" }> = {
  api: { label: "On fire", tone: "good" }, pede: { label: "Percaya diri", tone: "good" }, fokus: { label: "Fokus", tone: "" },
  tegang: { label: "Tegang", tone: "warn" }, frustrasi: { label: "Frustrasi", tone: "bad" }, goyah: { label: "Goyah", tone: "bad" },
};
export function moodOf(v: { conf: number; stress: number }): Mood {
  if (v.stress >= 68 && v.conf < 10) return "goyah";
  if (v.conf <= -35) return "frustrasi";
  if (v.conf >= 45) return "api";
  if (v.stress >= 60) return "tegang";
  return v.conf >= 15 ? "pede" : "fokus";
}

const calm = (composure: number) => 1.35 - 0.7 * (composure / 20);     // 0.65 ice cold .. 1.3 shaky
const HR = (stress: number, action = 0) => Math.round(clamp(80 + 0.72 * stress + action, 66, 182));

export const startVital = (rng: Rng, composure: number): Vital => {
  const stress = clamp(26 * calm(composure) + rng.gauss(0, 4), 5, 70);
  return { conf: Math.round(rng.gauss(4, 9)), stress, hr: HR(stress) };
};

export interface RoundFelt { kills: number; died: boolean; firstDeath: boolean; won: boolean; clutch?: "menang" | "kalah"; lossRun: number; pressure: number; composure: number }

/** Scoreboard pressure 0-1: match point for either side, a tight late half, overtime. */
export function pressureAt(score: [number, number]): number {
  const hi = Math.max(...score), gap = Math.abs(score[0] - score[1]);
  return clamp((hi >= 12 ? 0.6 : hi >= 10 ? 0.3 : 0) + (gap <= 2 && hi >= 9 ? 0.3 : 0) + (hi >= 13 ? 0.1 : 0), 0, 1);
}

export function feel(rng: Rng, v: Vital, r: RoundFelt): Vital {
  const k = calm(r.composure);
  let conf = v.conf * 0.9 + 9 * (r.kills - 0.7) + (r.won ? 4 : -4 * k) - (r.firstDeath ? 6 * k : 0);
  if (r.kills >= 3) conf += 8;
  if (r.clutch) conf += r.clutch === "menang" ? 22 : -6 * k;
  const target = (22 + 7 * Math.min(6, r.lossRun) + 38 * r.pressure + (r.clutch ? 16 : 0)) * k;
  const stress = clamp(v.stress + 0.45 * (target - v.stress) + rng.gauss(0, 3), 0, 100);
  return { conf: clamp(conf, -100, 100), stress, hr: HR(stress, 3 * r.kills + (r.clutch ? 14 : 0) + rng.gauss(0, 3)) };
}

/** Shift on the 1-20 skill scale: a confident player plays above himself, a panicking one misses. */
export const moodShift = (v: Vital, composure: number) => (v.conf / 100) * 1.1 - (Math.max(0, v.stress - 55) / 45) * 1.1 * calm(composure);

export type TimeoutKind = "tenang" | "semangat" | "baca";
export const TIMEOUTS: { key: TimeoutKind; label: string; help: string }[] = [
  { key: "tenang", label: "Tenangkan", help: "Detak jantung turun, pemain yang goyah pulih." },
  { key: "semangat", label: "Bakar semangat", help: "Percaya diri naik, tapi tensi ikut naik sedikit." },
  { key: "baca", label: "Baca lawan", help: "Analis menebak rencana lawan untuk ronde berikutnya." },
];
export function timeoutEffect(v: Vital, kind: TimeoutKind): Vital {
  const stress = clamp(v.stress - (kind === "tenang" ? 34 : kind === "semangat" ? 4 : 14), 0, 100);
  const conf = clamp(v.conf < 0 && kind === "tenang" ? v.conf * 0.4 : v.conf + (kind === "semangat" ? 20 : 2), -100, 100);
  return { conf, stress, hr: HR(stress) };
}
