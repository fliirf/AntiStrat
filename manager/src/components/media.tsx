// Player photos and team logos: Liquipedia Commons URLs from the database. They are never bundled:
// the browser downloads them when first shown and keeps them in its HTTP cache. Credit links point
// at each file's Commons page. Any failure falls back to the generated crest or initials.
import { useState, useSyncExternalStore } from "react";

const KEY = "vm26.media";
const subs = new Set<() => void>();
let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();
export const mediaOn = () => on;
export function setMediaOn(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export const useMediaOn = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => on);

const failed = new Set<string>();

/** MediaWiki thumbnail of a Commons file at `px` wide (falls back to the original on error). */
export function thumb(url: string, px: number): string {
  const m = /^(https:\/\/liquipedia\.net\/commons\/images)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/.exec(url);
  return m ? `${m[1]}/thumb/${m[2]}/${m[3]}/${m[4]}/${px}px-${m[4]}` : url;
}

/** An <img> that tries the thumbnail, then the full file, then renders `fallback`. */
export function RemoteImg({ url, px, alt, className, style, fallback }: { url: string; px: number; alt: string; className?: string; style?: React.CSSProperties; fallback: React.ReactNode }) {
  const show = useMediaOn();
  const [step, setStep] = useState(0);
  const srcs = [thumb(url, px), url].filter((s, i, a) => a.indexOf(s) === i && !failed.has(s));
  if (!show || step >= srcs.length) return <>{fallback}</>;
  const src = srcs[step];
  return <img src={src} alt={alt} className={className} style={style} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={() => { failed.add(src); setStep((s) => s + 1); }} />;
}

export function Credit({ page, what }: { page: string | null | undefined; what: string }) {
  if (!page || !mediaOn()) return null;
  return <a className="faint" style={{ fontSize: 11 }} href={page} target="_blank" rel="noreferrer">{what}: Liquipedia Commons</a>;
}
