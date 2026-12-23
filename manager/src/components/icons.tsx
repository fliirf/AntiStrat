// Interface icons, drawn on a 20x20 grid with one stroke weight.
import type { ReactNode } from "react";

const PATHS = {
  home: <path d="M3 9.2 10 3.5l7 5.7V17h-4.6v-4.4H7.6V17H3z" />,
  team: <><circle cx="7.3" cy="7" r="2.8" /><path d="M2 16.5c.4-3.2 2.4-4.9 5.3-4.9s4.9 1.7 5.3 4.9" /><path d="M12.6 4.5a2.6 2.6 0 0 1 0 5M14.6 12c2 .6 3.1 2.1 3.4 4.5" /></>,
  cup: <><path d="M6 3.5h8v4.7a4 4 0 0 1-8 0zM10 12.2V16M6.5 16.5h7" /><path d="M6 5H3.2c0 2.7 1 4 3.1 4.3M14 5h2.8c0 2.7-1 4-3.1 4.3" /></>,
  scout: <><circle cx="8.6" cy="8.6" r="5.1" /><path d="m12.4 12.4 4.6 4.6M8.6 6.3v4.6M6.3 8.6h4.6" /></>,
  club: <path d="M10 2.8 16.5 5v5c0 3.7-2.5 6-6.5 7.5C6 16 3.5 13.7 3.5 10V5zM10 3v14" />,
  menu: <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />,
  search: <><circle cx="8.6" cy="8.6" r="5.1" /><path d="m12.4 12.4 4.6 4.6" /></>,
  next: <path d="M4 4.5 10 10l-6 5.5zM11 4.5 17 10l-6 5.5z" fill="currentColor" />,
  arrow: <path d="M4 10h11M11 5.5 15.5 10 11 14.5" />,
  lock: <><rect x="4.5" y="9" width="11" height="7.5" rx="1" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></>,
  medical: <path d="M8 3.5h4V8h4.5v4H12v4.5H8V12H3.5V8H8z" />,
  contract: <path d="M5 3h7l3.5 3.5V17H5zM12 3v3.5h3.5M7.5 10h5.5M7.5 13h5.5" />,
  money: <><circle cx="10" cy="10" r="7" /><path d="M12.5 7.3c-.6-.8-1.5-1-2.5-1-1.5 0-2.5.7-2.5 1.8 0 2.6 5.2 1.2 5.2 3.9 0 1.1-1.1 1.8-2.7 1.8-1.2 0-2.2-.4-2.8-1.3M10 4.9v10.2" /></>,
  swap: <path d="M3.5 7h12M12 3.5 15.5 7 12 10.5M16.5 13h-12M8 9.5 4.5 13 8 16.5" />,
  mic: <><rect x="7.5" y="2.8" width="5" height="8.7" rx="2.5" /><path d="M4.8 9.5a5.2 5.2 0 0 0 10.4 0M10 14.7v2.8" /></>,
  mood: <><circle cx="10" cy="10" r="7" /><path d="M7 13.5c.8-1.1 1.8-1.6 3-1.6s2.2.5 3 1.6M7.5 7.5v1M12.5 7.5v1" /></>,
  mail: <path d="M3 5h14v10.5H3zM3 5.5l7 5.5 7-5.5" />,
  flag: <path d="M5 17.5V3h10.5l-2.7 3.7 2.7 3.8H5" />,
  briefcase: <path d="M3 7h14v9H3zM7 7V4.5h6V7M3 11h14" />,
  check: <path d="m4 10.5 4 4 8-9" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{PATHS[name]}</svg>;
}
