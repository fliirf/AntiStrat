// Sponsorship (GDD "Keuangan, sponsor, dan owner"). The user's club gets concrete offers with a yearly
// value, a results target with a bonus, and weekly obligation hours (streams, shoots, brand events)
// that cost training attention and add fatigue. Sponsors track satisfaction from results and targets
// and walk away when it collapses. AI clubs keep the simple reputation-based sponsor flow.
import { addDays } from "./dates";
import { addMsg, ledger, newId } from "./inbox";
import { FIN } from "./finance";
import { money } from "./format";
import { Rng, clamp } from "./rng";
import type { GameState, SponsorDeal } from "./types";

const BRANDS: [string, string][] = [
  ["Voltmesh", "Periferal gaming"], ["Kinetik Energy", "Minuman energi"], ["Nusalink", "Telekomunikasi"], ["Arcform", "Kursi gaming"],
  ["Pixelfold", "Monitor"], ["Gridline Apparel", "Fashion"], ["Northwind Bank", "Perbankan"], ["Sora Noodles", "Makanan"],
  ["Haloframe", "Laptop"], ["Quanta Pay", "Dompet digital"], ["Ridgeback Motors", "Otomotif"], ["Lumen Audio", "Headset"],
  ["Tidepool", "Platform streaming"], ["Brightmart", "E-commerce"],
];

const TARGETS: { key: SponsorDeal["target"]["key"]; label: string; mul: number }[] = [
  { key: "none", label: "Tanpa target prestasi", mul: 0.85 },
  { key: "playoff", label: "Lolos playoff minimal satu Stage", mul: 1 },
  { key: "masters", label: "Tampil di minimal satu Masters", mul: 1.25 },
  { key: "champions", label: "Tampil di Champions", mul: 1.5 },
];

export const MAX_DEALS = 4;
export const deals = (g: GameState) => (g.sponsors ??= []);
export const activeDeals = (g: GameState) => deals(g).filter((d) => d.status === "aktif");
export const sponsorHours = (g: GameState) => activeDeals(g).reduce((s, d) => s + d.hours, 0);
export const pendingOffers = (g: GameState) => g.inbox.filter((m) => m.action?.type === "sponsorOffer" && !m.resolved);

/** Small local sponsors every club has, plus the user's signed deals. Yearly USD. */
export function userSponsorYearly(g: GameState) {
  const t = g.teams[g.userTeamId];
  return t.reputation * FIN.sponsorPerRep * 0.25 + activeDeals(g).reduce((s, d) => s + d.yearly, 0);
}

function makeOffer(g: GameState, rng: Rng, brand?: [string, string], bump = 1): SponsorDeal {
  const t = g.teams[g.userTeamId];
  const used = new Set(deals(g).filter((d) => d.status === "aktif").map((d) => d.brand));
  const [name, cat] = brand ?? rng.pick(BRANDS.filter(([b]) => !used.has(b)));
  // stronger clubs get offered tougher targets
  const tgt = rng.weighted(TARGETS.map((x, i) => [x, i === 0 ? 3 : i === 1 ? 4 : i === 2 ? 1 + t.reputation / 2500 : t.reputation / 3000] as [typeof x, number]));
  const hours = rng.int(1, 6);
  const yearly = Math.round((t.reputation * FIN.sponsorPerRep * rng.range(0.12, 0.25) * tgt.mul * (1 + 0.06 * hours) * bump) / 5000) * 5000;
  const years = rng.int(1, 2);
  return {
    id: newId(g, "sp"), brand: name, category: cat, yearly, start: g.date, end: `${g.season + years - 1}-10-30`,
    target: { key: tgt.key, label: tgt.label, bonus: tgt.key === "none" ? 0 : Math.round(yearly * 0.35 / 5000) * 5000 },
    hours, satisfaction: 65, status: "aktif",
  };
}

function sendOffer(g: GameState, d: SponsorDeal, renewal = false) {
  addMsg(g, {
    from: d.brand, kind: "finance", important: true,
    subject: renewal ? `${d.brand} ingin memperpanjang kerja sama` : `Tawaran sponsor dari ${d.brand}`,
    body: `${d.category}. Nilai ${money(d.yearly)} per tahun sampai ${d.end}.\n` +
      `Target: ${d.target.label}${d.target.bonus ? ` (bonus ${money(d.target.bonus)}, gagal = sponsor kecewa)` : ""}.\n` +
      `Kewajiban: ${d.hours} jam per minggu untuk stream, konten, dan acara brand. Ini mengurangi fokus latihan dan menambah kelelahan pemain.`,
    action: { type: "sponsorOffer", sponsor: d }, link: "/finances",
  });
}

export function resolveSponsor(g: GameState, msgId: string, accept: boolean) {
  const m = g.inbox.find((x) => x.id === msgId);
  if (!m?.action?.sponsor || m.resolved) return;
  if (!accept) { m.resolved = "Kamu menolak tawaran ini."; return; }
  if (activeDeals(g).length >= MAX_DEALS) { m.resolved = `Maksimal ${MAX_DEALS} sponsor aktif. Tawaran tidak bisa diterima.`; return; }
  const d = { ...m.action.sponsor, start: g.date };
  const old = activeDeals(g).find((x) => x.brand === d.brand);
  if (old) old.status = "selesai";
  deals(g).push(d);
  m.resolved = `Kontrak ditandatangani. ${money(d.yearly)} per tahun.`;
  addMsg(g, { from: "Manajemen", kind: "finance", subject: `${d.brand} resmi jadi sponsor`, body: `Kewajiban total sekarang ${sponsorHours(g)} jam per minggu.`, link: "/finances" });
}

const seasonReached = (g: GameState, key: SponsorDeal["target"]["key"]) => {
  const u = g.userTeamId;
  if (key === "none") return true;
  if (key === "playoff") return g.fixtures.some((f) => f.round.startsWith("Semifinal") && g.comps.find((c) => c.id === f.compId)?.kind === "league" && (f.home === u || f.away === u));
  return g.comps.some((c) => c.id.startsWith(key) && c.qualified?.includes(u));
};

/** Monthly: new offers, personal sponsors for stars, sponsors walking away. */
export function sponsorsMonthly(g: GameState, rng: Rng) {
  const t = g.teams[g.userTeamId];
  if (activeDeals(g).length + pendingOffers(g).length < MAX_DEALS + 1 && rng.chance(0.3 + t.reputation / 25000)) sendOffer(g, makeOffer(g, rng));
  for (const m of pendingOffers(g)) if (addDays(m.date, 21) <= g.date) m.resolved = "Tawaran kedaluwarsa.";
  for (const d of activeDeals(g)) {
    if (d.satisfaction < 25) {
      d.status = "diputus";
      addMsg(g, { from: d.brand, kind: "finance", important: true, subject: `${d.brand} memutus kontrak sponsor`, body: "Hasil tim dan eksposur tidak sesuai harapan mereka. Pemasukan sponsor ini berhenti mulai bulan depan.", link: "/finances" });
      g.owner.trust = clamp(g.owner.trust - 3, 0, 100);
    }
  }
  for (const id of t.starters) {
    const p = g.players[id];
    if (p && !p.personalSponsor && p.reputation >= 55 && rng.chance(0.06)) {
      const [b] = rng.pick(BRANDS);
      p.personalSponsor = b;
      p.morale = clamp(p.morale + 6, 0, 100);
      t.fans += 4000;
      addMsg(g, { from: "Media", kind: "news", subject: `${p.handle} dapat sponsor personal dari ${b}`, body: `Popularitas ${p.handle} menarik brand. Morale naik, fans tim bertambah.`, link: `/player/${p.id}` });
    }
  }
}

export function sponsorAfterMatch(g: GameState, won: boolean) {
  for (const d of activeDeals(g)) d.satisfaction = clamp(d.satisfaction + (won ? 1.5 : -1.5), 0, 100);
}

/** Season end (before the calendar resets): targets, bonuses, expiries and renewals. */
export function sponsorsSeasonEnd(g: GameState, rng: Rng) {
  const t = g.teams[g.userTeamId];
  for (const d of activeDeals(g)) {
    if (d.target.key !== "none") {
      if (seasonReached(g, d.target.key)) {
        t.balance += d.target.bonus;
        ledger(g, "Bonus sponsor", d.target.bonus, `${d.brand}: ${d.target.label}`);
        d.satisfaction = clamp(d.satisfaction + 15, 0, 100);
      } else d.satisfaction = clamp(d.satisfaction - 30, 0, 100);
    }
    if (d.end <= `${g.season}-10-31`) {
      d.status = "selesai";
      if (d.satisfaction >= 55) sendOffer(g, makeOffer(g, rng, [d.brand, d.category], 1.1), true);
      else addMsg(g, { from: d.brand, kind: "finance", subject: `Kontrak ${d.brand} berakhir`, body: "Mereka tidak memperpanjang.", link: "/finances" });
    }
  }
}

export function sponsorsWelcome(g: GameState, rng: Rng) {
  for (let i = 0; i < 2; i++) sendOffer(g, makeOffer(g, rng));
}
