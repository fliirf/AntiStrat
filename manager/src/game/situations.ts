// Everyday situations at the club: a tired player asks for days off, two starters argue after a
// scrim, a sponsor wants an extra shoot. Each one comes from the real state of the squad, offers
// two or three answers, and changes real numbers.
import { MAP_NAMES, MAP_POOL } from "./data/agents";
import { bond, daily, focusMap, isOut, isYoung, log, me, onLeave, opsScale, squad } from "./daily";
import { booking } from "./scrims";
import { addDays } from "./dates";
import { fansEvent } from "./board";
import { ledger } from "./inbox";
import { money } from "./format";
import { promiseOptions, makePromise } from "./promises";
import { computeCA } from "./player";
import { clamp, type Rng } from "./rng";
import { activeDeals } from "./sponsors";
import { dutyStaff } from "./delegate";
import { isImport } from "./subregions";
import { pairKey } from "./world";
import type { WorkOption } from "./agenda";
import type { AttrKey, GameState, Player } from "./types";

export interface Scene { title: string; body: string; options: WorkOption[]; rec: number; why: string; d: Record<string, string | number>; by?: string }
interface Template { key: string; weight: number; make: (g: GameState, rng: Rng) => Scene | null; apply: (g: GameState, rng: Rng, d: Scene["d"], i: number) => string }

const mor = (p: Player | undefined, x: number) => { if (p) p.morale = clamp(p.morale + x, 0, 100); };
const fat = (p: Player | undefined, x: number) => { if (p) p.fatigue = clamp(p.fatigue + x, 0, 100); };
const str = (p: Player | undefined, x: number) => { if (p) p.stress = clamp((p.stress ?? 20) + x, 0, 100); };
const att = (p: Player | undefined, k: AttrKey, x: number) => { if (p && computeCA(p) < p.pa) p.attrs[k] = clamp(p.attrs[k] + x, 1, 20); };
const P = (g: GameState, d: Scene["d"], k = "p") => g.players[String(d[k])];
const leave = (g: GameState, id: string, days: number) => { daily(g).rest[id] = addDays(g.date, days - 1); };
const pay = (g: GameState, usd: number, note: string) => { me(g).balance -= usd; ledger(g, "Kegiatan tim", -usd, note); };
const scale = (g: GameState, usd: number) => Math.max(200, Math.round((usd * opsScale(me(g))) / 100) * 100);
const here = (g: GameState) => squad(g).filter((p) => !isOut(g, p) && !onLeave(g, p) && !(p.visaUntil && p.visaUntil > g.date));
const starters = (g: GameState) => here(g).filter((p) => me(g).starters.includes(p.id));

export const TEMPLATES: Template[] = [
  {
    key: "libur", weight: 3,
    make: (g) => {
      const p = here(g).filter((x) => x.fatigue > 48 || (x.stress ?? 20) > 50).sort((a, b) => b.fatigue + (b.stress ?? 20) - a.fatigue - (a.stress ?? 20))[0];
      if (!p) return null;
      const hard = p.fatigue > 65 || (p.stress ?? 20) > 65;
      return { title: `${p.handle} minta libur`, body: `"Coach, badan sama kepala gue lagi berat. Boleh nggak latihan dulu beberapa hari?" Kelelahan ${Math.round(p.fatigue)}, beban mental ${Math.round(p.stress ?? 20)}.`,
        options: [{ label: "Kasih 3 hari", help: "Pulih banyak, tapi absen dari 3 hari latihan. Morale naik." }, { label: "Kasih 1 hari", help: "Pulih sedikit, latihan cuma hilang sehari." }, { label: "Tolak, latihan jalan terus", help: "Tidak ada sesi yang hilang. Morale turun dan beban mental naik." }],
        rec: hard ? 0 : 1, why: hard ? "Kondisinya sudah dekat ke cedera atau burnout." : "Dia cuma butuh napas sebentar.", d: { p: p.id } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 2) { mor(p, -6); str(p, 7); return `${p.handle} tetap latihan, tapi kelihatan kesal.`; }
      const n = i === 0 ? 3 : 1; leave(g, p.id, n); mor(p, i === 0 ? 4 : 2); str(p, i === 0 ? -8 : -3); fat(p, i === 0 ? -6 : -3);
      return `${p.handle} libur ${n} hari dan berterima kasih.`;
    },
  },
  {
    key: "ribut", weight: 3,
    make: (g, rng) => {
      const ps = starters(g); const pairs: [Player, Player, number][] = [];
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const w = Math.max(0, 60 - (g.chemistry[pairKey(ps[i].id, ps[j].id)] ?? 30)) + Math.max(0, 11 - Math.min(ps[i].hidden.temperamen, ps[j].hidden.temperamen)) * 5;
        if (w > 15) pairs.push([ps[i], ps[j], w]);
      }
      if (!pairs.length) return null;
      const [x, y] = rng.weighted(pairs.map((q) => [q, q[2]] as [typeof q, number]));
      const [a, b] = x.hidden.temperamen <= y.hidden.temperamen ? [x, y] : [y, x];
      return { title: `${a.handle} dan ${b.handle} ribut`, body: `Setelah latihan, ${a.handle} menyalahkan ${b.handle} soal trade yang telat. Suasana ruang latihan jadi dingin.`,
        options: [{ label: "Dudukkan berdua", help: "Mediasi satu sesi. Chemistry mereka naik, keduanya sedikit lelah." }, { label: `Tegur ${a.handle}`, help: `${a.handle} yang mulai. ${b.handle} merasa dibela, ${a.handle} morale turun.` }, { label: "Biarkan reda sendiri", help: "Tidak makan waktu, tapi chemistry mereka turun." }],
        rec: 0, why: "Chemistry pasangan starter terasa langsung di match.", d: { a: a.id, b: b.id } };
    },
    apply: (g, _r, d, i) => {
      const a = P(g, d, "a"), b = P(g, d, "b"); if (!a || !b) return "Pemain sudah tidak di tim.";
      if (i === 0) { bond(g, a, b, 5); fat(a, 2); fat(b, 2); return `${a.handle} dan ${b.handle} sudah baikan. Chemistry mereka naik.`; }
      if (i === 1) { mor(a, a.hidden.temperamen <= 7 ? -8 : -4); mor(b, 4); a.hidden.profesionalisme = clamp(a.hidden.profesionalisme + 0.2, 1, 20); return `${a.handle} menerima teguran. ${b.handle} merasa didukung.`; }
      bond(g, a, b, -6); mor(a, -1); mor(b, -2); return "Tidak ada yang minta maaf. Chemistry mereka turun.";
    },
  },
  {
    key: "begadang", weight: 2,
    make: (g, rng) => {
      const c = here(g).filter((p) => p.hidden.profesionalisme <= 11);
      if (!c.length) return null;
      const p = rng.pick(c);
      return { title: `${p.handle} streaming sampai jam 3 pagi`, body: `${p.handle} datang telat ke latihan pagi. Chat streaming-nya ramai semalam, matanya masih merah.`,
        options: [{ label: "Sepakati jam malam", help: "Streaming selesai jam 11 malam. Profesionalisme naik sedikit, morale turun tipis." }, { label: "Denda dan peringatan", help: "Profesionalisme naik lebih banyak, morale turun banyak." }, { label: "Biarkan", help: "Fans senang dan bertambah, tapi kelelahan naik." }],
        rec: 0, why: "Kebiasaan yang rapi mempercepat perkembangan tanpa bikin ribut.", d: { p: p.id } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { p.hidden.profesionalisme = clamp(p.hidden.profesionalisme + 0.4, 1, 20); mor(p, -2); return `${p.handle} setuju dengan jam malam.`; }
      if (i === 1) { p.hidden.profesionalisme = clamp(p.hidden.profesionalisme + 0.8, 1, 20); mor(p, -9); str(p, 4); return `${p.handle} didenda. Pesannya sampai ke satu tim.`; }
      fat(p, 6); me(g).fans += Math.round(1500 * opsScale(me(g))); return `Klip ${p.handle} ramai di media sosial. Fans naik, tapi ia kurang tidur.`;
    },
  },
  {
    key: "ekstra", weight: 2,
    make: (g, rng) => {
      const c = here(g).filter((p) => p.hidden.profesionalisme >= 13 && p.fatigue < 55 && isYoung(g, p));
      if (!c.length) return null;
      const p = rng.pick(c), low = (["aim", "utility", "positioning", "spray", "timing"] as AttrKey[]).sort((a, b) => p.attrs[a] - p.attrs[b])[0];
      const coach = dutyStaff(g, "latihan");
      return { title: `${p.handle} mau latihan tambahan`, body: `${p.handle} minta sesi ekstra setelah latihan tim buat menutup kelemahannya.`,
        options: [{ label: coach ? `Temani ${coach.name}` : "Kasih menu khusus", help: "Atribut terlemahnya naik paling banyak, kelelahan naik." }, { label: "Boleh, tapi sendiri", help: "Atribut naik sedikit, kelelahan naik sedikit." }, { label: "Suruh istirahat", help: "Kebugaran terjaga, morale turun tipis." }],
        rec: p.fatigue < 40 ? 0 : 1, why: p.fatigue < 40 ? "Badannya masih segar dan umurnya pas buat berkembang." : "Kebugarannya perlu dijaga.", d: { p: p.id, k: low } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      const k = String(d.k) as AttrKey;
      if (i === 2) { mor(p, -2); fat(p, -4); return `${p.handle} pulang lebih awal.`; }
      att(p, k, i === 0 ? 0.15 : 0.07); fat(p, i === 0 ? 7 : 4); mor(p, i === 0 ? 4 : 2);
      return `${p.handle} pulang paling akhir hari ini, dan ada hasilnya.`;
    },
  },
  {
    key: "cadangan", weight: 2,
    make: (g, rng) => {
      const c = here(g).filter((p) => !me(g).starters.includes(p.id));
      if (!c.length) return null;
      const p = rng.pick(c), can = promiseOptions(g, p).includes("minutes");
      return { title: `${p.handle} minta kesempatan`, body: `"Gue latihan sama kerasnya sama yang lain. Kapan gue main?"`,
        options: [{ label: "Turunkan di scrim minggu ini", help: "Tujuan scrim jadi uji cadangan. Dia dapat pengalaman, starter kurang latihan bareng." }, ...(can ? [{ label: "Janjikan menit bermain", help: "Morale naik banyak, tapi janji ini harus ditepati dalam 45 hari." }] : []), { label: "Jelaskan posisinya", help: "Jujur soal persaingan. Morale turun sedikit." }],
        rec: 0, why: "Scrim tempat paling aman buat menilai cadangan.", d: { p: p.id, can: can ? 1 : 0 } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { booking(g).goal = "cadangan"; mor(p, 5); return `${p.handle} ikut scrim minggu ini.`; }
      if (i === 1 && d.can) { makePromise(g, p.id, "minutes"); return `${p.handle} pegang janjimu.`; }
      mor(p, p.hidden.ambisi > 14 ? -5 : -2); return `${p.handle} paham, walau kecewa.`;
    },
  },
  {
    key: "komposisi", weight: 2,
    make: (g) => {
      const s = dutyStaff(g, "scrim"), t = me(g);
      const m = [...(MAP_POOL as readonly string[])].sort((a, b) => (t.tactics.familiarity[a] ?? 50) - (t.tactics.familiarity[b] ?? 50))[0];
      if (!s || (t.tactics.familiarity[m] ?? 50) > 62) return null;
      return { title: `${s.name} punya ide untuk ${MAP_NAMES[m]}`, body: `${MAP_NAMES[m]} map terlemah kita (familiaritas ${Math.round(t.tactics.familiarity[m] ?? 50)}). ${s.name} mau menulis ulang strateginya dan mencobanya di scrim.`, by: s.id,
        options: [{ label: "Kerjakan", help: `Playbook dan scrim minggu ini fokus ke ${MAP_NAMES[m]}. Map itu langsung naik 5, map lain turun sedikit.` }, { label: "Cukup di playbook", help: `Familiaritas ${MAP_NAMES[m]} naik 2 tanpa mengubah scrim.` }, { label: "Belum perlu", help: "Fokus tetap ke map andalan." }],
        rec: 0, why: "Lawan akan memilih map ini selama kita lemah di situ.", d: { m } };
    },
    apply: (g, _r, d, i) => {
      const t = me(g), m = String(d.m), f = t.tactics.familiarity;
      if (i === 2) return "Rencana disimpan dulu.";
      f[m] = clamp((f[m] ?? 50) + (i === 0 ? 5 : 2), 0, 100);
      if (i === 0) { for (const x of Object.keys(f)) if (x !== m) f[x] = clamp(f[x] - 0.6, 0, 100); booking(g).map = m; focusMap(g, m); return `Minggu ini tim menggarap ${MAP_NAMES[m]}.`; }
      return `Catatan baru ${MAP_NAMES[m]} masuk playbook.`;
    },
  },
  {
    key: "bahasa", weight: 1.5,
    make: (g) => {
      const ps = starters(g);
      for (const p of ps) {
        const o = ps.filter((q) => q !== p && !q.languages.some((l) => p.languages.includes(l)));
        if (o.length < 2) continue;
        const main = ps.flatMap((q) => (q === p ? [] : q.languages)).sort((a, b, ) => ps.filter((q) => q.languages.includes(b)).length - ps.filter((q) => q.languages.includes(a)).length)[0];
        const cost = scale(g, 4000);
        return { title: `${p.handle} sering telat paham callout`, body: `${p.handle} tidak punya bahasa yang sama dengan ${o.map((x) => x.handle).join(" dan ")}. Chemistry naik jauh lebih lambat karena itu.`,
          options: [{ label: `Kursus bahasa (${money(cost)})`, help: "Dia belajar bahasa tim. Chemistry naik normal mulai sekarang." }, { label: "Pakai callout sederhana", help: "Chemistry dengan rekan setim naik sedikit, gratis." }, { label: "Biarkan", help: "Tidak ada perubahan." }],
          rec: 0, why: "Biayanya sekali, efeknya sampai kontraknya habis.", d: { p: p.id, l: main ?? "en", cost } };
      }
      return null;
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { pay(g, Number(d.cost), `Kursus bahasa ${p.handle}`); if (!p.languages.includes(String(d.l))) p.languages.push(String(d.l)); mor(p, 3); return `${p.handle} mulai kursus dan sudah bisa callout dasar.`; }
      if (i === 1) { for (const q of starters(g)) if (q !== p) bond(g, p, q, 2); return "Tim sepakat pakai daftar callout pendek."; }
      return "Tim jalan seperti biasa.";
    },
  },
  {
    key: "kangen", weight: 1.5,
    make: (g, rng) => {
      const c = here(g).filter((p) => isImport(g, p, me(g)) && p.hidden.adaptabilitas <= 12);
      if (!c.length) return null;
      const p = rng.pick(c), cost = scale(g, 3000);
      return { title: `${p.handle} kangen rumah`, body: `${p.handle} jauh dari keluarga dan belakangan lebih banyak diam di kamar.`,
        options: [{ label: `Tiket pulang 4 hari (${money(cost)})`, help: "Absen latihan 4 hari. Morale naik banyak, beban mental turun." }, { label: "Ajak makan bareng tim", help: "Morale naik sedikit, chemistry naik sedikit." }, { label: "Kasih waktu", help: "Berharap membaik sendiri. Morale turun." }],
        rec: p.morale < 50 ? 0 : 1, why: p.morale < 50 ? "Morale-nya sudah rendah, perlu solusi yang nyata." : "Belum parah, kebersamaan tim sudah cukup.", d: { p: p.id, cost } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { pay(g, Number(d.cost), `Tiket pulang ${p.handle}`); leave(g, p.id, 4); mor(p, 12); str(p, -15); return `${p.handle} pulang sebentar dan sangat berterima kasih.`; }
      if (i === 1) { mor(p, 4); for (const q of starters(g)) if (q !== p) bond(g, p, q, 1.5); return `Makan malam ramai. ${p.handle} kelihatan lebih santai.`; }
      mor(p, -5); return `${p.handle} masih murung.`;
    },
  },
  {
    key: "bonding", weight: 2,
    make: (g) => {
      const cost = scale(g, 2500);
      return { title: "Kapten usul kegiatan bareng", body: "Pemain ingin sehari lepas dari layar bersama-sama.",
        options: [{ label: `Jalan seharian (${money(cost)})`, help: "Chemistry semua pasangan naik, beban mental turun. Kelelahan sedikit naik." }, { label: "Turnamen kecil di markas", help: "Gratis. Chemistry naik sedikit." }, { label: "Fokus latihan saja", help: "Morale tim turun tipis." }],
        rec: 0, why: "Chemistry butuh waktu di luar game juga.", d: { cost } };
    },
    apply: (g, _r, d, i) => {
      const ps = here(g);
      if (i === 2) { for (const p of ps) mor(p, -2); return "Rencana dibatalkan."; }
      const x = i === 0 ? 2.5 : 1;
      if (i === 0) pay(g, Number(d.cost), "Kegiatan bersama tim");
      for (let a = 0; a < ps.length; a++) { for (let b = a + 1; b < ps.length; b++) bond(g, ps[a], ps[b], x); mor(ps[a], x); str(ps[a], i === 0 ? -6 : -2); if (i === 0) fat(ps[a], 2); }
      return i === 0 ? "Hari yang menyenangkan. Tim pulang lebih kompak." : "Pemain tertawa seharian di markas.";
    },
  },
  {
    key: "sponsor", weight: 2,
    make: (g, rng) => {
      const ds = activeDeals(g);
      if (!ds.length) return null;
      const s = rng.pick(ds), usd = Math.max(1000, Math.round((s.yearly * 0.03) / 500) * 500);
      return { title: `${s.brand} minta syuting tambahan`, body: `${s.brand} butuh tim untuk syuting sehari penuh dan menawarkan bayaran ekstra ${money(usd)}.`,
        options: [{ label: `Terima (+${money(usd)})`, help: "Uang masuk, sponsor senang. Semua starter lebih lelah dan tertekan." }, { label: "Kirim dua pemain saja", help: "Setengah bayaran, cuma dua pemain yang capek." }, { label: "Tolak", help: "Pemain tetap fokus. Kepuasan sponsor turun." }],
        rec: me(g).balance < 50000 ? 0 : 1, why: me(g).balance < 50000 ? "Kas lagi tipis." : "Uangnya lumayan tanpa mengorbankan satu tim.", d: { id: s.id, usd } };
    },
    apply: (g, _r, d, i) => {
      const s = activeDeals(g).find((x) => x.id === d.id); if (!s) return "Kontraknya sudah selesai.";
      if (i === 2) { s.satisfaction = clamp(s.satisfaction - 6, 0, 100); return `${s.brand} kecewa, tapi menerima alasannya.`; }
      const usd = Math.round(Number(d.usd) * (i === 0 ? 1 : 0.5));
      me(g).balance += usd; ledger(g, "Sponsor", usd, `Syuting tambahan ${s.brand}`);
      s.satisfaction = clamp(s.satisfaction + (i === 0 ? 8 : 3), 0, 100);
      for (const p of [...starters(g)].sort((a, b) => b.reputation - a.reputation).slice(0, i === 0 ? 5 : 2)) { fat(p, 5); str(p, 4); }
      return `Syuting selesai, ${money(usd)} masuk kas.`;
    },
  },
  {
    key: "malas", weight: 3,
    make: (g) => {
      const r = daily(g).lastRate;
      const p = here(g).filter((x) => (r[x.id] ?? 7) < 6.1).sort((a, b) => r[a.id] - r[b.id])[0];
      if (!p) return null;
      return { title: `Latihan ${p.handle} jelek minggu lalu`, body: `Nilai latihannya cuma ${r[p.id].toFixed(1)}, paling rendah di tim.${p.fatigue > 55 ? " Badannya kelihatan capek." : p.morale < 50 ? " Dia kelihatan tidak bahagia." : ""}`,
        options: [{ label: "Ngobrol empat mata", help: "Cari tahu masalahnya. Morale naik, beban mental turun." }, { label: "Tegur di depan tim", help: "Pemain profesional terpacu, pemain sensitif makin turun." }, { label: "Ringankan bebannya", help: "Beban latihan jadi ringan sampai kamu ubah lagi." }],
        rec: p.fatigue > 55 ? 2 : 0, why: p.fatigue > 55 ? "Masalahnya kelelahan, bukan sikap." : "Penyebabnya perlu jelas dulu sebelum menghukum.", d: { p: p.id } };
    },
    apply: (g, _r, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { mor(p, 6); str(p, -6); return `${p.handle} lega sudah didengar.`; }
      if (i === 1) { const ok = p.hidden.temperamen >= 11; mor(p, ok ? 1 : -9); if (ok) p.hidden.profesionalisme = clamp(p.hidden.profesionalisme + 0.4, 1, 20); return ok ? `${p.handle} terima teguran dan langsung berubah.` : `${p.handle} merasa dipermalukan.`; }
      p.load = "ringan"; mor(p, 1); return `Beban ${p.handle} sekarang ringan.`;
    },
  },
  {
    key: "fans", weight: 1.5,
    make: (g) => {
      const cost = scale(g, 3000);
      return { title: "Komunitas fans mengundang tim", body: "Fans lokal mengadakan nonton bareng dan berharap pemain datang.",
        options: [{ label: "Datang semua", help: "Fans naik banyak. Pemain lebih lelah." }, { label: `Kirim merch (${money(cost)})`, help: "Fans naik sedikit, pemain tetap istirahat." }, { label: "Titip salam saja", help: "Suasana hati fans turun tipis." }],
        rec: starters(g).some((p) => p.fatigue > 55) ? 1 : 0, why: "Fans yang senang belanja merch lebih banyak.", d: { cost } };
    },
    apply: (g, _r, d, i) => {
      if (i === 2) { fansEvent(g, -2, "Fans kecewa tim tidak datang ke acara komunitas"); return "Fans maklum, walau agak kecewa."; }
      if (i === 1) pay(g, Number(d.cost), "Merch untuk komunitas fans");
      fansEvent(g, i === 0 ? 6 : 3, i === 0 ? "Tim hadir di acara komunitas fans" : "Klub mengirim merch untuk komunitas fans");
      me(g).fans += Math.round((i === 0 ? 3000 : 1200) * opsScale(me(g)));
      if (i === 0) for (const p of here(g)) { fat(p, 4); mor(p, 1.5); }
      return i === 0 ? "Acaranya penuh, antrean foto sampai malam." : "Paket merch habis dalam sejam.";
    },
  },
  {
    key: "sakit", weight: 1.2,
    make: (g, rng) => {
      const c = here(g); if (!c.length) return null;
      const p = rng.pick(c);
      return { title: `${p.handle} demam`, body: `${p.handle} datang dengan demam ringan tapi memaksa ingin latihan.`,
        options: [{ label: "Istirahat 3 hari", help: "Absen 3 hari, pulih total." }, { label: "Latihan ringan dari rumah", help: "Absen 1 hari, kelelahan naik sedikit." }, { label: "Biarkan latihan", help: "Kelelahan naik banyak dan bisa menular ke rekan." }],
        rec: 0, why: "Kalau menular, satu tim yang rugi.", d: { p: p.id } };
    },
    apply: (g, rng, d, i) => {
      const p = P(g, d); if (!p) return "Pemain sudah tidak di tim.";
      if (i === 0) { leave(g, p.id, 3); mor(p, 1); return `${p.handle} istirahat di rumah.`; }
      if (i === 1) { leave(g, p.id, 1); fat(p, 5); return `${p.handle} ikut VOD dari rumah.`; }
      fat(p, 14);
      const o = here(g).filter((x) => x !== p);
      if (o.length && rng.chance(0.5)) { const q = rng.pick(o); fat(q, 12); return `${q.handle} ketularan. Dua pemain sekarang lemas.`; }
      return `${p.handle} bertahan, tapi habis tenaga.`;
    },
  },
];

/** Something for today, or nothing. Recently used situations wait their turn. */
export function nextScene(g: GameState, rng: Rng): (Scene & { key: string }) | null {
  const d = daily(g);
  const list = TEMPLATES.filter((t) => !d.recent.includes(t.key));
  for (let i = 0; i < 6 && list.length; i++) {
    const t = rng.weighted(list.map((x) => [x, x.weight] as [Template, number]));
    const s = t.make(g, rng);
    if (s) { d.recent.unshift(t.key); d.recent.length = Math.min(d.recent.length, 6); d.lastEvent = g.date; return { ...s, key: t.key }; }
    list.splice(list.indexOf(t), 1);
  }
  return null;
}

export function applyScene(g: GameState, rng: Rng, key: string, d: Scene["d"], i: number): string {
  const text = TEMPLATES.find((t) => t.key === key)?.apply(g, rng, d, i) ?? "Selesai.";
  log(g, text);
  return text;
}
