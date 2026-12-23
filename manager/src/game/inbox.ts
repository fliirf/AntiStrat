import type { GameState, InboxMsg } from "./types";

const INBOX_MAX = 250;

export function newId(g: GameState, prefix: string) {
  g.idCounter++;
  return `${prefix}${g.idCounter.toString(36)}`;
}

export function addMsg(g: GameState, m: Omit<InboxMsg, "id" | "date" | "read">): InboxMsg {
  const msg: InboxMsg = { id: newId(g, "m"), date: g.date, read: false, ...m };
  g.inbox.unshift(msg);
  if (g.inbox.length > INBOX_MAX) {
    // the oldest everyday news goes first, so results, contracts and open decisions stay readable all season
    let i = g.inbox.length - 1;
    while (i > INBOX_MAX / 2 && (g.inbox[i].kind !== "news" || g.inbox[i].important || (g.inbox[i].action && !g.inbox[i].resolved) || /juara/.test(g.inbox[i].subject))) i--;
    g.inbox.splice(i > INBOX_MAX / 2 ? i : g.inbox.length - 1, 1);
  }
  return msg;
}

export function ledger(g: GameState, cat: string, amount: number, note: string) {
  g.ledger.push({ date: g.date, cat, amount, note });
  if (g.ledger.length > 1500) g.ledger.splice(0, g.ledger.length - 1500);
}
