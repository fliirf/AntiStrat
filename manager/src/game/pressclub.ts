// Questions that are not about one match: transfers, contracts, the squad, the club, the manager and
// the wider scene. They fill season openings, presentations, crisis talks and one-on-one interviews,
// and a few of them also slip into match conferences. FOLLOW holds the follow-ups an answer can draw.
import { addDays, ageOn, daysBetween, fmtShort } from "./dates";
import { academyPlayers } from "./academy";
import { isFounder } from "./career";
import { captainOf, iglOf } from "./leadership";
import { mapName, recentForm, type PressCtx } from "./pressctx";
import { A, type PressFact, type PressKind, type PressQ, type RawQ } from "./presstypes";
import type { Player } from "./types";

type Gen = (c: PressCtx) => RawQ | null;
const isMatch = (k: PressKind) => k === "pre" || k === "post";
/** Weight: `m` in match conferences, `o` elsewhere. Zero means the topic does not belong there. */
const w = (c: PressCtx, m: number, o: number) => (isMatch(c.kind) ? m : o);
/** Lighter topics have no place when the manager's job is on the line. */
const light = (c: PressCtx, o: number) => (isMatch(c.kind) || c.kind === "crisis" || c.kind === "departure" ? 0 : o);
const month = (c: PressCtx) => Number(c.g.date.slice(5, 7));
const REGION: Record<string, string> = { americas: "Americas", emea: "EMEA", pacific: "Pacific", china: "China" };

/** A statement that has been settled by events. */
export function factQ(c: PressCtx, x: PressFact): RawQ | null {
  const p = x.playerId ? c.g.players[x.playerId] : undefined, o = x.oppId ? c.g.teams[x.oppId] : undefined;
  const when = fmtShort(x.date), base = { topic: `fakta:${x.kind}`, cat: "manajer" as const, w: 90, must: true, fact: x, playerId: p?.teamId === c.me.id ? p.id : undefined, oppId: o?.id };
  if (x.ok) {
    const what = x.kind === "match" ? `lalu menang atas ${o?.short ?? "mereka"}` : x.kind === "title" ? "dan trofinya sekarang ada di lemari" : x.kind === "starter" ? `dan ${p?.handle} membayar kepercayaan itu` : x.kind === "signing" ? "dan rekrutannya benar datang" : "dan kamu menepatinya";
    return { ...base, about: "kata-kata yang terbukti", text: [`Pada ${when} kamu bilang "${x.text}", ${what}. Kamu memang seyakin itu?`],
      answers: [
        A("tenang", "Saya hanya mengatakan apa yang saya lihat di latihan.", { team: 2, rep: 1 }),
        A("tegas", "Kalau saya bicara, biasanya ada alasannya.", { team: 1, rep: 1, fans: 1000 }),
        A("santai", "Jujur? Saya juga lega.", { team: 1, fans: 1200 }),
        A("agresif", "Simpan kutipan itu. Masih ada lanjutannya.", { team: 2, fans: 1500, rep: -1, headline: `Manajer ${c.me.short}: "Masih ada lanjutannya"` }),
      ] };
  }
  const what = x.kind === "match" ? `Hasilnya kalian kalah${o ? ` dari ${o.short}` : ""}.` : x.kind === "keep" ? `Sekarang ${p?.handle} sudah tidak di klub.` : x.kind === "starter" ? `Lalu ${p?.handle} dicadangkan.`
    : x.kind === "title" ? "Trofi itu jatuh ke tim lain." : x.kind === "nosign" ? `Lalu kalian mendatangkan ${p?.handle ?? "pemain baru"}.` : "Sampai sekarang belum ada yang datang.";
  return { ...base, about: "kata-kata yang tidak terbukti", text: [`Pada ${when} kamu bilang "${x.text}". ${what} Masih berdiri dengan ucapan itu?`, `Saya bacakan ulang ucapanmu tanggal ${when}: "${x.text}". ${what} Apa yang berubah?`],
    answers: [
      A("tenang", x.kind === "match" || x.kind === "title" ? "Saya terlalu jauh. Kredit untuk lawan." : "Keadaan berubah, dan saya harus memutuskan yang terbaik untuk tim.", { rep: 1, trust: 1 }),
      A("tegas", "Saya percaya itu saat mengatakannya. Tanggung jawabnya di saya.", { team: 2, rep: 1, fans: -500 }),
      A("agresif", "Kalian hanya menunggu saya salah.", { rep: -2, fans: -1500, headline: `Manajer ${c.me.short} serang balik media` }),
      A("santai", "Ingatanmu lebih bagus dari ingatan saya.", { rep: -1, fans: 300 }),
      A("tertutup", "Saya tidak mau membahas ucapan lama.", { fans: -800, rep: -1 }),
    ] };
}

/** Openers for conferences that have a subject. */
export function openerQ(c: PressCtx): RawQ | null {
  const p = c.subject;
  if (c.kind === "signing" && p) return { topic: "present", cat: "bursa", w: 100, must: true, about: `kedatangan ${p.handle}`, playerId: p.id,
    text: [`${p.handle} resmi jadi bagian ${c.me.name}. Kenapa dia?`, `Apa yang akan dibawa ${p.handle} ke ${c.me.short}?`],
    answers: [
      A("tenang", "Dia melengkapi cara main kami. Kami memantaunya cukup lama.", { player: 3, team: 1 }),
      A("emosional", "Saya sudah lama ingin bekerja dengannya. Hari ini saya senang sekali.", { player: 6, fans: 1500 }),
      A("tegas", "Dia datang untuk menaikkan level latihan. Persaingan dimulai besok.", { player: 1, pro: 2, trust: 1 }),
      A("agresif", "Beberapa klub besar menginginkannya. Dia memilih kami.", { player: 3, fans: 2500, rep: 1, headline: `${c.me.short} menang perebutan ${p.handle}: "Dia memilih kami"` }),
    ] };
  if (c.kind === "departure" && p) {
    const to = p.teamId ? c.g.teams[p.teamId] : undefined;
    return { topic: "farewell", cat: "bursa", w: 100, must: true, about: `kepergian ${p.handle}`,
      text: [to ? `${p.handle} pindah ke ${to.name}. Kenapa klub melepas pemain inti?` : `${p.handle} tidak lagi di ${c.me.short}. Apa yang terjadi?`, `Fans kaget ${p.handle} pergi. Ini keputusanmu atau keputusan klub?`],
      answers: [
        A("tenang", "Ini keputusan bersama dan yang terbaik untuk semua pihak. Kami berterima kasih.", { team: 1 }),
        A("tegas", "Keputusan saya. Tim ini butuh arah baru.", { trust: 1, pro: 1, fans: -1500, follow: "replacement", headline: `Manajer ${c.me.short} soal ${p.handle}: "Keputusan saya"` }),
        A("emosional", "Saya tidak akan pura-pura ini mudah. Ruang ganti kehilangan teman.", { team: 2, fans: 1500 }),
        A("agresif", "Siapa pun yang tidak sepenuh hati di sini lebih baik pergi.", { team: -2, pro: 1, fans: -1000, headline: `Sindiran untuk ${p.handle}? "Yang tidak sepenuh hati lebih baik pergi"` }),
      ] };
  }
  if (c.kind === "season") {
    const rank = c.g.preview?.season === c.g.season ? c.g.preview.ranks.indexOf(c.me.id) + 1 : 0;
    const top = c.g.owner.targets.find((t) => t.level === "wajib" && t.status === "berjalan");
    return { topic: "ambition", cat: "manajer", w: 100, must: true, about: `target musim ${c.g.season}`,
      text: [rank > 0 ? `Media menaruh ${c.me.name} di posisi ${rank} musim ini. Kamu setuju?` : `Musim ${c.g.season} segera dimulai. Apa target ${c.me.name}?`, top ? `Kabarnya owner menargetkan "${top.label}". Itu realistis?` : `Kapan kamu akan menyebut musim ${c.g.season} ini berhasil?`],
      answers: [
        A("tenang", "Kami ingin jadi lebih baik setiap bulan. Kalau itu terjadi, hasil akan ikut.", { team: 1 }),
        A("tegas", "Kami mengejar gelar. Kalau tidak berani mengatakannya, buat apa bertanding?", { team: 3, fans: 3000, trust: 1, follow: "bold", headline: `${c.me.short} bidik gelar musim ${c.g.season}` }),
        A("agresif", "Prediksi itu akan saya tempel di dinding ruang latihan.", { team: 3, fans: 1500, headline: `Manajer ${c.me.short} jadikan prediksi media bahan bakar` }),
        A("santai", "Target pertama: semua orang ingat kata sandi akunnya.", { team: 1, fans: 1000 }),
      ] };
  }
  if (c.kind === "crisis") return { topic: "job", cat: "manajer", w: 100, must: true, about: "masa depannya di klub",
    text: ["Kabar dari dalam klub menyebut posisimu di ujung tanduk. Apakah kamu sudah bicara dengan owner?", `Hasil tidak kunjung membaik. Kenapa ${c.me.name} harus tetap bersamamu?`],
    answers: [
      A("tenang", "Kami bicara terbuka setiap minggu. Rencananya jelas dan saya mengerjakannya.", { trust: 2, team: 1 }),
      A("tegas", "Karena saya tahu apa yang salah dan cara memperbaikinya.", { trust: 2, team: 2, follow: "job" }),
      A("emosional", "Saya mencintai klub ini. Selama saya masih di sini, saya akan berjuang.", { fans: 2500, team: 2, headline: `"Saya akan berjuang": manajer ${c.me.short} pasang badan` }),
      A("agresif", "Kalau ada yang ingin saya pergi, katakan di depan saya.", { trust: -3, fans: 1000, headline: `Manajer ${c.me.short} tantang isu pemecatan` }),
      A("tertutup", "Tidak ada komentar.", { trust: -1, fans: -500 }),
    ] };
  if (c.kind === "review") {
    const got = c.g.comps.filter((x) => x.placings?.[c.me.id] === "Juara").map((x) => x.name);
    const n = c.g.fixtures.filter((f) => f.result && (f.home === c.me.id || f.away === c.me.id)), win = n.filter((f) => f.result!.winner === c.me.id).length;
    return { topic: "verdict", cat: "manajer", w: 100, must: true, about: `musim ${c.g.season}`,
      text: [`Musim ${c.g.season} selesai dengan ${win} menang dan ${n.length - win} kalah${got.length ? `, plus gelar ${got.join(" dan ")}` : ""}. Berapa nilaimu untuk tim ini?`],
      answers: [
        A("tenang", "Ada bulan yang bagus dan bulan yang buruk. Kami tahu pekerjaan rumah kami.", { team: 1, rep: 1 }),
        A("emosional", "Nilai sepuluh untuk kerja keras mereka, apa pun kata tabel.", { team: 4, fans: 1000 }),
        A("tegas", "Belum cukup. Musim depan ukurannya trofi.", { pro: 2, trust: 1, fans: 1000, headline: `Manajer ${c.me.short} setelah musim ${c.g.season}: "Belum cukup"` }),
        A("santai", "Saya bukan guru. Tapi tidak ada yang tinggal kelas.", { team: 2, fans: 800 }),
      ] };
  }
  return null;
}

export const CLUB: Gen[] = [
  // ---------------------------------------------------------------- transfers and contracts
  (c) => {
    const p = c.squad.filter((x) => x.contract && !x.loan && !x.preContract && x.contract.end <= addDays(c.g.date, 200)).sort((a, b) => b.reputation - a.reputation)[0];
    if (!p) return null;
    const d = daysBetween(c.g.date, p.contract!.end);
    return { topic: "rumour", cat: "bursa", w: w(c, 6, 10), about: `kontrak ${p.handle}`, playerId: p.id,
      text: [`Kontrak ${p.handle} habis ${d} hari lagi dan beberapa klub dikabarkan tertarik. Apakah dia akan bertahan?`, `Kenapa ${p.handle} belum juga memperpanjang kontrak?`],
      answers: [
        A("tegas", `${p.handle} tidak ke mana-mana. Dia bagian dari masa depan kami.`, { player: 6, fans: 1000, stance: "keep", follow: "contract" }),
        A("tenang", "Kami sedang bicara dengannya. Semua positif.", { player: 2 }),
        A("emosional", "Saya sudah bilang ke dia: kontrak barunya akan siap. Saya pegang janji itu.", { player: 5, promise: "contract" }),
        A("santai", "Semua pemain punya harga, tapi harganya sangat tinggi.", { player: -5, headline: `${c.me.short} buka pintu untuk ${p.handle}?` }),
        A("tertutup", "Saya tidak membahas kontrak di depan media."),
      ] };
  },
  (c) => {
    const p = c.squad.find((x) => x.transferListed);
    if (!p) return null;
    return { topic: "listed", cat: "bursa", w: w(c, 7, 11), about: `masa depan ${p.handle}`, playerId: p.id,
      text: [`${p.handle} masuk daftar jual. Hubungan kalian rusak?`, `Apakah ${p.handle} sudah memainkan map terakhirnya untuk ${c.me.short}?`],
      answers: [
        A("tenang", "Kadang jalan terbaik untuk pemain ada di tempat lain. Kami akan membantunya.", { player: 3 }),
        A("tegas", "Selama dia di sini, dia pemain kami dan bekerja seperti yang lain.", { player: 1, pro: 1 }),
        A("agresif", "Kalau ada yang mau, nomor saya aktif.", { player: -9, team: -2, headline: `Manajer ${c.me.short} soal ${p.handle}: "Nomor saya aktif"` }),
        A("emosional", "Saya berharap ceritanya bisa berbeda. Dia orang baik.", { player: 5, team: 1 }),
      ] };
  },
  (c) => {
    const p = [...c.five].sort((a, b) => b.reputation - a.reputation)[0];
    if (!p || p.reputation < 50) return null;
    return { topic: "poach", cat: "bursa", w: w(c, 3, 8), about: `minat klub lain pada ${p.handle}`, playerId: p.id,
      text: [`Klub besar disebut menyiapkan tawaran untuk ${p.handle}. Berapa harga yang membuatmu mengangkat telepon?`, `Seberapa yakin kamu ${p.handle} masih di sini akhir musim?`],
      answers: [
        A("tegas", "Dia tidak dijual. Berapa pun angkanya.", { player: 5, fans: 1500, stance: "keep", follow: "contract", headline: `${c.me.short} pagari ${p.handle}: "Berapa pun angkanya"` }),
        A("tenang", "Wajar pemain bagus diminati. Dia fokus di sini.", { player: 2, team: 1 }),
        A("santai", "Angkanya harus cukup untuk membeli timmu juga.", { player: 1, fans: 1000 }),
        A("tertutup", "Tidak ada tawaran yang bisa saya bicarakan.", { player: -1 }),
      ] };
  },
  (c) => {
    if (c.s.stances?.some((x) => x.kind === "nosign" || x.kind === "signing")) return null;
    const thin = c.squad.length <= 6;
    return { topic: "market", cat: "bursa", w: w(c, 2, month(c) >= 11 || month(c) <= 1 ? 11 : 7), about: "rencana bursa transfer",
      text: thin ? [`Skuadmu cuma ${c.squad.length} pemain. Akan ada tambahan?`, `Satu cedera saja dan kalian dalam masalah. Kapan kalian belanja?`] : [`Apakah ${c.me.short} masih mencari pemain baru?`, "Posisi mana yang ingin kamu perkuat?"],
      answers: [
        A("tegas", "Akan ada pemain baru. Kami tahu siapa yang kami mau.", { fans: 2000, team: -1, stance: "signing", follow: "budget", headline: `${c.me.short} siap belanja pemain` }),
        A("emosional", "Saya percaya penuh pada grup ini. Tidak ada yang datang, tidak ada yang pergi.", { team: 4, stance: "nosign" }),
        A("tenang", "Kami selalu memantau, tapi hanya bergerak kalau pemainnya tepat.", { team: 1 }),
        A("santai", "Kirim saja video highlight-mu, akan kami pertimbangkan.", { fans: 800 }),
        A("tertutup", "Itu pembicaraan dengan GM, bukan dengan media."),
      ] };
  },
  (c) => {
    if (c.me.balance >= 0) return null;
    return { topic: "money", cat: "klub", w: w(c, 6, 11), about: "keuangan klub",
      text: [`Kas ${c.me.name} dikabarkan minus. Apakah pemain masih menerima gaji tepat waktu?`, "Kondisi keuangan klub jadi sorotan. Akan ada pemain yang dijual?"],
      answers: [
        A("tenang", "Klub punya rencana dan semua kewajiban dipenuhi.", { trust: 2, team: 1 }),
        A("tegas", "Kami akan lebih hemat. Itu berlaku untuk semua, termasuk saya.", { trust: 2, team: -1 }),
        A("agresif", "Tanyakan ke yang memegang dompet, bukan ke saya.", { trust: -4, fans: 500, headline: `Manajer ${c.me.short} lempar pertanyaan uang ke owner` }),
        A("tertutup", "Saya tidak mengurus pembukuan.", { trust: -1, team: -1 }),
      ] };
  },
  // ---------------------------------------------------------------- squad
  (c) => {
    const p = captainOf(c.g, c.me);
    if (!p) return null;
    return { topic: "captain", cat: "pemain", w: w(c, 2, 6), about: `peran ${p.handle}`, playerId: p.id,
      text: [`Seberapa besar suara ${p.handle} sebagai kapten dalam keputusan tim?`, `Pemimpin seperti apa ${p.handle} saat kamera mati?`],
      answers: [
        A("emosional", "Kalau dia bicara, satu ruangan diam. Saya tidak perlu berteriak.", { player: 5, team: 1 }),
        A("tenang", "Dia jembatan antara staf dan pemain. Kami bicara setiap hari.", { player: 3, team: 1 }),
        A("tegas", "Suaranya didengar, tapi keputusan tetap di saya.", { player: -2, trust: 1, rep: 1 }),
        A("santai", "Dia yang menentukan makan malam. Itu kekuasaan yang sebenarnya.", { player: 2, team: 1, fans: 800 }),
      ] };
  },
  (c) => {
    const p = iglOf(c.g, c.me);
    if (!p) return null;
    return { topic: "igl", cat: "taktik", w: w(c, 4, 6), about: `calling ${p.handle}`, playerId: p.id,
      text: [`Berapa persen permainan kalian datang dari persiapan, dan berapa dari calling ${p.handle}?`, `Ada yang bilang calling ${p.handle} mudah ditebak. Pendapatmu?`],
      answers: [
        A("tenang", "Kami menyiapkan peta jalannya, dia yang menyetir.", { player: 3, team: 1 }),
        A("tegas", "Kalau tidak suka calling-nya, coba kalahkan dulu.", { player: 5, fans: 800 }),
        A("agresif", "Kritik itu ada benarnya. Dia harus lebih berani berubah di tengah ronde.", { player: -6, pro: 1, headline: `Manajer ${c.me.short} minta ${p.handle} lebih berani` }),
        A("tertutup", "Pertanyaan bagus. Jawabannya rahasia.", { fans: 200 }),
      ] };
  },
  (c) => {
    const p = [...c.squad].sort((a, b) => a.morale - b.morale)[0];
    if (!p || p.morale >= 42) return null;
    return { topic: "unhappy", cat: "pemain", w: w(c, 8, 11), about: `suasana hati ${p.handle}`, playerId: p.id,
      text: [`${p.handle} terlihat tidak bahagia belakangan. Ada apa?`, `Sumber dekat ${p.handle} bilang dia frustrasi. Kamu tahu soal itu?`],
      answers: [
        A("tenang", "Kami sudah duduk bersama. Hal seperti itu diselesaikan di dalam.", { player: 4, team: 1 }),
        A("emosional", "Pintu saya selalu terbuka untuknya, kapan saja.", { player: 7 }),
        A("tegas", "Pemain profesional tetap bekerja, senang atau tidak.", { player: -5, pro: 2, trust: 1 }),
        A("agresif", "Sumber dekat? Mungkin dia harus lebih hati-hati memilih teman.", { player: -8, team: -1, headline: `Keretakan di ${c.me.short}? Manajer sindir ${p.handle}` }),
      ] };
  },
  (c) => {
    const p = c.squad.find((x) => (x.stress ?? 20) >= 60);
    if (!p) return null;
    return { topic: "mental", cat: "pemain", w: w(c, 5, 9), about: "kesehatan mental pemain", playerId: p.id,
      text: ["Burnout jadi masalah besar di esports. Apa yang dilakukan klub untuk pemainnya?", `Jadwal ${c.me.short} padat sekali. Siapa yang menjaga pemain dari kelelahan mental?`],
      answers: [
        A("emosional", "Mereka manusia dulu, pemain kemudian. Itu tidak akan saya tawar.", { team: 3, player: 3, fans: 1000 }),
        A("tenang", "Ada libur terjadwal dan orang yang bisa mereka ajak bicara.", { team: 2, player: 2 }),
        A("tegas", "Ini pekerjaan impian banyak orang. Tekanan bagian dari paket.", { team: -2, pro: 1, trust: 1, headline: `"Tekanan bagian dari paket": ucapan manajer ${c.me.short} picu debat` }),
      ] };
  },
  (c) => {
    const p = [...c.squad].filter((x) => ageOn(x.birth, c.g.date) >= 27).sort((a, b) => (a.birth < b.birth ? -1 : 1))[0];
    if (!p) return null;
    return { topic: "veteran", cat: "pemain", w: w(c, 2, 6) + (p.retireThinking ? 5 : 0), about: `masa depan ${p.handle}`, playerId: p.id,
      text: [`${p.handle} sudah ${ageOn(p.birth, c.g.date)} tahun. Berapa lama lagi dia bisa bertahan di level ini?`, `Apa yang bisa dipelajari pemain muda dari ${p.handle}?`],
      answers: [
        A("emosional", "Kepalanya bernilai dua pemain. Selama dia mau, dia punya tempat.", { player: 7, team: 1 }),
        A("tenang", "Refleks bisa turun, membaca permainan tidak. Dia tetap penting.", { player: 3 }),
        A("tegas", "Tempat di tim ditentukan performa, bukan umur dan bukan nama.", { player: -3, pro: 1 }),
        A("santai", "Dia satu-satunya yang mengerti lelucon saya.", { player: 3, fans: 800 }),
      ] };
  },
  (c) => {
    const n = new Set(c.squad.map((p) => p.nationality)).size;
    if (n < 3) return null;
    return { topic: "language", cat: "klub", w: w(c, 2, 5), about: "bahasa di dalam tim",
      text: [`Ada ${n} kewarganegaraan di timmu. Bahasa apa yang dipakai saat ronde berjalan?`, "Bagaimana kamu menyatukan pemain dari latar belakang yang sangat berbeda?"],
      answers: [
        A("tenang", "Callout-nya sederhana dan sama untuk semua. Sisanya datang dari waktu bersama.", { team: 2 }),
        A("santai", "Bahasa Inggris, bahasa tubuh, dan sesekali teriakan.", { team: 1, fans: 1000 }),
        A("tegas", "Komunikasi adalah syarat kerja. Yang belum lancar ikut kelas.", { pro: 2 }),
      ] };
  },
  (c) => {
    const p = [...c.five].sort((a, b) => recentForm(b) - recentForm(a))[0];
    if (!p) return null;
    return { topic: "unsung", cat: "pemain", w: w(c, 2, 7), about: "pemain yang jarang disorot",
      text: ["Siapa pemain di timmu yang pantas dapat pujian lebih banyak?", "Kalau boleh memilih satu pemain yang diam-diam paling penting, siapa?"],
      answers: [
        A("emosional", `${support(c)?.handle ?? p.handle}. Orang melihat kill, saya melihat semua yang dia lakukan sebelum kill itu.`, { player: 6 }),
        A("tenang", "Semua punya peran. Saya tidak mau memilih satu.", { team: 2 }),
        A("santai", "Juru masak kami. Tidak ada yang mendekati angkanya.", { team: 1, fans: 1000 }),
      ], playerId: support(c)?.id };
  },
  // ---------------------------------------------------------------- club
  (c) => {
    const l = c.me.facilities;
    return { topic: "facility", cat: "klub", w: w(c, 0, 5), about: "fasilitas klub",
      text: l <= 2 ? ["Dibanding rival, fasilitas kalian tertinggal. Itu berpengaruh ke hasil?", "Apa yang paling kamu inginkan untuk gaming house ini?"] : ["Fasilitas kalian termasuk yang terbaik. Sekarang tidak ada alasan untuk kalah?", "Seberapa besar peran fasilitas dalam perkembangan pemain?"],
      answers: [
        A("tenang", "Klub berkembang selangkah demi selangkah. Kami memakai yang ada sebaik mungkin.", { trust: 2 }),
        A("tegas", "Kalau mau bersaing di puncak, investasinya harus ikut naik.", { trust: -2, team: 1, fans: 1000, headline: `Manajer ${c.me.short} dorong owner tambah investasi` }),
        A("santai", "Kursinya nyaman. Kadang terlalu nyaman.", { fans: 600, team: 1 }),
      ] };
  },
  (c) => {
    if (!c.g.academy?.open) return null;
    const p = [...academyPlayers(c.g)].sort((a, b) => b.pa - a.pa)[0];
    if (!p) return null;
    return { topic: "academy", cat: "klub", w: w(c, 1, 7), about: "akademi klub",
      text: [`Nama ${p.handle} dari akademi mulai dibicarakan. Kapan dia naik ke tim utama?`, "Seberapa serius klub ini dengan pemain mudanya?"],
      answers: [
        A("tenang", "Dia berkembang sesuai jalurnya. Kami tidak akan memaksanya.", { trust: 1, rep: 1 }),
        A("tegas", "Masa depan klub ini dibangun di akademi, dan saya akan membuktikannya.", { trust: 1, fans: 1200, headline: `${c.me.short} taruh harapan pada akademi` }),
        A("santai", "Dia mengalahkan saya satu lawan satu. Jadi ya, cukup serius.", { fans: 900 }),
        A("tertutup", "Biarkan anak-anak itu tenang dulu."),
      ] };
  },
  (c) => {
    const hc = c.me.staffIds.map((id) => c.g.staff[id]).find((s) => s?.role === "headCoach");
    if (!hc) return null;
    return { topic: "staff", cat: "klub", w: w(c, 1, 5), about: `kerja sama dengan ${hc.name}`,
      text: [`Bagaimana pembagian tugas antara kamu dan ${hc.name}?`, `Seberapa sering kamu dan ${hc.name} berbeda pendapat?`],
      answers: [
        A("tenang", "Kami melihat permainan dengan cara yang sama, dan itu memudahkan segalanya.", { team: 1 }),
        A("santai", "Setiap hari, dan biasanya dia yang benar. Jangan ditulis.", { team: 1, fans: 900 }),
        A("tegas", "Staf memberi masukan, saya yang memutuskan.", { rep: 1, trust: 1 }),
      ] };
  },
  (c) => {
    const mood = c.g.board?.fanMood ?? 60;
    return { topic: "fans", cat: "klub", w: w(c, mood < 40 ? 6 : 2, mood < 40 ? 10 : 6), about: "hubungan dengan fans",
      text: mood < 40 ? ["Fans mulai kehilangan kesabaran. Apa pesanmu untuk mereka?", "Kamu membaca komentar fans? Tidak ramah belakangan ini."] : mood > 70 ? ["Dukungan fans luar biasa musim ini. Apa artinya untuk tim?"] : ["Apa yang ingin kamu katakan ke fans yang mengikuti tim ini dari jauh?"],
      answers: [
        A("emosional", "Kami main untuk mereka. Setiap orang di tim ini tahu itu.", { fans: 3000, team: 1 }),
        A("tenang", "Kritik mereka datang dari rasa peduli. Kami mendengarnya.", { fans: 1500 }),
        A("agresif", "Dukung kami saat kalah juga, jangan cuma saat menang.", { fans: -3000, team: 2, headline: `Manajer ${c.me.short} tegur fans sendiri` }),
        A("santai", "Saya membaca semuanya. Beberapa meme-nya bagus.", { fans: 2000 }),
      ] };
  },
  (c) => {
    const t = c.g.owner.targets.find((x) => x.status === "gagal") ?? c.g.owner.targets.find((x) => x.status === "tercapai");
    if (!t) return null;
    const bad = t.status === "gagal";
    return { topic: "ownerTarget", cat: "manajer", w: w(c, bad ? 5 : 2, bad ? 10 : 6), about: `target "${t.label}"`,
      text: bad ? [`Target "${t.label}" tidak tercapai. Apa pembelaanmu?`] : [`Target "${t.label}" sudah tercapai. Sekarang apa?`],
      answers: bad ? [
        A("tegas", "Tidak ada pembelaan. Saya gagal di target itu dan akan membayarnya.", { trust: 2, rep: 1 }),
        A("tenang", "Konteksnya tidak mudah, tapi arah tim ini benar.", { team: 1 }),
        A("agresif", "Targetnya dibuat orang yang tidak menonton pertandingan.", { trust: -5, fans: 1000, headline: `Manajer ${c.me.short} kritik target owner sendiri` }),
      ] : [
        A("tegas", "Sekarang kami naikkan targetnya.", { trust: 2, team: 1, fans: 1000 }),
        A("tenang", "Dirayakan satu malam, lalu kembali bekerja.", { team: 2 }),
        A("santai", "Sekarang saya boleh minta kursi baru.", { fans: 700, team: 1 }),
      ] };
  },
  (c) => (c.g.owner.trust < 35 && c.kind !== "crisis" && !isFounder(c.g) ? { topic: "job", cat: "manajer", w: w(c, 9, 12), about: "posisinya di klub",
    text: ["Ada kabar owner mulai kehilangan kesabaran. Apakah posisimu aman?", "Berapa laga lagi yang kamu punya untuk membalikkan keadaan?"],
    answers: [
      A("tenang", "Saya fokus ke pekerjaan. Hasil akan bicara.", { trust: 1 }),
      A("tegas", "Saya yakin dengan proyek ini dan owner tahu itu.", { trust: 2, rep: -1 }),
      A("agresif", "Pertanyaan seperti itu tidak membantu siapa pun.", { rep: -1, fans: -1000, headline: `Manajer ${c.me.short} emosi ditanya soal masa depannya` }),
      A("tertutup", "Tidak ada komentar.", { trust: -1 }),
    ] } : null),
  // ---------------------------------------------------------------- the manager
  (c) => ({ topic: "philosophy", cat: "manajer", w: light(c, 8), about: "filosofi bermain",
    text: ["Kalau seseorang menonton timmu tanpa melihat logonya, apa yang harus mereka kenali?", "Seperti apa VALORANT yang ideal menurutmu?", "Kamu lebih pilih menang jelek atau kalah indah?"],
    answers: [
      A("tegas", "Menang. Gaya itu bonus.", { trust: 2, pro: 1, rep: 1 }),
      A("tenang", "Disiplin, utility yang tepat waktu, dan tidak ada yang mati sendirian.", { rep: 1, team: 1 }),
      A("emosional", "Tim yang berani. Saya lebih suka kalah karena berani daripada menang karena takut.", { fans: 2000, team: 2, trust: -1, headline: `Filosofi manajer ${c.me.short}: "Lebih baik kalah karena berani"` }),
      A("santai", "Lima orang yang mendengarkan satu sama lain. Itu sudah hampir mustahil.", { fans: 900, team: 1 }),
    ] }),
  (c) => ({ topic: "path", cat: "manajer", w: light(c, 6), about: "perjalanan kariernya",
    text: ["Apa keputusan tersulit yang pernah kamu ambil sebagai manajer?", "Di mana kamu melihat dirimu lima tahun lagi?"],
    answers: [
      A("emosional", "Memberi tahu pemain bahwa mimpinya berakhir. Itu tidak pernah jadi mudah.", { rep: 1, team: 1, fans: 800 }),
      A("tenang", "Di ruangan seperti ini, semoga dengan lebih banyak trofi di belakang saya.", { rep: 1 }),
      A("tegas", `Di ${c.me.name}, dengan gelar dunia.`, { trust: 2, fans: 2000, headline: `Manajer ${c.me.short} bermimpi gelar dunia` }),
      A("agresif", "Di klub terbesar yang mau mengejar gelar. Semoga itu klub ini.", { trust: -3, rep: 2, headline: `Kode dari manajer ${c.me.short}? "Semoga itu klub ini"` }),
    ] }),
  (c) => ({ topic: "dayoff", cat: "manajer", w: light(c, 5), about: "kehidupan di luar tim",
    text: ["Apa yang kamu lakukan saat tidak memikirkan VALORANT?", "Kapan terakhir kali kamu benar-benar libur?"],
    answers: [
      A("santai", "Tidur. Kadang saya bermimpi soal veto.", { fans: 1200 }),
      A("emosional", "Menelepon keluarga. Mereka yang menanggung semua ini bersama saya.", { fans: 1000, rep: 1 }),
      A("tegas", "Tidak ada libur kalau mau jadi yang terbaik.", { trust: 1, team: -1 }),
      A("tertutup", "Itu bukan untuk koran.", {}),
    ] }),
  (c) => {
    const rival = Object.values(c.g.teams).filter((t) => !t.tier && t.region === c.me.region && t.id !== c.me.id).sort((a, b) => Math.abs(a.reputation - c.me.reputation) - Math.abs(b.reputation - c.me.reputation))[0];
    if (!rival) return null;
    return { topic: "rival", cat: "scene", w: light(c, 6), about: `rivalitas dengan ${rival.short}`, oppId: rival.id,
      text: [`Siapa rival terbesar kalian saat ini? Banyak yang menyebut ${rival.name}.`, `Apa yang kamu pikirkan saat melihat perkembangan ${rival.name}?`],
      answers: [
        A("tenang", "Mereka dikelola dengan baik. Persaingan itu sehat.", { rep: 1 }),
        A("agresif", `${rival.short}? Saya tidak menghabiskan waktu memikirkan mereka.`, { mind: 1, fans: 2000, headline: `Manajer ${c.me.short}: "Saya tidak memikirkan ${rival.short}"` }),
        A("santai", "Rival terbesar kami itu alarm pagi.", { team: 1, fans: 900 }),
        A("tegas", "Saya ingin mengalahkan mereka di laga yang ada trofinya.", { team: 2, fans: 1200 }),
      ] };
  },
  // ---------------------------------------------------------------- the scene
  (c) => {
    const m = month(c), day = Number(c.g.date.slice(8));
    if (![1, 4, 7, 10].includes(m) || day > 24 || !c.g.patch) return null;
    const top = Object.entries(c.g.patch.strength).sort((a, b) => b[1] - a[1])[0]?.[0];
    return { topic: "patch", cat: "taktik", w: w(c, 6, 9), about: c.g.patch.name,
      text: [`${c.g.patch.name} baru rilis dan ${top} terlihat sangat kuat. Seberapa cepat kalian beradaptasi?`, `Apa pendapatmu soal ${c.g.patch.name}? Meta-nya bergeser ke ${top}.`],
      answers: [
        A("tenang", "Staf sudah memetakan perubahannya sejak hari pertama. Kami tidak akan terburu-buru.", { team: 1, pro: 1 }),
        A("tegas", "Tim yang mengeluh soal patch biasanya tim yang tidak berlatih.", { pro: 2, rep: 1 }),
        A("agresif", "Mengubah game di tengah persaingan seperti ini tidak adil.", { rep: -1, fans: 1000, headline: `Manajer ${c.me.short} kritik ${c.g.patch.name}` }),
        A("santai", "Pemain saya senang. Itu biasanya tanda saya harus khawatir.", { fans: 700, team: 1 }),
      ] };
  },
  (c) => {
    const x = Object.entries(c.g.mapHistory ?? {}).filter(([, d]) => c.since(d) <= 45).map(([m]) => m).find((m) => c.g.mapPool?.includes(m));
    if (!x) return null;
    return { topic: "newmap", cat: "taktik", w: w(c, 5, 8), about: `map ${mapName(x)}`,
      text: [`${mapName(x)} kembali ke map pool. Itu kabar baik atau buruk untuk kalian?`, `Berapa lama sampai ${c.me.short} siap memainkan ${mapName(x)} di laga resmi?`],
      answers: [
        A("tenang", "Kami bangun dari nol, satu setup per hari.", { team: 1, pro: 1 }),
        A("tegas", `Saya mau ${mapName(x)} jadi senjata kami sebelum tim lain siap.`, { team: 2, pro: 1, fans: 500 }),
        A("santai", "Dua pemain saya masih tersesat di sana.", { team: 1, fans: 900 }),
        A("tertutup", "Itu akan terlihat saat veto."),
      ] };
  },
  (c) => {
    const r = c.g.gpr?.region;
    if (!r) return null;
    const order = Object.entries(r).sort((a, b) => b[1] - a[1]).map(([k]) => k), mine = order.indexOf(c.me.region) + 1;
    return { topic: "region", cat: "scene", w: w(c, c.intl ? 7 : 1, 6), about: `kekuatan region ${REGION[c.me.region]}`,
      text: mine === 1 ? [`${REGION[c.me.region]} memimpin peringkat region. Apa yang membuat liga ini paling kuat?`] : [`${REGION[c.me.region]} ada di peringkat ${mine} dari empat region. Kenapa tertinggal dari ${REGION[order[0]]}?`, `Orang bilang ${REGION[order[0]]} lebih kuat dari ${REGION[c.me.region]}. Kamu setuju?`],
      answers: [
        A("tenang", "Setiap region punya gayanya. Turnamen internasional yang akan menjawab.", { rep: 1 }),
        A("tegas", `${REGION[c.me.region]} tidak kalah dari siapa pun, dan kami akan membuktikannya.`, { fans: 2000, team: 1, headline: `Manajer ${c.me.short} bela ${REGION[c.me.region]}` }),
        A("agresif", "Peringkat itu dibuat orang yang jarang menonton liga kami.", { fans: 1500, rep: -1 }),
        A("santai", "Saya cuma peduli satu tim. Yang lain silakan berdebat di forum.", { fans: 500 }),
      ] };
  },
  (c) => ({ topic: "format", cat: "scene", w: light(c, 5), about: "format kompetisi",
    text: ["Kalau kamu bisa mengubah satu hal di VCT, apa itu?", "Apakah kalender kompetisi sekarang terlalu padat?"],
    answers: [
      A("tenang", "Lebih banyak jarak antar event, supaya pemain bisa bernapas.", { team: 1, rep: 1 }),
      A("tegas", "Kurangi alasan, tambah pertandingan. Fans ingin menonton.", { fans: 1500, team: -1 }),
      A("santai", "Konferensi pers dibuat lebih pendek.", { fans: 1200, team: 1 }),
      A("agresif", "Dengarkan pemain dan staf sebelum membuat jadwal. Sekali saja.", { team: 2, rep: -1, headline: `Manajer ${c.me.short} sentil penyusun jadwal VCT` }),
    ] }),
  (c) => {
    const x = (c.g.scrimLog ?? [])[0];
    if (!x || c.since(x.date) > 21 || x.score[0] - x.score[1] > -4) return null;
    return { topic: "scrimleak", cat: "taktik", w: w(c, 6, 8), about: "bocoran hasil scrim",
      text: [`Beredar kabar kalian kalah ${x.score[0]}-${x.score[1]} dalam scrim di ${mapName(x.map)}. Benar?`, `Ada bocoran scrim lawan ${c.g.teams[x.partner]?.short ?? x.partner} yang kurang bagus. Perlu khawatir?`],
      answers: [
        A("tenang", "Scrim itu tempat mencoba hal baru, bukan tempat mengejar skor.", { team: 1, rep: 1 }),
        A("agresif", "Yang membocorkan scrim sebaiknya malu.", { rep: -1, team: 1, headline: `Manajer ${c.me.short} geram hasil scrim bocor` }),
        A("santai", "Kalau scrim ada trofinya, kami tetap tidak akan memajangnya.", { fans: 900 }),
        A("tertutup", "Scrim itu tertutup, dan akan tetap begitu.", { pro: 1 }),
      ] };
  },
];

/** The least-known starter who does the team's quiet work. */
function support(c: PressCtx): Player | undefined {
  return [...c.five].sort((a, b) => a.reputation - b.reputation || b.attrs.teamwork - a.attrs.teamwork)[0];
}

/** Follow-ups: the same journalist does not let the answer go. */
export const FOLLOW: Record<string, (c: PressCtx, q: PressQ) => Omit<RawQ, "cat" | "w"> | null> = {
  bold: () => ({ topic: "f:bold", about: "ucapan beraninya", text: ["Itu pernyataan besar. Bagaimana kalau hasilnya tidak sesuai?", "Boleh kami kutip persis seperti itu?"],
    answers: [
      A("tegas", "Kutip saja. Saya tidak menarik ucapan saya.", { team: 1, fans: 1000, rep: 1 }),
      A("tenang", "Kalau meleset, kritik saya, bukan pemain.", { team: 2 }),
      A("santai", "Kalau hasilnya buruk, anggap kita tidak pernah bertemu.", { fans: 700, team: 1 }),
      A("tertutup", "Saya sudah menjawab.", {}),
    ] }),
  changes: (c, q) => ({ topic: "f:changes", about: "perubahan susunan pemain", playerId: q.playerId && c.g.players[q.playerId]?.teamId === c.me.id ? q.playerId : undefined, text: ["Jadi akan ada perubahan di susunan pemain?", "Itu terdengar seperti peringatan. Untuk siapa?"],
    answers: [
      A("tegas", "Untuk semua orang, termasuk staf.", { pro: 2, team: -1, trust: 1 }),
      A("tenang", "Tidak ada yang spesifik. Kami menaikkan standar bersama.", { team: 2, player: 2 }),
      A("agresif", "Yang merasa, pasti tahu.", { team: -3, player: -4, headline: `"Yang merasa, pasti tahu": ruang ganti ${c.me.short} tegang` }),
      A("tertutup", "Lihat saja susunan berikutnya.", { player: -1 }),
    ] }),
  worldclass: (c, q) => {
    const p = q.playerId ? c.g.players[q.playerId] : undefined;
    return p ? { topic: "f:worldclass", about: `pujian untuk ${p.handle}`, playerId: p.id, text: [`Pujian setinggi itu bisa jadi beban untuk ${p.handle}. Tidak khawatir?`, `Kalau ${p.handle} sebagus itu, sanggupkah klub ini mempertahankannya?`],
      answers: [
        A("tegas", "Dia akan tetap di sini. Kami membangun tim di sekelilingnya.", { player: 4, stance: "keep", fans: 800 }),
        A("tenang", "Dia dewasa. Dia tahu besok latihan seperti biasa.", { player: 1, team: 1 }),
        A("santai", "Saya tarik lagi kalau besok dia terlambat.", { player: 1, fans: 700 }),
      ] } : null;
  },
  contract: (c, q) => {
    const p = q.playerId ? c.g.players[q.playerId] : undefined;
    return p ? { topic: "f:contract", about: `kepastian soal ${p.handle}`, playerId: p.id, text: [`Bisa kamu jamin di depan semua orang di sini?`, `Apakah ${p.handle} sendiri sudah bilang ingin bertahan?`],
      answers: [
        A("tegas", "Saya jamin.", { player: 3, fans: 1500, stance: "keep", headline: `Manajer ${c.me.short} jamin ${p.handle} bertahan` }),
        A("tenang", "Kami saling percaya. Itu cukup untuk sekarang.", { player: 1 }),
        A("tertutup", "Itu antara dia dan klub.", { player: -1 }),
      ] } : null;
  },
  budget: (c) => ({ topic: "f:budget", about: "anggaran transfer", text: ["Apakah owner sudah menyetujui uangnya?", "Berapa besar anggaran yang kamu punya?"],
    answers: [
      A("tenang", "Owner mendukung kami sejauh ini. Angkanya urusan internal.", { trust: 2 }),
      A("agresif", "Kalau belum, anggap ini pengingat dari saya.", { trust: -4, fans: 1500, headline: `Manajer ${c.me.short} tekan owner lewat media` }),
      A("santai", "Cukup untuk satu bintang, atau sepuluh kursi baru.", { fans: 700 }),
      A("tertutup", "Lanjut."),
    ] }),
  replacement: () => ({ topic: "f:replacement", about: "pengganti di tim utama", text: ["Siapa yang akan mengisi tempatnya?", "Apakah penggantinya sudah ada di klub?"],
    answers: [
      A("tegas", "Akan ada nama baru dalam waktu dekat.", { fans: 1500, stance: "signing" }),
      A("emosional", "Sudah ada di ruangan latihan, dan dia sudah lama menunggu ini.", { team: 2 }),
      A("tenang", "Kami akan ambil waktu untuk memilih orang yang tepat.", {}),
    ] }),
  job: (c) => ({ topic: "f:job", about: "keyakinannya bertahan", text: ["Berapa lama waktu yang kamu butuhkan?", "Dan kalau minggu depan hasilnya sama saja?"],
    answers: [
      A("tegas", "Beri saya satu bulan. Setelah itu nilai saya.", { trust: 1, team: 1, fans: 500, headline: `Manajer ${c.me.short} minta waktu satu bulan` }),
      A("tenang", "Saya tidak bekerja dengan 'kalau'.", { rep: 1 }),
      A("emosional", "Maka saya akan datang lagi ke sini dan menjawab kalian lagi.", { fans: 1000, team: 1 }),
      A("agresif", "Maka kamu akan dapat judul yang kamu mau.", { rep: -1, fans: 300 }),
    ] }),
  // drawn by silence, whatever the topic
  dodge: (c, q) => ({ topic: "f:dodge", about: q.about ?? "pertanyaan itu", text: ["Itu bukan jawaban. Boleh saya ulangi pertanyaannya?", "Jadi kamu tidak mau membahasnya? Fans berhak tahu."],
    answers: [
      A("tenang", "Saya mengerti rasa penasarannya. Akan saya jelaskan saat waktunya tepat.", { rep: 1 }),
      A("agresif", "Kamu dengar jawaban saya tadi.", { rep: -1, team: 1, headline: `Adu tensi manajer ${c.me.short} dengan wartawan` }),
      A("santai", "Usaha yang bagus. Jawabannya tetap sama.", { fans: 500 }),
      A("tertutup", "Berikutnya.", { fans: -700 }),
    ] }),
};

