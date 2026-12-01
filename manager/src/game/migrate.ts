// Save migrations. Saves are plain JSON, so new fields are filled in on load instead of breaking
// older files. Each step is idempotent and safe to run on a save that already has the field.
import { ensureAcademyTeam } from "./academy";
import { chDates, ensureChallengers, isAcademyTeam } from "./challengers";
import { applyHosts, archiveOf, recordComp } from "./history";
import type { GameState } from "./types";

export const SAVE_VERSION = 3;

export function migrate(g: GameState): GameState {
  // v2: host cities, competition archive, academy sides marked
  if ((g.version ?? 1) < 2) {
    applyHosts(g);
    // finished competitions of the current season had no archive entry and gave no honours
    const arc = archiveOf(g);
    for (const c of g.comps) if (c.status === "done" && c.placings && !arc.some((a) => a.compId === c.id && a.season === g.season)) recordComp(g, c);
    // keep the old promotion log readable next to the new archive
    for (const t of Object.values(g.teams)) if (isAcademyTeam(t) && !t.academyOf) {
      const key = (n: string) => n.toLowerCase().replace(/\b(academy|academia|academie|global|esports|e-sports|gaming|team|club)\b/g, "").replace(/[^a-z0-9]+/g, "");
      const base = key(t.name);
      const parent = Object.values(g.teams).find((x) => x.id !== t.id && !isAcademyTeam(x) && key(x.name) === base)
        ?? Object.values(g.teams).find((x) => x.id !== t.id && !isAcademyTeam(x) && base.length >= 2 && key(x.name).startsWith(base));
      t.academyOf = parent?.id ?? "?";
    }
    g.version = 2;
  }
  // v3: the academy is a real Challengers side. If this season's Challengers has not started yet it is
  // redrawn with the academy in it; otherwise the side joins from next season.
  if (g.version < 3) {
    if (g.world === "asli") {
      ensureAcademyTeam(g);
      const ch = g.challengers;
      if (ch && ch.season === g.season && g.date < chDates(g.season).split1[0]) { ch.season = -1; ensureChallengers(g); }
    }
    g.version = 3;
  }
  return g;
}
