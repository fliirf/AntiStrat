// Shapes shared by the press conference modules (press.ts, pressbank.ts, pressclub.ts).
import type { PressCat } from "./journalists";
import type { MatchFacts } from "./pressctx";

export type PressTone = "tenang" | "tegas" | "agresif" | "santai" | "emosional" | "tertutup";
export const PRESS_TONES: Record<PressTone, { label: string; style: string }> = {
  tenang: { label: "Tenang", style: "Diplomatis" },
  tegas: { label: "Tegas", style: "Percaya diri" },
  agresif: { label: "Agresif", style: "Meledak-ledak" },
  santai: { label: "Santai", style: "Santai dan jenaka" },
  emosional: { label: "Emosional", style: "Penuh gairah" },
  tertutup: { label: "Tertutup", style: "Irit bicara" },
};

export type PressKind = "pre" | "post" | "season" | "signing" | "departure" | "crisis" | "interview" | "review";

/** Something the manager said on record that events can prove right or wrong. */
export type StanceKind = "keep" | "starter" | "title" | "nosign" | "signing";

export interface Fx {
  team?: number;             // squad morale
  player?: number;           // the player the question is about
  pro?: number;              // extra for professional players, minus for fragile ones (demanding answers)
  fans?: number; trust?: number; rep?: number;
  mind?: number;             // mind games on the opponent (their temperament decides rattled or fired up)
  claim?: boolean;           // a bold claim judged by the result
  stance?: StanceKind;       // goes on record (checked later)
  promise?: "starter" | "minutes" | "contract" | "signing";   // a promise the player will hold the manager to (promises.ts)
  follow?: string;           // may draw a follow-up question (FOLLOW in pressclub.ts)
  headline?: string;
}
export interface PressAnswer { text: string; tone: PressTone; fx: Fx }
export interface PressMove { id: string; d: number }
export interface PressQ {
  journalist: string; outlet: string; topic: string; text: string;
  jid?: string; cat?: PressCat; about?: string; follow?: boolean;
  playerId?: string; oppId?: string; compId?: string; answers: PressAnswer[];
  picked?: number; reaction?: string; by?: string;   // by: the assistant who answered instead
  moves?: PressMove[];                               // players whose morale moved most
  taste?: number;                                    // how the journalist took it
}
export interface PressArticle { outlet: string; author: string; title: string; lead: string; slant: -1 | 0 | 1 }
export interface PressSum { team: number; trust: number; rep: number; fans: number }
export interface PressConf {
  id: string; kind: PressKind; fixtureId?: string; date: string; deadline: string; title: string;
  questions: PressQ[]; status: "open" | "done" | "skipped"; headline?: string;
  jid?: string;              // one-on-one interview
  sum?: PressSum; articles?: PressArticle[]; by?: string; reminded?: boolean;
  msg?: string;              // the invitation in the inbox; it turns into the clippings afterwards
}
export interface Stance { kind: StanceKind; text: string; date: string; due: string; jid?: string; playerId?: string; compId?: string }
/** A statement that events have settled; the press brings it up at the next chance. */
export interface PressFact { kind: StanceKind | "match"; ok: boolean; text: string; date: string; jid?: string; playerId?: string; oppId?: string; compId?: string }
export interface PressState {
  open?: PressConf;
  log: PressConf[];
  tones: Partial<Record<PressTone, number>>;
  claim?: { fixtureId: string; oppId: string; text: string; date?: string; jid?: string };
  rel?: Record<string, number>;                 // journalist id -> relation 0-100
  asked?: Record<string, string>;               // topic (or topic:player) -> last date asked
  used?: string[];                              // wordings used lately
  dodged?: Record<string, { jid: string; date: string }>;   // topic the manager refused to answer
  stances?: Stance[];
  facts?: PressFact[];
  absent?: number;                              // conferences in a row left to the assistant
  teamId?: string; roster?: string[]; five?: string[];      // last seen squad, to notice moves
  joined?: Record<string, string>;              // player id -> date noticed
  left?: { id: string; date: string; starter: boolean }[];
  due?: { kind: "signing" | "departure"; playerId: string; date: string };
  opened?: number; reviewed?: number;           // season of the last opening / closing conference
  lastCrisis?: string; lastInterview?: string;
}

/** A question before a journalist is assigned. `w` is how newsworthy it is right now. */
export interface RawQ {
  topic: string; cat: PressCat; w: number; about: string; text: string[];
  playerId?: string; oppId?: string; compId?: string; answers: RawA[];
  must?: boolean; fact?: PressFact;
}
export interface RawA { tone: PressTone; text: string | string[]; fx: Fx }
export const A = (tone: PressTone, text: string | string[], fx: Fx = {}): RawA => ({ tone, text, fx });
export type { MatchFacts };
