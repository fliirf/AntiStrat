// Player photos and team logos, served from local thumbnails in public/media/ (made by the dataset
// pipeline, gitignored, served at <base>/media/). Every path is resolved through media/index.json:
//   { fetched, lebar, files: { "pemain/<player id>": { file, halaman_file }, "tim/<team id>_gelap": ... } }
// Nothing is loaded from Liquipedia directly. If index.json or a key is missing, or a file fails to
// load, the generated crest or initials are shown. Credit links go to each file's Commons page.
import { useState, useSyncExternalStore } from "react";

interface MediaFile { file: string; halaman_file?: string | null }
interface MediaIndex { fetched?: string; lebar?: number; files: Record<string, MediaFile> }

const KEY = "vm26.media";
const BASE = `${import.meta.env.BASE_URL ?? "./"}media/`;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();
export const mediaOn = () => on;
export function setMediaOn(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* ignore */ }
  if (v) loadIndex();
  notify();
}
export const useMediaOn = () => useSyncExternalStore(subscribe, () => on);

let index: MediaIndex | null = null;
let loading = false;
function loadIndex() {
  if (index || loading || typeof fetch === "undefined") return;
  loading = true;
  fetch(`${BASE}index.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: MediaIndex | null) => { index = j && typeof j.files === "object" ? j : { files: {} }; })
    .catch(() => { index = { files: {} }; })
    .finally(() => { loading = false; notify(); });
}
if (on) loadIndex();
const useIndex = () => useSyncExternalStore(subscribe, () => index);

/** Media keys for a player photo and a team logo (dark-theme logo first, then the light one). */
export const playerKeys = (id: string) => [`pemain/${id}`];
export const teamKeys = (id: string) => [`tim/${id}_gelap`, `tim/${id}_terang`];

const failed = new Set<string>();

/** First usable local file for `keys`, or null when the index has none. */
function resolve(idx: MediaIndex | null, keys: string[]): { src: string; entry: MediaFile } | null {
  if (!idx) return null;
  for (const k of keys) {
    const e = idx.files[k];
    if (!e?.file) continue;
    const src = BASE + e.file.replace(/^\/+/, "");
    if (!failed.has(src)) return { src, entry: e };
  }
  return null;
}

/** An <img> for a local thumbnail; renders `fallback` when the switch is off, the key is missing or loading fails. */
export function MediaImg({ keys, alt, className, style, fallback }: { keys: string[]; alt: string; className?: string; style?: React.CSSProperties; fallback: React.ReactNode }) {
  const show = useMediaOn();
  const idx = useIndex();
  const [, bump] = useState(0);
  const hit = show ? resolve(idx, keys) : null;
  if (!hit) return <>{fallback}</>;
  const fail = () => { failed.add(hit.src); bump((n) => n + 1); };
  return <img key={hit.src} src={hit.src} alt={alt} className={className} style={style} loading="lazy" decoding="async" onError={fail} />;
}

/** Credit link to the file's Commons page (from index.json, else the page the database gives). */
export function Credit({ keys, page, what }: { keys: string[]; page?: string | null; what: string }) {
  const show = useMediaOn();
  const idx = useIndex();
  const hit = show ? resolve(idx, keys) : null;
  const href = hit?.entry.halaman_file || (hit ? page : null);
  if (!href) return null;
  return <a className="faint" style={{ fontSize: 11 }} href={href} target="_blank" rel="noreferrer">{what}: Liquipedia Commons (CC-BY-SA)</a>;
}
