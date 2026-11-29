import type { GameState, InboxMsg } from "./types";

export function newId(g: GameState, prefix: string) {
  g.idCounter++;
  return `${prefix}${g.idCounter.toString(36)}`;
}

export function addMsg(g: GameState, m: Omit<InboxMsg, "id" | "date" | "read">): InboxMsg {
  const msg: InboxMsg = { id: newId(g, "m"), date: g.date, read: false, ...m };
  g.inbox.unshift(msg);
  if (g.inbox.length > 250) g.inbox.length = 250;
  return msg;
}

export function ledger(g: GameState, cat: string, amount: number, note: string) {
  g.ledger.push({ date: g.date, cat, amount, note });
  if (g.ledger.length > 1500) g.ledger.splice(0, g.ledger.length - 1500);
}
