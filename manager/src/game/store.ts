// App state: the current save plus actions. Saves live in localStorage (one key per save).
import { create } from "zustand";
import { syncPatch } from "./meta";
import { advanceDay, answerMsg, applySeries, resolveBid, welcome } from "./advance";
import { Rng } from "./rng";
import type { GameState, SeriesResult } from "./types";
import { newGame, type NewGameOpts } from "./world";

const INDEX_KEY = "vm26.saves";
const SAVE_KEY = (id: string) => `vm26.save.${id}`;

export interface SaveMeta { id: string; name: string; team: string; date: string; updatedAt: string; manager: string }

function readIndex(): SaveMeta[] {
  try { return JSON.parse(localStorage.getItem(INDEX_KEY) ?? "[]"); } catch { return []; }
}
function writeIndex(list: SaveMeta[]) {
  try { localStorage.setItem(INDEX_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
}

export function listSaves(): SaveMeta[] {
  return readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function persist(g: GameState): string | null {
  g.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(SAVE_KEY(g.saveId), JSON.stringify(g));
  } catch {
    return "Penyimpanan browser penuh atau diblokir; progres tidak tersimpan.";
  }
  const meta: SaveMeta = { id: g.saveId, name: g.saveName, team: g.teams[g.userTeamId].name, date: g.date, updatedAt: g.updatedAt, manager: g.manager.name };
  writeIndex([meta, ...readIndex().filter((m) => m.id !== g.saveId)]);
  return null;
}

// ---------- save files (export / import) ----------

const FILE_FORMAT = "vm26-save";

/** Serialise a save as a downloadable file body. */
export function saveFileText(g: GameState): string {
  return JSON.stringify({ format: FILE_FORMAT, version: 1, exportedAt: new Date().toISOString(), game: g });
}

export function readSaveRaw(id: string): GameState | null {
  try { const raw = localStorage.getItem(SAVE_KEY(id)); return raw ? JSON.parse(raw) as GameState : null; } catch { return null; }
}

/** Trigger a browser download of a save. */
export function downloadSave(g: GameState) {
  const blob = new Blob([saveFileText(g)], { type: "application/json" });
  const a = document.createElement("a");
  const slug = `${g.teams[g.userTeamId]?.short ?? "save"}-${g.date}`.replace(/[^\w-]+/g, "_");
  a.href = URL.createObjectURL(blob);
  a.download = `vm26-${slug}.vm26.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Parse a save file and store it in this browser. Returns the stored save id, or an error. */
export function importSaveText(text: string): { id?: string; error?: string } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { error: "File bukan save VM26 (JSON tidak valid)." }; }
  const d = data as { format?: string; game?: GameState } & Partial<GameState>;
  const g = (d.format === FILE_FORMAT ? d.game : d.teams && d.players ? d as GameState : undefined);
  if (!g || !g.teams || !g.players || !g.userTeamId || !g.teams[g.userTeamId] || !g.date) return { error: "File ini bukan save VM26 yang lengkap." };
  if (readIndex().some((m) => m.id === g.saveId)) { g.saveId = `${g.saveId}-imp${Date.now().toString(36).slice(-4)}`; g.saveName = `${g.saveName} (impor)`; }
  const err = persist(g);
  return err ? { error: err } : { id: g.saveId };
}

export function deleteSave(id: string) {
  try { localStorage.removeItem(SAVE_KEY(id)); } catch { /* ignore */ }
  writeIndex(readIndex().filter((m) => m.id !== id));
}

interface Store {
  game: GameState | null;
  busy: boolean;
  toast: string | null;
  version: number;
  start: (o: NewGameOpts) => void;
  load: (id: string) => boolean;
  exit: () => void;
  save: () => void;
  /** Mutate the game with a plain function (the draft is a deep copy). */
  act: (fn: (g: GameState, rng: Rng) => void, opts?: { save?: boolean }) => void;
  advance: (maxDays?: number) => string | null;
  finishMatch: (fixtureId: string, res: SeriesResult) => void;
  answerBid: (msgId: string, accept: boolean) => void;
  answer: (msgId: string, choice: number) => void;
  setToast: (t: string | null) => void;
}

const clone = <T,>(x: T): T => structuredClone(x);

export const useGame = create<Store>((set, get) => ({
  game: null,
  busy: false,
  toast: null,
  version: 0,
  start: (o) => {
    const g = newGame(o);
    welcome(g);
    syncPatch(g);
    const err = persist(g);
    set({ game: g, toast: err, version: get().version + 1 });
  },
  load: (id) => {
    try {
      const raw = localStorage.getItem(SAVE_KEY(id));
      if (!raw) return false;
      const g = JSON.parse(raw) as GameState;
      syncPatch(g);
      set({ game: g, version: get().version + 1 });
      return true;
    } catch { return false; }
  },
  exit: () => set({ game: null }),
  save: () => {
    const g = get().game;
    if (!g) return;
    const err = persist(g);
    set({ toast: err ?? "Game tersimpan." });
  },
  act: (fn, opts) => {
    const g0 = get().game;
    if (!g0) return;
    const g = clone(g0);
    const rng = new Rng(g.rngSeed);
    fn(g, rng);
    g.rngSeed = rng.seed;
    if (opts?.save) persist(g);
    set({ game: g, version: get().version + 1 });
  },
  advance: (maxDays = 45) => {
    const g0 = get().game;
    if (!g0) return null;
    const g = clone(g0);
    const rng = new Rng(g.rngSeed);
    let stop: string | null = null;
    for (let i = 0; i < maxDays; i++) {
      const r = advanceDay(g, rng);
      if (r.stop) { stop = r.stop; break; }
    }
    g.rngSeed = rng.seed;
    const err = persist(g);
    set({ game: g, version: get().version + 1, toast: err });
    return stop;
  },
  finishMatch: (fixtureId, res) => {
    get().act((g) => {
      const f = g.fixtures.find((x) => x.id === fixtureId);
      if (!f || f.result) return;
      applySeries(g, f, res);
      if (g.pendingMatch === fixtureId) g.pendingMatch = undefined;
    }, { save: true });
  },
  answerBid: (msgId, accept) => get().act((g, rng) => resolveBid(g, rng, msgId, accept), { save: true }),
  answer: (msgId, choice) => get().act((g, rng) => answerMsg(g, rng, msgId, choice), { save: true }),
  setToast: (t) => set({ toast: t }),
}));

export const useG = () => useGame((s) => s.game!);
