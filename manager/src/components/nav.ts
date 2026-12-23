// Navigation: five sections in the club-coloured rail, each with its pages in the row below the top bar.
import type { GameState } from "../game/types";
import type { IconName } from "./icons";

export interface Section { key: string; label: string; icon: IconName; pages: [string, string][] }

export const SECTIONS: Section[] = [
  { key: "home", label: "Beranda", icon: "home", pages: [["/home", "Ringkasan"], ["/agenda", "Agenda"], ["/inbox", "Inbox"], ["/press", "Pers"], ["/social", "Linimasa"]] },
  { key: "team", label: "Tim", icon: "team", pages: [["/roster", "Roster"], ["/tactics", "Strategi"], ["/training", "Latihan"], ["/dynamics", "Dynamics"], ["/academy", "Akademi"], ["/staff", "Staf"]] },
  { key: "comp", label: "Kompetisi", icon: "cup", pages: [["/schedule", "Jadwal"], ["/competitions", "Kompetisi"], ["/challengers", "Challengers"], ["/rankings", "Power Ranking"], ["/datahub", "Data Hub"], ["/history", "Sejarah"]] },
  { key: "market", label: "Bursa", icon: "scout", pages: [["/scouting", "Scouting"], ["/transfers", "Transfer"], ["/compare", "Bandingkan"]] },
  { key: "club", label: "Klub", icon: "club", pages: [["/club", "Organisasi & Owner"], ["/facilities", "Fasilitas"], ["/finances", "Keuangan"], ["/career", "Karier"]] },
];

const within = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

/** Section a path belongs to; profile and match pages sit with the section they are about. */
export function sectionOf(path: string, g: GameState): Section {
  const hit = SECTIONS.find((s) => s.pages.some(([to]) => within(path, to)));
  if (hit) return hit;
  const by = (k: string) => SECTIONS.find((s) => s.key === k)!;
  const id = path.split("/")[2];
  if (path.startsWith("/player/")) return by(g.teams[g.userTeamId].playerIds.includes(id) ? "team" : "market");
  return by("comp");
}

const last: Record<string, string> = {};
/** Remember the page last opened in a section, so the rail returns to it. */
export function remember(path: string) {
  for (const s of SECTIONS) for (const [to] of s.pages) if (within(path, to)) last[s.key] = to;
}
export const entryOf = (s: Section) => (s.key === "home" ? "/home" : last[s.key] ?? s.pages[0][0]);
