// Press conferences. A fixed cast of journalists (journalists.ts) meets the manager before and after
// matches, at signings and departures, at the start and end of a season, when the job is in danger,
// and for one-on-one interviews in quiet weeks. Questions come from what is really going on
// (pressbank.ts for the match, pressclub.ts for everything else): the lead that was thrown away, the
// player on the bench, the contract running out. An answer has a tone and an effect on the squad,
// the player asked about, the fans, the owner and the opponent; each player reacts by character.
// Journalists follow up, remember who dodged them, and write the articles according to how they get
// on with the manager. Statements go on record ("he is not for sale") and come back when events
// prove them right or wrong. The head coach can take a conference instead: safe, but half as useful.
import { addDays, daysBetween } from "./dates";
import { saltOf } from "./hosts";
import { addMsg, newId } from "./inbox";
import { isFounder } from "./career";
import { J_STYLES, journalistById, pressRoom, relOf, toneTaste, type Journalist } from "./journalists";
import { trust } from "./owner";
import { computeCA } from "./player";
import { POST, PRE } from "./pressbank";
import { CLUB, factQ, FOLLOW, openerQ } from "./pressclub";
import { pressCtx, type PressCtx } from "./pressctx";
import { PRESS_TONES, type PressAnswer, type PressArticle, type PressConf, type PressFact, type PressKind, type PressMove, type PressQ, type PressState, type PressSum, type PressTone, type RawQ, type Stance } from "./presstypes";
import { makePromise, promiseOptions } from "./promises";
import { clamp, Rng } from "./rng";
import { socialQuote } from "./social";
import type { Fixture, GameState, Player } from "./types";

export { PRESS_TONES };
export type { PressConf, PressKind, PressQ, PressState, PressTone };

export const ps = (g: GameState): PressState => (g.press ??= { log: [], tones: {} });
const squad = (g: GameState) => g.teams[g.userTeamId].playerIds.map((id) => g.players[id]).filter(Boolean);

/** Whoever can stand in for the manager. */
export function pressDeputy(g: GameState) {
  const hc = g.teams[g.userTeamId].staffIds.map((id) => g.staff[id]).find((s) => s?.role === "headCoach");
  return hc ? { name: hc.name, skill: hc.attrs.manManagement ?? hc.attrs.motivasi ?? 10 } : { name: "Humas klub", skill: 6 };
}

// ---------------------------------------------------------------- building a conference

/** Newsworthiness after what was asked lately: a topic rests for a few weeks. */
function freshness(s: PressState, g: GameState, q: RawQ) {
  const last = [s.asked?.[q.topic], q.playerId ? s.asked?.[`${q.topic}:${q.playerId}`] : undefined].filter((x): x is string => !!x).sort().pop();
  if (!last) return 1;
  const d = daysBetween(last, g.date);
  // match topics (form, opponent, map) are new with every opponent; club and character topics are not
  if (q.cat === "laga" || q.cat === "taktik") return d < 6 ? 0.05 : d < 14 ? 0.25 : d < 30 ? 0.6 : 1;
  return d < 14 ? 0.01 : d < 30 ? 0.15 : d < 60 ? 0.6 : 1;
}

/** A wording that was not used lately. */
function wording(s: PressState, rng: Rng, q: RawQ) {
  const key = (i: number) => `${q.topic}#${i}`;
  const fresh = q.text.map((_, i) => i).filter((i) => !s.used?.includes(key(i)));
  const i = rng.pick(fresh.length ? fresh : q.text.map((_, k) => k));
  s.used = [key(i), ...(s.used ?? []).filter((x) => x !== key(i))].slice(0, 90);
  return q.text[i];
}

function toQ(g: GameState, s: PressState, rng: Rng, raw: RawQ, j: Journalist, lead: string): PressQ {
  (s.asked ??= {})[raw.topic] = g.date;
  if (raw.playerId) s.asked[`${raw.topic}:${raw.playerId}`] = g.date;
  return {
    journalist: j.name, outlet: j.outlet, jid: j.id, topic: raw.topic, cat: raw.cat, about: raw.about, playerId: raw.playerId, oppId: raw.oppId, compId: raw.compId,
    text: `${lead ? `${lead} ` : ""}${wording(s, rng, raw)}`,
    answers: raw.answers.map((a) => ({ tone: a.tone, fx: a.fx, text: typeof a.text === "string" ? a.text : rng.pick(a.text) })),
  };
}

function leadOf(g: GameState, s: PressState, rng: Rng, j: Journalist, raw: RawQ, first: boolean) {
  const dodge = s.dodged?.[raw.topic];
  if (dodge?.jid === j.id) { delete s.dodged![raw.topic]; return rng.pick(["Terakhir kali kamu tidak menjawab ini, jadi saya coba lagi.", "Saya masih menunggu jawaban soal ini sejak pertemuan lalu."]); }
  const rel = relOf(g, j.id);
  if (first && rel < 28) return rng.pick(["Semoga kali ini ada jawaban yang jelas.", "Kita coba lagi."]);
  if (first && rel >= 78 && rng.chance(0.25)) return "Terima kasih waktunya, seperti biasa.";
  return first && J_STYLES[j.style].cats.includes(raw.cat) && (j.style !== "taktis" || raw.cat === "taktik") && rng.chance(0.55) ? rng.pick(J_STYLES[j.style].leads) : "";
}

const COUNT: Record<PressKind, number> = { pre: 5, post: 5, season: 6, signing: 4, departure: 4, crisis: 5, interview: 5, review: 6 };

/** Pick the questions and who asks them. */
function build(g: GameState, rng: Rng, kind: PressKind, o: { f?: Fixture; subject?: Player; jid?: string } = {}): PressConf | null {
  const s = ps(g), c = pressCtx(g, s, kind, o.f, o.subject);
  if (o.f && !c.opp) return null;
  const n = COUNT[kind] + (o.f && c.big ? (/Final$/.test(o.f.round) || c.intl ? 2 : 1) : 0) - (o.f && /^(t2|ch)-/.test(o.f.compId) ? 1 : 0);
  const m = c as PressCtx & { f: Fixture; opp: NonNullable<PressCtx["opp"]> };
  const facts = (s.facts ?? []).map((x) => factQ(c, x));
  const all = [openerQ(c), ...facts, ...(kind === "pre" ? PRE : kind === "post" ? POST : []).map((x) => x(m)), ...CLUB.map((x) => x(c))]
    .filter((q): q is RawQ => !!q && q.w > 0);
  const picked: RawQ[] = [];
  const take = (q: RawQ) => { picked.push(q); if (q.fact) s.facts = (s.facts ?? []).filter((x) => x !== q.fact); };
  const opener = all.find((q) => q.must && !q.fact);
  if (opener) take(opener);
  for (const q of all.filter((x) => x.fact).slice(0, 1)) take(q);
  for (const q of all.filter((x) => x.must && !x.fact && x !== opener)) take(q);
  let pool = all.filter((q) => !q.must);
  while (picked.length < n && pool.length) {
    // one question per topic, at most two about the same player, and not all from one corner
    pool = pool.filter((q) => !picked.some((x) => x.topic === q.topic) && (!q.playerId || picked.filter((x) => x.playerId === q.playerId).length < 2)
      && picked.filter((x) => x.cat === q.cat).length < 3);
    // rather a shorter conference than the same questions again
    if (picked.length >= 4) pool = pool.filter((q) => freshness(s, g, q) >= 0.1);
    if (!pool.length) break;
    const q = rng.weighted(pool.map((x) => [x, x.w * freshness(s, g, x) * (s.dodged?.[x.topic] ? 2.5 : 1)] as [RawQ, number]));
    take(q);
  }
  if (!picked.length) return null;
  // the room: enough journalists that nobody asks twice in a row
  const only = journalistById(o.jid);
  const room = rng.shuffle([...pressRoom(g)]);
  const used = new Map<string, number>();
  let prev = "";
  const questions = picked.map((raw, i) => {
    let j = only;
    if (!j) {
      const again = s.dodged?.[raw.topic];
      const heard = raw.fact?.jid;
      j = room.find((x) => x.id === (again?.jid ?? heard) && x.id !== prev);
      j ??= [...room].filter((x) => x.id !== prev).sort((a, b) => score(b, raw) - score(a, raw))[0];
    }
    const first = !used.has(j.id);
    used.set(j.id, (used.get(j.id) ?? 0) + 1); prev = j.id;
    return toQ(g, s, rng, raw, j, only && i > 0 ? "" : leadOf(g, s, rng, j, raw, first));
  });
  function score(j: Journalist, raw: RawQ) { return (J_STYLES[j.style].cats.includes(raw.cat) ? 2 : 0) - (used.get(j.id) ?? 0) * 1.5 + room.indexOf(j) * 0.01; }
  return { id: newId(g, "pc"), kind, fixtureId: o.f?.id, date: g.date, deadline: kind === "pre" ? o.f!.date : addDays(g.date, kind === "interview" ? 4 : kind === "post" ? 1 : 2),
    title: title(c, only), questions, status: "open", jid: o.jid, sum: { team: 0, trust: 0, rep: 0, fans: 0 } };
}

function title(c: PressCtx, j?: Journalist) {
  switch (c.kind) {
    case "pre": return `Jelang ${c.stage}: ${c.me.short} vs ${c.opp!.short}`;
    case "post": return `Setelah ${c.won ? "menang atas" : "kalah dari"} ${c.opp!.name}`;
    case "season": return `Media day musim ${c.g.season}`;
    case "signing": return `Perkenalan ${c.subject!.handle}`;
    case "departure": return `Penjelasan soal kepergian ${c.subject!.handle}`;
    case "crisis": return "Konferensi pers luar biasa";
    case "review": return `Evaluasi musim ${c.g.season}`;
    case "interview": return `Wawancara eksklusif dengan ${j?.name ?? "media"}`;
  }
}

function open(g: GameState, conf: PressConf | null) {
  if (!conf) return;
  const s = ps(g);
  if (s.open) skip(g, "replaced");
  s.open = conf;
  const j = journalistById(conf.jid);
  addMsg(g, { from: j ? `${j.name} (${j.outlet})` : "Humas klub", kind: "news", important: true, subject: conf.title,
    body: j ? `${j.name} meminta waktumu untuk wawancara empat mata, ${conf.questions.length} pertanyaan. ${J_STYLES[j.style].help} Tawaran ini berlaku beberapa hari.`
      : `${new Set(conf.questions.map((q) => q.jid)).size} wartawan sudah duduk dengan ${conf.questions.length} pertanyaan. Kamu bisa menjawab sendiri atau mengirim ${pressDeputy(g).name}.`, link: "/press" });
  conf.msg = g.inbox[0]?.id;
}

/** The invitation becomes the report, so a conference takes one place in the inbox, not two. */
function report(g: GameState, conf: PressConf, subject: string, body: string) {
  const m = g.inbox.find((x) => x.id === conf.msg);
  if (m) Object.assign(m, { from: "Humas klub", subject, body, date: g.date, important: false });
  else addMsg(g, { from: "Humas klub", kind: "news", subject, body, link: "/press" });
}

/** File a conference. Only the chosen answers are kept: the rest is dead weight in the save. */
function close(g: GameState, conf: PressConf) {
  const s = ps(g);
  for (const q of conf.questions) { const a = q.picked !== undefined ? q.answers[q.picked] : undefined; q.answers = a ? [{ text: a.text, tone: a.tone, fx: a.fx.headline ? { headline: a.fx.headline } : {} }] : []; if (a) q.picked = 0; }
  s.log = [conf, ...s.log].slice(0, 20);
  if (s.open?.id === conf.id) s.open = undefined;
}

// ---------------------------------------------------------------- answering

const LIMIT: Record<keyof PressSum, [number, number]> = { team: [-9, 7], trust: [-6, 4], rep: [-4, 3], fans: [-6000, 7000] };
/** One conference can only move things so far, however many questions it has. */
function spend(conf: PressConf, k: keyof PressSum, d: number) {
  const sum = (conf.sum ??= { team: 0, trust: 0, rep: 0, fans: 0 });
  const next = clamp(sum[k] + d, LIMIT[k][0], LIMIT[k][1]), real = next - sum[k];
  sum[k] = next;
  return real;
}

/** The same tone again and again wears off: from the third time, its good effects are halved. */
export const toneWorn = (conf: PressConf, tone: PressTone) => conf.questions.filter((q) => q.picked !== undefined && !q.by && q.answers[q.picked]?.tone === tone).length >= 2;

/** How one player takes an answer meant for the whole room. */
function mood(p: Player, a: PressAnswer, team: number) {
  const h = p.hidden, fx = a.fx;
  let d = team;
  if (fx.pro) d += h.profesionalisme >= 14 ? Math.abs(fx.pro) * (fx.pro > 0 ? 1 : 0.5) : h.temperamen < 9 ? -Math.abs(fx.pro) * 2 : 0;
  if ((fx.claim || fx.stance === "title") && h.ambisi >= 15) d += 1;
  if (a.tone === "agresif" && team < 0 && h.temperamen < 8) d -= 2;
  if (a.tone === "emosional" && team > 0 && h.loyalitas >= 14) d += 1;
  if (a.tone === "santai" && h.profesionalisme >= 17) d -= 1;
  return Math.round(d);
}

function applyFx(g: GameState, conf: PressConf, q: PressQ, a: PressAnswer) {
  const fx = a.fx, me = g.teams[g.userTeamId], s = ps(g);
  const out: string[] = [], moves: PressMove[] = [];
  const worn = toneWorn(conf, a.tone);
  const v = (x?: number) => (x && x > 0 && worn ? x / 2 : x ?? 0);
  const bump = (p: Player, d: number) => {
    const before = p.morale;
    p.morale = clamp(p.morale + d, 0, 100);
    const real = Math.round(p.morale - before), m = moves.find((x) => x.id === p.id);
    if (m) m.d += real; else if (real) moves.push({ id: p.id, d: real });
  };
  if (fx.team || fx.pro) {
    const t = spend(conf, "team", v(fx.team));
    for (const p of squad(g)) bump(p, mood(p, a, t));
  }
  const p = q.playerId ? g.players[q.playerId] : undefined;
  if (p && fx.player && p.teamId === me.id) bump(p, Math.round(v(fx.player)));
  if (fx.mind && q.oppId && g.teams[q.oppId]) {
    const opp = g.teams[q.oppId];
    const target = p && p.teamId === q.oppId ? [p] : opp.starters.map((id) => g.players[id]).filter(Boolean);
    const avgTemp = target.reduce((x, y) => x + y.hidden.temperamen, 0) / Math.max(1, target.length);
    const rattled = avgTemp < 11, who = target.length === 1 ? target[0].handle : `Kubu ${opp.short}`;
    for (const x of target) x.morale = clamp(x.morale + (rattled ? -3 : 3) * fx.mind, 0, 100);
    out.push(rattled ? `${who} terlihat terganggu.` : `${who} justru makin termotivasi.`);
  }
  if (fx.fans) { const d = spend(conf, "fans", v(fx.fans) * (conf.kind === "interview" ? 1.5 : 1)); me.fans = Math.max(1000, Math.round(me.fans + d)); if (Math.abs(fx.fans) >= 1000) out.push(fx.fans > 0 ? "Fans antusias." : "Sebagian fans kecewa."); }
  if (fx.trust) { trust(g, spend(conf, "trust", v(fx.trust)), "Jawaban konferensi pers"); if (Math.abs(fx.trust) >= 2) out.push(fx.trust > 0 ? "Owner suka jawaban itu." : "Owner tidak senang membacanya."); }
  if (fx.rep) spend(conf, "rep", v(fx.rep));          // settled at the end (finish)
  const oppId = q.oppId ?? (conf.kind === "pre" ? opponentOf(g, conf.fixtureId) : undefined);
  if (fx.claim && oppId && conf.kind === "pre" && conf.fixtureId) { s.claim = { date: g.date, fixtureId: conf.fixtureId, oppId, text: a.text, jid: q.jid }; out.push("Media akan mengingat klaim ini."); }
  if (fx.stance) { record(g, conf, q, a); out.push("Ucapan ini dicatat media."); }
  if (fx.promise && p && promiseOptions(g, p).length) {
    const k = promiseOptions(g, p).find((x) => x === fx.promise || (fx.promise === "minutes" && x === "starter"));
    if (k) { makePromise(g, p.id, k); out.push(`${p.handle} menganggap ini janji (tercatat di Dynamics).`); }
  }
  if (worn) out.push("Nada yang sama terus mulai terdengar hafalan.");
  const j = journalistById(q.jid);
  if (j) {
    const t = toneTaste(j, a.tone);
    q.taste = t;
    (s.rel ??= {})[j.id] = clamp(relOf(g, j.id) + t * (conf.kind === "interview" ? 1.5 : 1), 0, 100);
    if (a.tone === "tertutup") (s.dodged ??= {})[q.topic] = { jid: j.id, date: g.date };
  }
  q.moves = moves.filter((x) => Math.abs(x.d) >= 2).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 5);
  if (!out.length && !q.moves.length) out.push("Jawaban aman, tidak banyak reaksi.");
  q.reaction = out.join(" ");
}

function opponentOf(g: GameState, fixtureId?: string) {
  const f = g.fixtures.find((x) => x.id === fixtureId);
  return f ? (f.home === g.userTeamId ? f.away : f.home) : undefined;
}

const LASTS = { keep: 120, starter: 21, title: 200, nosign: 45, signing: 45 };
function record(g: GameState, conf: PressConf, q: PressQ, a: PressAnswer) {
  const s = ps(g), kind = a.fx.stance!;
  const compId = kind === "title" ? g.fixtures.find((x) => x.id === conf.fixtureId)?.compId : undefined;
  if (kind === "title" && !compId) return;
  if ((kind === "keep" || kind === "starter") && !q.playerId) return;
  const st: Stance = { kind, text: a.text, date: g.date, due: addDays(g.date, LASTS[kind]), jid: q.jid, playerId: kind === "keep" || kind === "starter" ? q.playerId : undefined, compId };
  s.stances = [st, ...(s.stances ?? []).filter((x) => !(x.kind === kind && x.playerId === st.playerId))].slice(0, 8);
}

/** The user answers the current question of the open conference. */
export function answerPress(g: GameState, qi: number, ai: number) {
  const s = ps(g), conf = s.open;
  const q = conf?.questions[qi];
  if (!conf || !q || q.picked !== undefined || !q.answers[ai]) return;
  const a = q.answers[ai];
  applyFx(g, conf, q, a);
  q.picked = ai;
  s.tones[a.tone] = (s.tones[a.tone] ?? 0) + 1;
  followUp(g, conf, qi, a);
  if (conf.questions.every((x) => x.picked !== undefined)) finish(g, conf);
}

/** A bold or evasive answer may draw a second question from the same journalist. */
function followUp(g: GameState, conf: PressConf, qi: number, a: PressAnswer) {
  const s = ps(g), q = conf.questions[qi], j = journalistById(q.jid);
  if (!j || q.follow || conf.questions.filter((x) => x.follow).length >= 2) return;
  const rng = new Rng(saltOf(conf.id + q.topic + a.text));
  const dodge = a.tone === "tertutup" && (j.style === "tajam" || relOf(g, j.id) < 35);
  const key = dodge ? "dodge" : a.fx.follow;
  if (!key || !rng.chance(dodge ? 0.6 : 0.65)) return;
  const f = g.fixtures.find((x) => x.id === conf.fixtureId);
  const raw = FOLLOW[key]?.(pressCtx(g, s, conf.kind, f), q);
  if (!raw) return;
  const nq = toQ(g, s, rng, { ...raw, cat: q.cat ?? "manajer", w: 1 }, j, "");
  conf.questions.splice(qi + 1, 0, { ...nq, follow: true });
}

function finish(g: GameState, conf: PressConf) {
  const s = ps(g);
  conf.status = "done";
  s.absent = 0;
  // one conference rarely changes how the scene sees a manager
  const rep = clamp(Math.round((conf.sum?.rep ?? 0) / 3), -1, 1);
  if (rep) g.manager.reputation = clamp(g.manager.reputation + rep, 0, 100);
  conf.articles = articles(g, conf);
  const hl = conf.questions.map((x) => (x.by ? undefined : x.answers[x.picked!]?.fx.headline)).find(Boolean);
  conf.headline = hl ?? conf.articles[0]?.title ?? conf.title;
  if (hl) socialQuote(g, hl);
  report(g, conf, `Kliping: ${conf.headline}`, conf.articles.map((x) => `${x.outlet}: ${x.title}\n${x.lead}`).join("\n\n") || "Tidak ada media yang mengangkat jawabanmu.");
  close(g, conf);
}

/** Answer whatever is left of the open conference with one rule (tests, scripts). */
export function finishPress(g: GameState, pick: (q: PressQ, i: number) => number) {
  for (let guard = 0; guard < 30; guard++) {
    const c = g.press?.open;
    if (!c) return;
    const i = c.questions.findIndex((q) => q.picked === undefined);
    if (i < 0) return;
    answerPress(g, i, clamp(pick(c.questions[i], i), 0, c.questions[i].answers.length - 1));
  }
}

// ---------------------------------------------------------------- the articles

/** Two or three pieces, written by those in the room: tone, topic and relation decide the slant. */
function articles(g: GameState, conf: PressConf): PressArticle[] {
  const me = g.teams[g.userTeamId];
  const done = conf.questions.filter((q) => q.picked !== undefined && !q.by && q.jid);
  const news = (q: PressQ) => { const a = q.answers[q.picked!]; return (a.fx.headline ? 6 : 0) + (a.fx.stance || a.fx.claim ? 3 : 0) + (a.tone === "tertutup" ? 1.5 : a.tone === "agresif" ? 2.5 : 1) + (q.topic.startsWith("fakta") ? 3 : 0) + Math.abs(q.taste ?? 0); };
  const out: PressArticle[] = [];
  const seen = new Set<string>();
  for (const q of [...done].sort((a, b) => news(b) - news(a))) {
    if (out.length >= (conf.kind === "interview" ? 1 : 3)) break;
    const j = journalistById(q.jid)!;
    if (seen.has(j.id) && !conf.jid) continue;
    seen.add(j.id);
    const a = q.answers[q.picked!], rel = relOf(g, j.id);
    const slant: PressArticle["slant"] = rel >= 62 && (q.taste ?? 0) >= 0 ? 1 : rel < 35 || (q.taste ?? 0) <= -2 ? -1 : 0;
    const quote = a.text.replace(/\.$/, "");
    const about = q.about ?? "timnya";
    const pick = (xs: string[]) => xs[saltOf(conf.id + q.topic) % xs.length];
    const ttl = a.fx.headline ?? (a.tone === "tertutup" ? `Manajer ${me.short} menghindar soal ${about}`
      : slant < 0 ? `Jawaban manajer ${me.short} soal ${about} menyisakan tanda tanya` : quote.length <= 62 ? `Soal ${about}, manajer ${me.short}: "${quote}"` : `Manajer ${me.short} buka suara soal ${about}`);
    const body = `Ditanya soal ${about}, ${g.manager.name} menjawab: "${a.text}"`;
    const tail = slant > 0 ? ` ${pick(["Jawaban yang menunjukkan ia memahami timnya.", "Terus terang, dan ruangan itu menghargainya.", "Tidak banyak manajer yang bicara sejelas itu."])}` : slant < 0 ? (a.tone === "tertutup" ? ` ${pick(["Fans pantas mendapat penjelasan lebih dari itu.", "Pertanyaannya masih menggantung."])}` : ` ${pick(["Tidak semua orang di ruangan itu yakin.", "Kata-kata itu akan diuji di laga berikutnya.", "Beberapa wartawan saling pandang."])}`) : "";
    out.push({ outlet: j.outlet, author: j.name, title: ttl, lead: body + tail, slant });
  }
  const net = out.reduce((x, y) => x + y.slant, 0);
  if (net) { me.fans = Math.max(1000, me.fans + net * 500); if (net <= -2) g.manager.reputation = clamp(g.manager.reputation - 1, 0, 100); }
  return out;
}

// ---------------------------------------------------------------- the assistant, walking out

/** The head coach takes the rest: careful answers, about half the effect, nothing goes on record. */
export function delegatePress(g: GameState) {
  const s = ps(g), conf = s.open;
  if (!conf) return;
  const dep = pressDeputy(g), k = clamp(0.35 + dep.skill / 40, 0.4, 0.85);
  const mine = conf.questions.some((q) => q.picked !== undefined);
  const moves: [Player, number][] = [];
  for (const q of conf.questions) {
    if (q.picked !== undefined || !q.answers.length) continue;
    const order: PressTone[] = dep.skill >= 9 ? ["tenang", "emosional", "tegas", "santai", "tertutup", "agresif"] : ["tenang", "tertutup", "santai", "tegas", "emosional", "agresif"];
    const i = order.map((t) => q.answers.findIndex((a) => a.tone === t && !a.fx.claim && !a.fx.stance && !a.fx.promise)).find((x) => x >= 0) ?? 0;
    const a = q.answers[i];
    q.picked = i; q.by = dep.name;
    const t = (conf.sum?.team ?? 0) < 2 || (a.fx.team ?? 0) < 0 ? spend(conf, "team", (a.fx.team ?? 0) * k * 0.5) : 0;
    if (t) for (const p of squad(g)) moves.push([p, t]);
    const p = q.playerId ? g.players[q.playerId] : undefined;
    if (p?.teamId === g.userTeamId && a.fx.player) moves.push([p, a.fx.player * k]);
    if (q.jid) (s.rel ??= {})[q.jid] = clamp(relOf(g, q.jid) - (conf.jid ? 4 : 1), 0, 100);
  }
  const sum = new Map<Player, number>();
  for (const [p, d] of moves) sum.set(p, (sum.get(p) ?? 0) + d);
  for (const [p, d] of sum) p.morale = clamp(p.morale + Math.round(d), 0, 100);
  if (mine) { finish(g, conf); return; }
  conf.status = "skipped"; conf.by = dep.name;
  s.absent = (s.absent ?? 0) + 1;
  const me = g.teams[g.userTeamId];
  conf.headline = `${dep.name} menggantikan manajer ${me.short} di depan media`;
  if (s.absent % 3 === 0) {
    g.manager.reputation = clamp(g.manager.reputation - 1, 0, 100);
    conf.headline = `Ke mana manajer ${me.short}? Sudah ${s.absent} konferensi tanpa dia`;
    report(g, conf, conf.headline, `Kamu sudah ${s.absent} kali berturut-turut mengirim ${dep.name}. Media mulai menulis soal itu dan reputasimu turun sedikit. Datang sekali saja sudah cukup untuk meredakannya.`);
  } else report(g, conf, conf.headline, `${dep.name} menjawab semua pertanyaan dengan hati-hati. Tidak ada yang jadi berita besar.`);
  close(g, conf);
}

/** Not answering: the deadline passed, another conference took its place, or the manager walked out. */
export function skip(g: GameState, why: "deadline" | "replaced" | "user" = "deadline") {
  const s = ps(g), conf = s.open;
  if (!conf) return;
  if (conf.jid && why !== "user") {                      // an interview that was never taken up lapses
    (s.rel ??= {})[conf.jid] = clamp(relOf(g, conf.jid) - 3, 0, 100);
    conf.status = "skipped"; conf.headline = `${journalistById(conf.jid)?.name ?? "Wartawan"} batal mewawancarai manajer ${g.teams[g.userTeamId].short}`;
    report(g, conf, conf.headline, "Kamu tidak sempat menjawab undangan wawancaranya. Hubungan kalian sedikit mendingin.");
    close(g, conf);
    return;
  }
  if (why !== "user") { delegatePress(g); return; }
  const left = conf.questions.filter((q) => q.picked === undefined);
  for (const q of left) if (q.jid) (s.rel ??= {})[q.jid] = clamp(relOf(g, q.jid) - 4, 0, 100);
  const me = g.teams[g.userTeamId];
  if (left.length) me.fans = Math.max(1000, me.fans - 400 * left.length);
  if (left.length === conf.questions.length) { conf.status = "skipped"; conf.headline = `Manajer ${me.short} menolak bicara`; report(g, conf, conf.headline, "Kamu tidak muncul dan tidak mengirim siapa pun. Wartawan yang datang tidak senang."); close(g, conf); return; }
  finish(g, conf);
}

/** The manager's media style from the tones used most. */
export function mediaStyle(g: GameState) {
  const t = ps(g).tones;
  const total = Object.values(t).reduce((s, x) => s + (x ?? 0), 0);
  if (total < 6) return { label: "Belum terbentuk", total };
  const [top, n] = (Object.entries(t) as [PressTone, number][]).sort((a, b) => b[1] - a[1])[0];
  return { label: n / total >= 0.35 ? PRESS_TONES[top].style : "Fleksibel", total };
}

// ---------------------------------------------------------------- what was said against what happened

const settle = (s: PressState, x: PressFact) => { s.facts = [x, ...(s.facts ?? [])].slice(0, 4); };

function settleStance(g: GameState, st: Stance, ok: boolean, playerId = st.playerId) {
  const s = ps(g), me = g.teams[g.userTeamId];
  s.stances = (s.stances ?? []).filter((x) => x !== st);
  // a starter who starts is no story
  if (!ok || st.kind !== "starter") settle(s, { kind: st.kind, ok, text: st.text, date: st.date, jid: st.jid, playerId, compId: st.compId });
  const p = playerId ? g.players[playerId] : undefined;
  if (ok) { if (st.kind !== "starter") g.manager.reputation = clamp(g.manager.reputation + 1, 0, 100); else if (p) p.morale = clamp(p.morale + 3, 0, 100); return; }
  me.fans = Math.max(1000, me.fans - 1500);
  if (st.kind === "starter" && p?.teamId === me.id) p.morale = clamp(p.morale - 6, 0, 100);
  if (st.kind === "keep") for (const x of squad(g)) x.morale = clamp(x.morale - 2, 0, 100);
  addMsg(g, { from: "Media", kind: "news", subject: "Ucapanmu diungkit media", body: `"${st.text}" Kata-kata itu tidak bertahan lama. ${st.kind === "keep" ? "Pemain lain ikut memperhatikan. " : ""}Siap-siap ditanya di konferensi berikutnya.`, link: "/press" });
}

function judge(g: GameState) {
  const s = ps(g);
  for (const st of [...(s.stances ?? [])]) {
    const p = st.playerId ? g.players[st.playerId] : undefined;
    const came = Object.entries(s.joined ?? {}).find(([id, d]) => d >= st.date && g.players[id]?.teamId === g.userTeamId)?.[0];
    const over = g.date >= st.due;
    if (st.kind === "keep") {
      if (!p) s.stances = s.stances!.filter((x) => x !== st);
      else if (p.teamId !== g.userTeamId || p.transferListed) settleStance(g, st, false);
      else if (over) settleStance(g, st, true);
    } else if (st.kind === "nosign") { if (came) settleStance(g, st, false, came); else if (over) s.stances = s.stances!.filter((x) => x !== st); }
    else if (st.kind === "signing") { if (came) settleStance(g, st, true, came); else if (over) settleStance(g, st, false); }
    else if (st.kind === "title") {
      const c = g.comps.find((x) => x.id === st.compId);
      const pl = c?.placings?.[g.userTeamId];
      if (pl || c?.status === "done") settleStance(g, st, pl === "Juara"); else if (!c || over) s.stances = s.stances!.filter((x) => x !== st);
    } else if (over) s.stances = s.stances!.filter((x) => x !== st);
  }
}

/** After a user match: judge claims and open the post-match conference on the spot. */
export function pressAfterMatch(g: GameState, f: Fixture, won: boolean) {
  const s = ps(g);
  const cl = s.claim;
  if (cl?.fixtureId === f.id) {
    if (won) { g.teams[g.userTeamId].fans += 4000; g.manager.reputation = clamp(g.manager.reputation + 1, 0, 100); }
    else {
      for (const p of squad(g)) p.morale = clamp(p.morale - 3, 0, 100);
      trust(g, -2, "Klaim pra-match gagal");
      addMsg(g, { from: "Media", kind: "news", subject: "Media mengungkit klaim pra-match", body: `"${cl.text}" Kekalahan ini terasa lebih berat setelah kata-kata itu.` });
    }
    settle(s, { kind: "match", ok: won, text: cl.text, date: cl.date ?? g.date, jid: cl.jid, oppId: cl.oppId });
    s.claim = undefined;
  }
  const res = g.reports[f.id];
  if (res) {
    const five = res.lineups[f.home === g.userTeamId ? 0 : 1];
    for (const st of [...(s.stances ?? [])]) if (st.kind === "starter" && st.playerId) {
      const p = g.players[st.playerId];
      if (five.includes(st.playerId)) settleStance(g, st, true);
      else if (p && p.teamId === g.userTeamId && !(p.injuryUntil && p.injuryUntil > g.date)) settleStance(g, st, false);
    }
  }
  // straight into the press room, unless the bracket still has to settle what a defeat means
  if (g.pendingMatch === f.id && (f.group || won || /^(Grand )?Final$/.test(f.round))) postMatch(g, new Rng(saltOf(f.id + g.saveId)), f);
}

const WANT_POST = (f: Fixture) => (/^t2-/.test(f.compId) ? 0.4 : f.group ? 0.7 : 1);
function postMatch(g: GameState, rng: Rng, f: Fixture) {
  const s = ps(g);
  if (s.open?.fixtureId === f.id && s.open.kind === "pre") skip(g, "replaced");
  // a claim that went wrong is always asked about
  if (rng.chance(WANT_POST(f)) || s.facts?.some((x) => x.kind === "match" && !x.ok)) open(g, build(g, rng, "post", { f }));
}

// ---------------------------------------------------------------- the calendar of the press

/** Notice arrivals and departures by comparing the roster with yesterday's. */
function watchSquad(g: GameState) {
  const s = ps(g), me = g.teams[g.userTeamId];
  if (s.teamId !== me.id || !s.roster) {
    // a new job (or an older save): the slate is clean
    s.lastInterview ??= g.date;      // settle in first
    if (s.teamId && s.teamId !== me.id) Object.assign(s, { open: undefined, stances: [], facts: [], claim: undefined, joined: {}, left: [], due: undefined, dodged: {} });
  } else {
    for (const id of me.playerIds) if (!s.roster.includes(id) && g.players[id]) {
      (s.joined ??= {})[id] = g.date;
      const p = g.players[id], rank = squad(g).filter((x) => computeCA(x) > computeCA(p)).length;
      if (!p.loan && (rank < 5 || p.reputation >= 55)) s.due = { kind: "signing", playerId: id, date: g.date };
    }
    for (const id of s.roster) if (!me.playerIds.includes(id) && g.players[id]) {
      const starter = !!s.five?.includes(id);
      s.left = [{ id, date: g.date, starter }, ...(s.left ?? []).filter((x) => x.id !== id)].slice(0, 12);
      if (s.joined) delete s.joined[id];
      if (starter) s.due = { kind: "departure", playerId: id, date: g.date };
    }
  }
  s.teamId = me.id; s.roster = [...me.playerIds]; s.five = [...me.starters];
}

function tidy(g: GameState) {
  const s = ps(g), old = addDays(g.date, -120);
  for (const k of Object.keys(s.asked ?? {})) if (s.asked![k] < old) delete s.asked![k];
  for (const k of Object.keys(s.dodged ?? {})) if (s.dodged![k].date < addDays(g.date, -45)) delete s.dodged![k];
  for (const k of Object.keys(s.joined ?? {})) if (s.joined![k] < old) delete s.joined![k];
  s.left = s.left?.filter((x) => x.date >= addDays(g.date, -400));
  s.facts = s.facts?.filter((x) => x.date >= old);
}

/** Daily: deadlines, statements, and whatever the press wants today. */
export function pressDaily(g: GameState, rng: Rng, justPlayed?: string) {
  const s = ps(g), u = g.userTeamId;
  watchSquad(g);
  if (s.open && g.date >= s.open.deadline) skip(g);
  judge(g);
  if (g.date.endsWith("-01")) tidy(g);
  if (justPlayed && s.log[0]?.fixtureId !== justPlayed && s.open?.fixtureId !== justPlayed) {
    const f = g.fixtures.find((x) => x.id === justPlayed);
    // group matches and wins already had their chance on the day (pressAfterMatch)
    if (f?.result && (/^t2-/.test(f.compId) || (!f.group && f.result.winner !== u))) postMatch(g, rng, f);
  }
  const mine = g.fixtures.filter((f) => !f.result && f.date > g.date && (f.home === u || f.away === u)).sort((a, b) => a.date.localeCompare(b.date));
  const nf = mine[0], away = nf ? daysBetween(g.date, nf.date) : 999;
  if (nf && away === 1) {
    const rest = s.log[0] ? daysBetween(s.log[0].date, g.date) : 9;
    const final = /Final$/.test(nf.round) || (/^(masters|champions)/.test(nf.compId) && !nf.group);
    // brackets play every other day: only the big ones get a conference on both sides of every match
    if ((final || rng.chance(rest < 2 ? 0.25 : nf.group ? 0.55 : 0.9)) && s.open?.fixtureId !== nf.id) open(g, build(g, rng, "pre", { f: nf }));
    return;
  }
  if (s.open) {
    if (!s.open.reminded && s.open.jid && addDays(g.date, 1) >= s.open.deadline) {
      s.open.reminded = true;
      addMsg(g, { from: "Humas klub", kind: "news", important: true, subject: `Besok batas akhir: ${s.open.title}`, body: "Setelah besok tawaran wawancara ini hangus.", link: "/press" });
    }
    return;
  }
  const quiet = s.log[0] ? daysBetween(s.log[0].date, g.date) : 99;
  const season = g.season, m = g.date.slice(5);
  if (s.due) {
    const d = s.due, p = g.players[d.playerId];
    s.due = undefined;
    if (p && daysBetween(d.date, g.date) <= 7 && (d.kind === "signing") === (p.teamId === u)) { open(g, build(g, rng, d.kind, { subject: p })); return; }
  }
  if (s.opened !== season && ((away <= 9 && m < "11-01") || (m >= "01-08" && m < "11-01"))) {
    s.opened = season;
    if (m < "04-01") { open(g, build(g, rng, "season")); return; }
  }
  if (s.reviewed !== season && m >= "10-25" && m < "12-01" && away > 20) { s.reviewed = season; open(g, build(g, rng, "review")); return; }
  if (g.owner.trust < 25 && !isFounder(g) && quiet >= 4 && (!s.lastCrisis || daysBetween(s.lastCrisis, g.date) >= 60)) { s.lastCrisis = g.date; open(g, build(g, rng, "crisis")); return; }
  // quiet stretch: somebody asks for an interview, sooner if they like the manager
  if (away >= 4 && quiet >= 6 && (!s.lastInterview || daysBetween(s.lastInterview, g.date) >= 16) && rng.chance(0.12)) {
    const keen = pressRoom(g).filter((x) => relOf(g, x.id) >= 30).map((x) => [x, relOf(g, x.id)] as [Journalist, number]);
    if (keen.length) { s.lastInterview = g.date; open(g, build(g, rng, "interview", { jid: rng.weighted(keen).id })); }
  }
}

