// Club colours as interface colours. A club's primary colour can be anything from near-black to
// neon, so it is moved into a usable lightness range (OKLCH) before it fills an area, and the text
// colour on top follows from the result.
import type { CSSProperties } from "react";
import type { Team } from "../game/types";

interface Lch { l: number; c: number; h: number }

function toLch(hex: string): Lch {
  const n = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!n) return { l: 0.45, c: 0, h: 0 };
  const v = parseInt(n[1], 16);
  const [r, g, b] = [v >> 16, (v >> 8) & 255, v & 255].map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459945 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const css = ({ l, c, h }: Lch) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
const inkOn = (l: number) => (l > 0.64 ? "#141414" : "#ffffff");

/** The club colour as a fill. Black or grey primaries give way to a coloured secondary. */
function field(colors: [string, string]): Lch {
  let x = toLch(colors[0]);
  const second = toLch(colors[1]);
  if (x.c < 0.04 && second.c >= 0.04) x = second;
  return { l: clamp(x.l, 0.38, 0.8), c: Math.min(x.c, 0.19), h: x.h };
}

/** CSS variables that tint the whole shell with the user's club. */
export function clubVars(team: Pick<Team, "colors">): CSSProperties {
  const f = field(team.colors);
  return {
    "--club": css(f), "--club-ink": inkOn(f.l),
    "--club-deep": css({ ...f, l: f.l - 0.1 }),
    "--club-text": css({ ...f, l: Math.max(f.l, 0.78), c: Math.min(f.c, 0.15) }),
  } as CSSProperties;
}

/** Fills for a head-to-head: when both clubs wear nearly the same colour the away side shifts. */
export function duelColors(home: Pick<Team, "colors">, away: Pick<Team, "colors">): { bg: string; ink: string }[] {
  const a = field(home.colors);
  let b = field(away.colors);
  const rad = (d: number) => (d * Math.PI) / 180;
  const dist = Math.hypot(a.l - b.l, a.c * Math.cos(rad(a.h)) - b.c * Math.cos(rad(b.h)), a.c * Math.sin(rad(a.h)) - b.c * Math.sin(rad(b.h)));
  if (dist < 0.16) b = { ...b, l: b.l > 0.5 ? b.l - 0.24 : b.l + 0.24, c: b.c * 0.75 };
  return [a, b].map((x) => ({ bg: css(x), ink: inkOn(x.l) }));
}

/** Colours for a generated crest: always readable initials. */
export function crestColors(colors: [string, string]) {
  const a = toLch(colors[0]), b = toLch(colors[1]);
  const base = { ...a, l: Math.max(a.l, 0.4) };
  const ink = Math.abs(base.l - b.l) > (b.l < base.l ? 0.46 : 0.38) ? colors[1] : inkOn(base.l);
  return { bg: css(base), shade: css({ ...base, l: base.l - 0.09 }), ink };
}
