// Player photos and team logos: Liquipedia Commons URLs from the database. They are never bundled:
// the browser downloads them when first shown and keeps them in its HTTP cache. Credit links point
// at each file's Commons page. Any failure falls back to the generated crest or initials.
// Liquipedia blocks hotlinking: a request from another site gets a small 289x33 banner instead of the
// image. We do not hide the referrer to get around that; the banner counts as a failed load, and the
// switch is off by default until there is an approved way to show these images.
import { useState, useSyncExternalStore } from "react";

const KEY = "vm26.media";
const subs = new Set<() => void>();
let on = (() => { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } })();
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

/** An <img> for a small thumbnail only (never the full-size file); on failure renders `fallback`. */
export function RemoteImg({ url, px, alt, className, style, fallback }: { url: string; px: number; alt: string; className?: string; style?: React.CSSProperties; fallback: React.ReactNode }) {
  const show = useMediaOn();
  const [step, setStep] = useState(0);
  const srcs = [thumb(url, px)].filter((s) => !failed.has(s));
  if (!show || step >= srcs.length) return <>{fallback}</>;
  const src = srcs[step];
  const fail = () => { failed.add(src); setStep((s) => s + 1); };
  return <img src={src} alt={alt} className={className} style={style} loading="lazy" decoding="async"
    onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth === 289 && i.naturalHeight === 33) fail(); }}
    onError={fail} />;
}

export function Credit({ page, what }: { page: string | null | undefined; what: string }) {
  if (!page || !mediaOn()) return null;
  return <a className="faint" style={{ fontSize: 11 }} href={page} target="_blank" rel="noreferrer">{what}: Liquipedia Commons</a>;
}
