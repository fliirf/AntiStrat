import { beforeAll, describe, expect, it } from "vitest";
import { newGame } from "./world";

beforeAll(() => {
  const mem = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); },
    clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
  } as Storage;
});

describe("save files", () => {
  it("export then import gives back the same game, under a new id when the original is present", async () => {
    const { saveFileText, importSaveText, listSaves, readSaveRaw } = await import("./store");
    const g = newGame({ managerName: "T", nationality: "ID", region: "pacific", teamIndex: 1, seed: 9 });
    const text = saveFileText(g);
    const a = await importSaveText(text);
    expect(a.error).toBeUndefined();
    expect((await readSaveRaw(a.id!))?.userTeamId).toBe(g.userTeamId);
    const b = await importSaveText(text);
    expect(b.id).not.toBe(a.id);
    expect(listSaves()).toHaveLength(2);
    expect((await importSaveText("{\"hello\":1}")).error).toBeTruthy();
    expect((await importSaveText("not json")).error).toBeTruthy();
  });
});
