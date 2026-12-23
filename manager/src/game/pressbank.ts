// Questions about a match: before it (PRE) and after it (POST). Every generator looks at what is
// really going on and returns null when it has nothing to ask. Wordings rotate (press.ts avoids the
// ones used lately), so `text` lists several ways to ask the same thing.
import { addDays, ageOn, fmtShort } from "./dates";
import { mapName, recentForm, type PressCtx } from "./pressctx";
import { A, type RawQ } from "./presstypes";
import { jetlagHours } from "./travel";
import type { Fixture, Team } from "./types";

type MCtx = PressCtx & { f: Fixture; opp: Team };
type Gen = (c: MCtx) => RawQ | null;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const PRE: Gen[] = [
  // ---- the opener
  (c) => ({ topic: "target", cat: "laga", w: 100, must: true, about: `laga lawan ${c.opp.short}`, oppId: c.opp.id,
    text: c.fav ? [`${c.me.name} diunggulkan melawan ${c.opp.name}. Apa target kalian?`, `Di atas kertas kalian lebih kuat dari ${c.opp.name}. Apakah kemenangan jadi harga mati?`, `Semua orang memprediksi ${c.me.short} menang. Bagaimana kamu menjaga tim tidak lengah?`]
      : c.dog ? [`Banyak yang menganggap ${c.me.name} underdog melawan ${c.opp.name}. Setuju?`, `${c.opp.name} datang sebagai favorit. Dari mana peluang kalian?`, `Hampir tidak ada yang menjagokan ${c.me.short} besok. Apakah itu membantu atau mengganggu?`]
        : [`Laga ${c.stage} melawan ${c.opp.name} diprediksi ketat. Apa ekspektasimu?`, `Peluang ${c.me.short} dan ${c.opp.short} dinilai imbang. Apa yang akan jadi pembeda?`, `Bagaimana kamu melihat laga lawan ${c.opp.name} besok?`],
    answers: [
      A("tenang", [`Kami hormati ${c.opp.short} dan fokus ke permainan kami sendiri.`, "Kalau kami menjalankan rencana, hasilnya akan mengikuti.", `${c.opp.short} tim bagus. Kami sudah mempersiapkan diri dengan baik.`], { team: 1 }),
      A("tegas", ["Kami datang untuk menang. Tidak ada target lain.", `Besok kami ambil kemenangan atas ${c.opp.short}.`], { team: 3, fans: 1500, claim: true, follow: "bold", headline: `${c.me.short} pasang target menang lawan ${c.opp.short}` }),
      A("agresif", [`${c.opp.short} belum pernah menghadapi tim seperti kami.`, `Yang seharusnya khawatir besok itu ${c.opp.short}, bukan kami.`], { team: 2, fans: 2500, mind: 1, claim: true, follow: "bold", headline: `Manajer ${c.me.short} sindir ${c.opp.short} jelang ${c.stage}` }),
      A("santai", c.dog ? "Bagus, berarti semua tekanan ada di sebelah sana." : "Kami sudah sarapan enak dan tidur cukup. Itu awal yang baik.", { team: 1, fans: 600 }),
      A("tertutup", ["Kita lihat saja di server.", "Saya simpan jawabannya untuk besok."]),
    ] }),
  // ---- opponent
  (c) => {
    const star = c.opp.starters.map((id) => c.g.players[id]).filter(Boolean).sort((a, b) => recentForm(b) * 40 + b.reputation - recentForm(a) * 40 - a.reputation)[0];
    if (!star) return null;
    const hot = recentForm(star) >= 1.1;
    return { topic: "oppStar", cat: "laga", w: hot ? 8 : 5, about: star.handle, oppId: c.opp.id, playerId: star.id,
      text: hot ? [`${star.handle} sedang panas untuk ${c.opp.short}. Bagaimana cara menghentikannya?`, `Rating ${star.handle} di beberapa map terakhir sekitar ${recentForm(star).toFixed(2)}. Ada rencana khusus?`]
        : [`Siapa pemain ${c.opp.short} yang paling kamu waspadai? Banyak yang menyebut ${star.handle}.`, `${star.handle} sering jadi pembeda buat ${c.opp.short}. Seberapa besar porsinya di persiapanmu?`],
      answers: [
        A("tenang", "Pemain hebat, tapi VALORANT dimainkan lima lawan lima.", { team: 1 }),
        A("tegas", `Kami punya rencana untuk ${star.handle}. Pemain saya tahu tugas masing-masing.`, { team: 2, pro: 1 }),
        A("agresif", `${star.handle} belum pernah dihadapi duelist kami. Dia akan merasakannya.`, { team: 2, fans: 1500, mind: 2, headline: `"${star.handle} akan merasakannya": manajer ${c.me.short} panaskan laga` }),
        A("santai", "Kami sudah siapkan kejutan kecil untuknya.", { team: 1, fans: 800 }),
        A("tertutup", "Saya tidak bicara soal pemain lawan."),
      ] };
  },
  (c) => {
    const rows = c.g.fixtures.filter((x) => x.result && (x.home === c.opp.id || x.away === c.opp.id)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    let n = 0; while (n < rows.length && rows[n].result!.winner === c.opp.id) n++;
    let l = 0; while (l < rows.length && rows[l].result!.winner !== c.opp.id) l++;
    if (n < 3 && l < 3) return null;
    return { topic: "oppForm", cat: "laga", w: 6, about: `form ${c.opp.short}`, oppId: c.opp.id,
      text: n >= 3 ? [`${c.opp.short} menang ${n} seri berturut-turut. Apa yang mereka lakukan dengan benar?`, `${c.opp.name} belum terkalahkan dalam ${n} seri terakhir. Bagaimana menghentikan momentum itu?`]
        : [`${c.opp.short} kalah ${l} kali beruntun. Apakah ini waktu terbaik menghadapi mereka?`, `${c.opp.name} sedang terpuruk. Bahaya kalau pemainmu menganggap enteng?`],
      answers: [
        A("tenang", "Form lawan tidak mengubah persiapan kami.", { team: 1, pro: 1 }),
        A("tegas", n >= 3 ? "Setiap rentetan ada akhirnya. Kami siap jadi yang mengakhiri." : "Tim yang terluka itu berbahaya. Saya sudah ingatkan pemain.", { team: 2, claim: n >= 3 }),
        A("agresif", n >= 3 ? "Coba lihat siapa saja lawan mereka. Saya tidak terkesan." : "Mereka sedang goyah dan kami tidak berniat membantu mereka bangun.", { team: 2, fans: 1200, mind: 1, headline: n >= 3 ? `Manajer ${c.me.short} ragukan rentetan kemenangan ${c.opp.short}` : `${c.me.short} incar ${c.opp.short} yang sedang goyah` }),
        A("santai", "Statistik begitu saya serahkan ke kalian saja.", { fans: 300 }),
      ] };
  },
  (c) => {
    const last = c.g.fixtures.filter((x) => x.result && x.id !== c.f.id && ((x.home === c.me.id && x.away === c.opp.id) || (x.away === c.me.id && x.home === c.opp.id))).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last) return null;
    const won = last.result!.winner === c.me.id, sc = [...last.result!.score].sort((a, b) => b - a).join("-");
    return won ? { topic: "revenge", cat: "laga", w: 5, about: `pertemuan terakhir dengan ${c.opp.short}`, oppId: c.opp.id,
      text: [`Terakhir kali kalian menang ${sc} atas ${c.opp.name} pada ${fmtShort(last.date)}. Apakah resepnya masih sama?`, `${c.opp.short} pasti sudah mempelajari kekalahan ${sc} itu. Kamu akan mengubah sesuatu?`],
      answers: [
        A("tenang", "Mereka pasti berubah, jadi kami juga menyiapkan hal baru.", { team: 1, pro: 1 }),
        A("tegas", "Kami tahu cara mengalahkan mereka. Tinggal diulangi.", { team: 2, claim: true }),
        A("agresif", "Kalau mereka belum belajar juga, itu masalah mereka.", { team: 1, mind: 1, fans: 1000, headline: `"Itu masalah mereka": ${c.me.short} percaya diri jumpa ${c.opp.short}` }),
        A("tertutup", "Yang lalu biar jadi arsip."),
      ] } : { topic: "revenge", cat: "laga", w: 8, about: `kekalahan dari ${c.opp.short}`, oppId: c.opp.id,
      text: [`Terakhir kali kalian kalah ${sc} dari ${c.opp.name}. Ada yang ingin dibalas?`, `Kekalahan ${sc} dari ${c.opp.short} pada ${fmtShort(last.date)} masih diingat fans. Apa yang berbeda kali ini?`],
      answers: [
        A("tenang", "Kami sudah membedah laga itu dan belajar banyak.", { team: 1, pro: 1 }),
        A("emosional", "Kekalahan itu masih terasa. Pemain lapar.", { team: 3, fans: 1000 }),
        A("agresif", "Mereka beruntung waktu itu. Tidak akan terulang.", { team: 2, mind: 1, claim: true, fans: 1500, headline: `${c.me.short}: "${c.opp.short} cuma beruntung"` }),
        A("santai", "Balas dendam itu melelahkan. Kami cukup menang saja.", { team: 1, fans: 500 }),
      ] };
  },
  (c) => {
    const ex = (c.s.left ?? []).find((x) => c.opp.playerIds.includes(x.id));
    if (!ex) return null;
    const p = c.g.players[ex.id];
    return { topic: "reunion", cat: "pemain", w: 12, about: `reuni dengan ${p.handle}`, oppId: c.opp.id, playerId: p.id,
      text: [`Kamu akan bertemu ${p.handle}, mantan pemainmu. Bagaimana rasanya?`, `${p.handle} pasti hafal cara main ${c.me.short}. Itu mengkhawatirkan?`],
      answers: [
        A("emosional", `${p.handle} memberi banyak untuk klub ini. Saya akan memeluknya, setelah laga.`, { team: 1, fans: 1500 }),
        A("tenang", "Dia tahu kebiasaan kami, kami juga tahu kebiasaannya.", { team: 1 }),
        A("agresif", "Ada alasan kenapa dia tidak lagi di sini.", { mind: 2, team: -1, fans: 500, headline: `Manajer ${c.me.short} soal ${p.handle}: "Ada alasan dia tidak di sini"` }),
        A("tertutup", "Dia pemain lawan sekarang. Itu saja."),
      ] };
  },
  // ---- stakes
  (c) => (c.big ? { topic: "pressure", cat: "manajer", w: 9, about: `tekanan ${c.stage}`,
    text: c.intl ? [`Ini panggung internasional. Pemainmu siap menghadapi tekanan ${c.stage}?`, `Penonton penuh, siaran ke seluruh dunia. Apa yang kamu katakan ke pemain sebelum ${c.stage}?`]
      : [`Satu kekalahan bisa menghancurkan rencana kalian. Bagaimana menghadapi tekanan ${c.stage}?`, `Laga ${c.stage} beda dengan laga biasa. Apa yang berubah di ruang ganti?`],
    answers: [
      A("tenang", "Tekanan itu privilese. Kami sudah latihan untuk momen seperti ini.", { team: 2, pro: 1 }),
      A("emosional", "Ini mimpi kami sejak awal. Kami akan main dengan hati.", { team: 3, fans: 2000, pro: -1 }),
      A("santai", "Tekanan? Kami cuma main game yang kami cintai.", { team: 1, pro: -1, fans: 500 }),
      A("tegas", "Tim besar menang di laga besar. Kami tim besar.", { team: 2, fans: 1000, claim: true }),
    ] } : null),
  (c) => (c.table && c.f.group ? { topic: "table", cat: "laga", w: 6, about: "posisi di klasemen",
    text: c.table.pos <= Math.ceil(c.table.of / 3) ? [`Kalian di posisi ${c.table.pos} grup dengan ${c.table.w} menang dan ${c.table.l} kalah. Sudah mulai menghitung peluang playoff?`]
      : c.table.pos > c.table.of * 0.6 ? [`Posisi ${c.table.pos} dari ${c.table.of} di grup. Seberapa genting laga ini?`, `Dengan catatan ${c.table.w}-${c.table.l}, apakah laga besok sudah hidup atau mati?`]
        : [`Kalian di tengah klasemen dengan catatan ${c.table.w}-${c.table.l}. Ke arah mana tim ini bergerak?`],
    answers: [
      A("tenang", "Kami melihat laga berikutnya, bukan klasemen.", { team: 1 }),
      A("tegas", "Playoff itu keharusan. Semua orang di gedung ini tahu.", { team: 1, pro: 2, trust: 1, headline: `Manajer ${c.me.short}: "Playoff itu keharusan"` }),
      A("emosional", "Kami belum menunjukkan wajah asli kami. Fans pantas dapat lebih.", { fans: 1200, team: 1 }),
      A("santai", "Kalkulatornya saya titipkan ke analis.", { fans: 300, team: 1 }),
    ] } : null),
  (c) => (c.streak.n >= 3 ? { topic: "streakPre", cat: "manajer", w: 9, about: c.streak.won ? "rentetan kemenangan" : "rentetan kekalahan",
    text: c.streak.won ? [`${c.streak.n} kemenangan beruntun. Apa yang kamu takutkan dari tim yang sedang percaya diri?`, `Sudah ${c.streak.n} kali menang berturut-turut. Kalian merasa tak terkalahkan?`]
      : [`${c.streak.n} kekalahan beruntun. Apa yang kamu ubah minggu ini?`, `Bagaimana suasana ruang ganti setelah ${c.streak.n} kali kalah berturut-turut?`],
    answers: c.streak.won ? [
      A("tenang", "Kami tetap datang jam sembilan pagi dan bekerja seperti biasa.", { team: 1, pro: 1 }),
      A("tegas", "Kepercayaan diri itu hasil kerja. Saya tidak akan memintanya dikurangi.", { team: 2 }),
      A("emosional", "Nikmati saja! Momen seperti ini tidak datang setiap bulan.", { team: 2, fans: 1500, pro: -1 }),
      A("agresif", "Silakan coba hentikan kami.", { team: 2, mind: 1, claim: true, fans: 1500, headline: `${c.me.short} menantang: "Silakan coba hentikan kami"` }),
    ] : [
      A("tenang", "Tidak ada yang panik. Kami memperbaiki detail satu per satu.", { team: 2 }),
      A("tegas", "Latihan minggu ini jauh lebih keras. Tidak ada tempat yang aman.", { team: -1, pro: 2, trust: 1, follow: "changes", headline: `"Tidak ada tempat yang aman" di ${c.me.short}` }),
      A("emosional", "Pemain sakit hati, dan saya juga. Mereka akan bangkit.", { team: 3, fans: 800 }),
      A("agresif", "Saya sudah bosan kalah. Pemain tahu persis maksud saya.", { team: -3, pro: 2, fans: 500, headline: `Manajer ${c.me.short}: "Saya sudah bosan kalah"` }),
    ] } : null),
  // ---- own players
  (c) => {
    const p = [...c.five].sort((a, b) => recentForm(a) - recentForm(b))[0];
    if (!p || recentForm(p) > 0.92) return null;
    return { topic: "slump", cat: "pemain", w: 8, about: `performa ${p.handle}`, playerId: p.id,
      text: [`${p.handle} sedang menurun. Apakah dia tetap starter?`, `Rating ${p.handle} belakangan sekitar ${recentForm(p).toFixed(2)}. Apa yang terjadi dengannya?`, `Ada suara yang meminta ${p.handle} dicadangkan. Tanggapanmu?`],
      answers: [
        A("tenang", `${p.handle} punya kepercayaan penuh dari saya. Dia main.`, { player: 7, trust: -1, stance: "starter" }),
        A("emosional", "Dia anak yang bekerja paling keras di tim ini. Tolong beri dia waktu.", { player: 5, team: 1, fans: 500 }),
        A("tegas", "Semua pemain harus membuktikan diri, termasuk dia.", { player: -3, pro: 2, trust: 1, follow: "changes" }),
        A("agresif", "Standarnya lebih tinggi dari itu, dan dia tahu.", { player: -8, pro: 1, trust: 1, headline: `Manajer ${c.me.short} kritik keras ${p.handle}` }),
        A("tertutup", "Susunan pemain akan kalian lihat besok."),
      ] };
  },
  (c) => {
    const p = [...c.five].sort((a, b) => recentForm(b) - recentForm(a))[0];
    if (!p || recentForm(p) < 1.1) return null;
    return { topic: "star", cat: "pemain", w: 7, about: `performa ${p.handle}`, playerId: p.id,
      text: [`${p.handle} sedang luar biasa. Apa rahasianya?`, `Dengan rating sekitar ${recentForm(p).toFixed(2)}, apakah ${p.handle} pemain terbaik di posisinya saat ini?`, `Apakah ${c.me.short} terlalu bergantung pada ${p.handle}?`],
      answers: [
        A("emosional", `${p.handle} salah satu pemain terbaik di dunia saat ini.`, { player: 7, team: -1, follow: "worldclass", headline: `"Salah satu yang terbaik di dunia": pujian untuk ${p.handle}` }),
        A("tenang", "Kerja keras, dan tim yang membuat ruang untuknya.", { team: 2, player: 2 }),
        A("tegas", "Dia baru di awal. Saya masih menuntut lebih.", { player: p.hidden.ambisi >= 13 ? 4 : -2, pro: 1 }),
        A("santai", "Mungkin dia akhirnya tidur cukup.", { team: 1, player: 1, fans: 500 }),
      ] };
  },
  (c) => {
    const p = c.squad.find((x) => x.injuryUntil && x.injuryUntil > c.g.date);
    if (!p) return null;
    const mental = /burnout/i.test(p.injuryNote ?? "");
    return { topic: "injury", cat: "pemain", w: c.s.five?.includes(p.id) || c.me.starters.includes(p.id) ? 10 : 5, about: `kondisi ${p.handle}`, playerId: p.id,
      text: mental ? [`${p.handle} sedang rehat untuk kesehatan mental. Bagaimana keadaannya?`, "Apakah jadwal yang padat ikut berperan dalam absennya " + `${p.handle}?`]
        : [`${p.handle} absen karena cedera. Kapan bisa kembali?`, `Seberapa besar pengaruh absennya ${p.handle} ke rencana permainan?`],
      answers: [
        A("tenang", `Sesuai rencana medis dia kembali sekitar ${fmtShort(p.injuryUntil!)}. Kami tidak buru-buru.`, { player: 4, team: 1 }),
        A("emosional", "Kesehatan dia lebih penting dari hasil apa pun.", { player: 6, team: 2, fans: 800 }),
        A("tegas", "Yang menggantikan harus siap. Itu gunanya punya skuad.", { pro: 2, player: -1 }),
        A("tertutup", "Itu urusan medis, saya tidak akan membahasnya.", { player: 1 }),
      ] };
  },
  (c) => {
    const p = c.five.filter((x) => ageOn(x.birth, c.g.date) <= 19).sort((a, b) => a.birth < b.birth ? 1 : -1)[0];
    if (!p) return null;
    return { topic: "youngster", cat: "pemain", w: c.big ? 6 : 4, about: p.handle, playerId: p.id,
      text: [`${p.handle} baru ${ageOn(p.birth, c.g.date)} tahun dan sudah jadi starter. Apakah tidak terlalu cepat?`, `Bagaimana kamu menjaga ${p.handle} yang masih ${ageOn(p.birth, c.g.date)} tahun dari sorotan sebesar ini?`],
      answers: [
        A("tenang", "Umur tidak main di server. Dia di sini karena pantas.", { player: 5, team: 1 }),
        A("emosional", "Tugas kami menjaganya, dan pemain senior melakukannya dengan luar biasa.", { player: 4, team: 2 }),
        A("tegas", "Kalau dia cukup bagus untuk jadi starter, dia cukup dewasa untuk dinilai.", { player: -1, pro: 1 }),
        A("santai", "Yang susah itu bukan tekanan, tapi menyuruhnya tidur sebelum tengah malam.", { player: 2, fans: 900 }),
      ] };
  },
  (c) => {
    const p = c.squad.find((x) => c.s.joined?.[x.id] && c.since(c.s.joined[x.id]) <= 40);
    if (!p) return null;
    const plays = c.me.starters.includes(p.id);
    return { topic: "newface", cat: "pemain", w: 8, about: p.handle, playerId: p.id,
      text: plays ? [`${p.handle} baru bergabung ${c.since(c.s.joined![p.id])} hari. Sudah menyatu dengan sistem kalian?`, `Bagaimana komunikasi di server sejak ${p.handle} datang?`] : [`Kapan kita akan melihat ${p.handle} dimainkan?`, `${p.handle} belum masuk lima utama. Ada masalah adaptasi?`],
      answers: [
        A("tenang", "Adaptasi butuh waktu, dan perkembangannya sesuai harapan.", { player: 3, team: 1 }),
        A("emosional", "Rasanya dia sudah bertahun-tahun di sini. Tim langsung menyukainya.", { player: 5, team: 1, fans: 500 }),
        A("tegas", plays ? "Dia didatangkan untuk langsung berdampak. Itu yang saya tuntut." : "Tempat di tim ini harus direbut, bukan diberikan.", { player: -2, pro: 2, trust: 1 }),
        plays ? A("tertutup", "Nilai sendiri besok.") : A("tenang", "Dia akan dapat menit bermain. Pegang kata-kata saya.", { player: 4, promise: "minutes" }),
      ] };
  },
  // ---- tactics
  (c) => {
    const weak = [...(c.g.mapPool ?? [])].map((m) => [m, c.me.tactics.familiarity[m] ?? 50] as const).sort((a, b) => a[1] - b[1])[0];
    if (!weak || weak[1] >= 45) return null;
    const nm = mapName(weak[0]);
    return { topic: "weakmap", cat: "taktik", w: 7, about: `map ${nm}`,
      text: [`Kalian jarang terlihat meyakinkan di ${nm}. Akan terus di-ban?`, `Lawan pasti melirik ${nm} saat veto. Seberapa siap kalian di sana?`],
      answers: [
        A("tenang", "Kami tahu di mana harus berkembang, dan itu sedang dikerjakan.", { team: 1, pro: 1 }),
        A("tegas", `Silakan pilih ${nm}. Kami punya sesuatu untuk mereka.`, { team: 2, mind: 1, fans: 600 }),
        A("santai", "Kamu mau bantu tulis veto kami? Analis saya bisa tersinggung.", { fans: 700, team: 1 }),
        A("tertutup", "Veto kami tidak dibahas di ruangan ini.", { pro: 1 }),
      ] };
  },
  (c) => {
    const f = [...c.g.fixtures].filter((x) => x.result && c.g.reports[x.id]).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!f || c.since(f.date) > 30) return null;
    let atk = 0, def = 0, na = 0, nd = 0;
    const us = f.home === c.me.id ? 0 : f.away === c.me.id ? 1 : -1;
    if (us < 0) return null;
    for (const m of c.g.reports[f.id].maps) for (const r of m.rounds) { if (r.attacker === us) { na++; if (r.winner === us) atk++; } else { nd++; if (r.winner === us) def++; } }
    const a = atk / Math.max(1, na), d = def / Math.max(1, nd);
    if (Math.abs(a - d) < 0.14 || na + nd < 20) return null;
    const bad = a < d ? "attack" : "defense";
    return { topic: "sides", cat: "taktik", w: 7, about: `sisi ${bad}`,
      text: [`Di laga terakhir kalian cuma menang ${pct(Math.min(a, d))} ronde di sisi ${bad}, sementara sisi sebaliknya ${pct(Math.max(a, d))}. Kenapa timpang?`, `Sisi ${bad} kalian terlihat macet, hanya ${pct(Math.min(a, d))} ronde dimenangkan. Apa penyebabnya?`],
      answers: [
        A("tenang", "Eksekusinya terlambat satu dua detik. Itu bisa dilatih.", { team: 1, pro: 1 }),
        A("tegas", "Rencananya kurang bagus, dan itu tanggung jawab saya. Sudah kami ganti.", { team: 2, rep: 1 }),
        A("agresif", "Pemain harus berani ambil keputusan. Saya tidak bisa menekan tombolnya untuk mereka.", { team: -3, pro: 1, headline: `Manajer ${c.me.short}: "Saya tidak bisa menekan tombolnya untuk mereka"` }),
        A("tertutup", "Lawan kami juga membaca beritamu, jadi saya lewat."),
      ] };
  },
  (c) => {
    const lag = jetlagHours(c.g, c.me, c.f.date);
    if (!c.comp?.host || lag < 2) return null;
    return { topic: "travel", cat: "klub", w: 7, about: "jet lag",
      text: [`Perjalanan ke ${c.comp.host.city} panjang. Pemainmu sudah pulih dari jet lag?`, `Beda waktunya jauh dengan markas kalian. Apakah persiapan di ${c.comp.host.city} terlalu mepet?`],
      answers: [
        A("tenang", "Kami atur jam tidur sejak sebelum berangkat. Tidak ada alasan.", { team: 1, pro: 1 }),
        A("santai", "Kalau ada pemain menguap di kamera, tolong jangan di-zoom.", { team: 1, fans: 900 }),
        A("agresif", "Jadwal seperti ini tidak masuk akal, dan penyelenggara tahu itu.", { team: 1, rep: -1, fans: 800, headline: `Manajer ${c.me.short} protes jadwal di ${c.comp.host.city}` }),
        A("tegas", "Kami datang untuk menang, bukan untuk mengeluh soal pesawat.", { team: 2, pro: 1 }),
      ] };
  },
];


export const POST: Gen[] = [
  (c) => {
    const x = c.facts, sc = x?.score ?? "";
    return c.won ? { topic: "win", cat: "laga", w: 100, must: true, about: `kemenangan atas ${c.opp.short}`,
      text: c.upset ? [`Kemenangan ${sc} yang mengejutkan atas ${c.opp.name}! Apa kuncinya?`, `Hampir tidak ada yang menjagokan kalian lawan ${c.opp.name}. Kamu sendiri kaget?`]
        : [`Menang ${sc} atas ${c.opp.name}. Apa kunci kemenangan hari ini?`, `${sc} atas ${c.opp.short}. Seberapa puas kamu dengan permainannya, bukan cuma skornya?`, `Selamat atas kemenangan lawan ${c.opp.name}. Bagian mana yang paling kamu suka?`],
      answers: [
        A("tenang", ["Kami menjalankan rencana dengan disiplin. Kredit untuk pemain.", "Persiapan minggu ini terlihat di server. Itu yang membuat saya senang."], { team: 3 }),
        A("emosional", ["Saya bangga sekali dengan tim ini!", "Lihat wajah mereka tadi. Untuk itulah kami bekerja."], { team: 4, fans: 2000, pro: -1 }),
        A("agresif", ["Sekarang semua orang tahu siapa kami.", "Untuk yang meragukan kami: silakan cari topik lain."], { team: 2, fans: 2500, rep: 1, headline: `${c.me.short}: "Sekarang semua orang tahu siapa kami"` }),
        A("tegas", "Bagus, tapi masih ada ronde yang kami buang. Besok kami bahas.", { team: 1, pro: 2 }),
        A("santai", "Belum sempurna, tapi kami ambil kemenangannya.", { team: 1, fans: 300 }),
      ] } : { topic: "loss", cat: "laga", w: 100, must: true, about: `kekalahan dari ${c.opp.short}`,
      text: c.upset ? [`Kalah ${sc} dari ${c.opp.name}, padahal kalian diunggulkan. Apa yang terjadi?`, `Kekalahan dari ${c.opp.name} mengejutkan banyak orang. Kalian meremehkan mereka?`]
        : [`Kalah ${sc} dari ${c.opp.name}. Apa yang salah?`, `Hasil ${sc} hari ini. Di momen mana laga ini lepas dari kalian?`, `${c.opp.short} keluar sebagai pemenang. Apa yang mereka lakukan lebih baik?`],
      answers: [
        A("tenang", ["Tanggung jawab ada di saya. Kami akan perbaiki.", "Persiapan saya kurang tepat hari ini. Jangan salahkan pemain."], { team: 4, trust: -1 }),
        A("tegas", ["Standar kami lebih tinggi dari ini. Pemain tahu itu.", "Kami tidak menjalankan rencana. Itu akan dibicarakan malam ini juga."], { team: -1, pro: 3, trust: 1 }),
        A("agresif", ["Penampilan memalukan. Tidak bisa diterima.", "Kalau begini terus, akan ada yang duduk di bangku cadangan."], { team: -5, pro: 2, trust: 1, fans: 500, follow: "changes", headline: `Manajer ${c.me.short} murka setelah kalah dari ${c.opp.short}` }),
        A("emosional", "Ini menyakitkan. Maaf untuk semua fans yang begadang menonton kami.", { team: 1, fans: 1500, pro: -1 }),
        A("santai", `${c.opp.short} main bagus. Kadang memang begitu.`, { team: 1, fans: -1000, trust: -1 }),
      ] };
  },
  // ---- the story of the match
  (c) => {
    const w = c.facts?.swing;
    if (!w) return null;
    return w.ours ? { topic: "comeback", cat: "laga", w: 12, about: `comeback di ${w.map}`,
      text: [`Kalian tertinggal ${w.from} di ${w.map} lalu membalikkannya jadi ${w.to}. Apa yang kamu katakan saat timeout?`, `Dari ${w.from} jadi ${w.to} di ${w.map}. Kapan kamu yakin laga itu bisa dibalik?`],
      answers: [
        A("tenang", "Saya cuma minta mereka bernapas dan menang satu ronde dulu.", { team: 3, rep: 1 }),
        A("emosional", "Tim ini tidak kenal menyerah. Merinding melihatnya.", { team: 4, fans: 2000 }),
        A("santai", "Saya bilang: kalau kalah, kalian yang jelaskan ke ibu saya.", { team: 2, fans: 1500, headline: `Rahasia comeback ${c.me.short}: "Kalian yang jelaskan ke ibu saya"` }),
        A("tegas", `Kami seharusnya tidak pernah tertinggal ${w.from}. Itu yang saya ingat.`, { team: -1, pro: 2, trust: 1 }),
      ] } : { topic: "collapse", cat: "laga", w: 13, about: `keunggulan yang hilang di ${w.map}`,
      text: [`Kalian sempat unggul ${w.from} di ${w.map} sebelum kalah ${w.to}. Bagaimana itu bisa terjadi?`, `Keunggulan ${w.from} di ${w.map} hilang begitu saja. Ini masalah mental?`],
      answers: [
        A("tenang", "Kami berhenti melakukan hal yang membuat kami unggul. Itu bisa diperbaiki.", { team: 1, pro: 1 }),
        A("tegas", "Timeout saya terlambat. Itu kesalahan saya, bukan pemain.", { team: 3, rep: 1, trust: -1 }),
        A("agresif", "Kami panik. Tim yang mau juara tidak boleh panik.", { team: -4, pro: 2, trust: 1, headline: `"Kami panik": ${c.me.short} buang keunggulan ${w.from} di ${w.map}` }),
        A("emosional", "Saya juga masih mencari jawabannya. Malam ini berat.", { team: 1, fans: 500, rep: -1 }),
      ] };
  },
  (c) => {
    const b = c.facts?.best;
    if (!b || !c.won) return null;
    return { topic: "star", cat: "pemain", w: 9, about: `penampilan ${b.p.handle}`, playerId: b.p.id,
      text: [`${b.p.handle} tampil dominan dengan ${b.k} kill dan ACS ${b.acs}. Komentarmu?`, `ACS ${b.acs} dari ${b.p.handle}. Apakah ini penampilan terbaiknya untukmu?`, `Semua orang membicarakan ${b.p.handle} hari ini. Kamu juga?`],
      answers: [
        A("emosional", `Itu penampilan kelas dunia dari ${b.p.handle}.`, { player: 7, team: -1, follow: "worldclass", headline: `${b.p.handle} disebut kelas dunia oleh manajernya` }),
        A("tenang", "Dia bagus, tapi ini kemenangan tim.", { team: 2, player: 2 }),
        A("tegas", "Itu standar yang saya harapkan darinya setiap laga.", { player: 1, pro: 1 }),
        A("santai", "Jangan ditulis besar-besar, nanti dia minta naik gaji.", { player: 3, fans: 900, team: 1 }),
      ] };
  },
  (c) => {
    const x = c.facts?.worst;
    if (!x || c.won) return null;
    return { topic: "blame", cat: "pemain", w: 9, about: `penampilan ${x.p.handle}`, playerId: x.p.id,
      text: [`${x.p.handle} terlihat kesulitan hari ini, ${x.k} kill dan ${x.d} kali mati. Apakah dia mengecewakan?`, `ACS ${x.acs} untuk ${x.p.handle}. Tempatnya di tim utama masih aman?`],
      answers: [
        A("tenang", "Kami menang dan kalah sebagai tim. Saya tidak akan menunjuk satu orang.", { player: 6, team: 1 }),
        A("emosional", `Saya akan berdiri di depan ${x.p.handle} setiap kali. Dia tetap starter saya.`, { player: 8, team: 1, trust: -1, stance: "starter" }),
        A("tegas", `${x.p.handle} tahu dia bisa lebih baik.`, { player: -3, pro: 1 }),
        A("agresif", "Ya. Itu bukan level yang bisa diterima.", { player: -10, team: -2, trust: 1, follow: "changes", headline: `Manajer ${c.me.short} salahkan ${x.p.handle}` }),
        A("tertutup", "Itu akan dibahas di ruang tim, bukan di sini.", { player: 1 }),
      ] };
  },
  (c) => {
    const o = c.facts?.oppBest;
    if (!o || c.won || o.acs < 230) return null;
    return { topic: "oppHero", cat: "laga", w: 7, about: o.p.handle, oppId: c.opp.id, playerId: o.p.id,
      text: [`${o.p.handle} mencetak ACS ${o.acs} melawan kalian. Kenapa tidak ada yang bisa menghentikannya?`, `Kalian tahu ${o.p.handle} berbahaya, tapi dia tetap bebas sepanjang laga. Rencananya gagal?`],
      answers: [
        A("tenang", "Dia main luar biasa. Kami perlu lebih rapat dalam trade.", { team: 1, pro: 1 }),
        A("tegas", "Rencananya ada, pelaksanaannya tidak.", { team: -2, pro: 2 }),
        A("santai", "Kalau kamu tahu caranya, lowongan analis masih terbuka.", { fans: 800, team: 1 }),
        A("agresif", "Sekali main bagus belum berarti apa-apa. Kita lihat pertemuan berikutnya.", { mind: 1, rep: -1, headline: `Manajer ${c.me.short} tidak terkesan dengan ${o.p.handle}` }),
      ] };
  },
  (c) => {
    const x = c.facts;
    if (!x || Math.abs(x.fk) < 6) return null;
    const good = x.fk > 0;
    return { topic: "openings", cat: "taktik", w: 7, about: "duel pembuka",
      text: good ? [`Selisih first blood kalian +${x.fk}. Itu memang rencananya?`, `Kalian menang ${x.fk} duel pembuka lebih banyak dari ${c.opp.short}. Dari mana datangnya?`] : [`Selisih first blood kalian ${x.fk}. Sulit menang kalau terus main empat lawan lima, bukan?`, `Kalian kalah ${-x.fk} duel pembuka lebih banyak dari ${c.opp.short}. Ini soal aim atau posisi?`],
      answers: [
        A("tenang", good ? "Info di awal ronde dibaca dengan baik. Duelnya jadi menguntungkan." : "Lebih ke posisi. Kami terlalu sering mengintip sendirian.", { team: 1, pro: 1 }),
        A("tegas", good ? "Kami melatih itu setiap hari. Ini bukan kebetulan." : "Itu angka yang buruk dan minggu depan harus berubah.", { team: good ? 2 : -1, pro: 2 }),
        A("emosional", good ? "Entry kami tidak kenal takut hari ini!" : "Rasanya setiap pintu yang kami buka ada orangnya.", { team: good ? 2 : 0, fans: 500 }),
        A("tertutup", "Biar tim analis lawan yang menghitung."),
      ] };
  },
  (c) => {
    const x = c.facts;
    if (!x || (x.clutch[0] < 3 && x.clutch[1] < 3)) return null;
    const good = x.clutch[0] >= x.clutch[1];
    return { topic: "clutches", cat: "taktik", w: 6, about: "ronde clutch",
      text: good ? [`${x.clutch[0]} clutch dimenangkan hari ini. Itu keberuntungan atau ketenangan?`] : [`${c.opp.short} memenangkan ${x.clutch[1]} clutch melawan kalian. Kenapa ronde yang sudah unggul sering lepas?`],
      answers: [
        A("tenang", good ? "Pemain tahu apa yang harus dilakukan saat tinggal sendirian. Itu dilatih." : "Kami terlalu buru-buru saat sudah unggul jumlah.", { team: 1, pro: 1 }),
        A("santai", good ? "Jantung saya yang membayar harganya." : "Saya hampir menutup mata di dua ronde terakhir.", { team: 1, fans: 800 }),
        A("tegas", good ? "Mental juara. Itu saja." : "Unggul jumlah harus jadi ronde. Titik.", { team: good ? 2 : -1, pro: 1 }),
      ] };
  },
  (c) => {
    const x = c.facts?.flop;
    if (!x) return null;
    return { topic: "flop", cat: "taktik", w: 8, about: `map ${x.map}`,
      text: [`${x.score} di ${x.map}. Apa yang terjadi di map itu?`, `Skor ${x.score} di ${x.map} sulit dijelaskan. Kenapa kalian memainkannya?`],
      answers: [
        A("tenang", "Lawan membaca default kami dari ronde pertama. Kami akan menata ulang.", { team: 1, pro: 1 }),
        A("tegas", `${x.map} belum layak dimainkan di level ini. Itu catatan untuk staf dan saya.`, { rep: 1, pro: 1 }),
        A("santai", "Map apa? Saya sudah menghapusnya dari ingatan.", { team: 1, fans: 800, trust: -1 }),
        A("agresif", "Pemain tidur di map itu. Saya sampaikan ke mereka dengan kata-kata yang tidak bisa kamu cetak.", { team: -4, pro: 1, fans: 600, headline: `Ruang ganti ${c.me.short} panas setelah ${x.score} di ${x.map}` }),
      ] };
  },
  (c) => {
    const m = c.facts?.maps ?? [];
    const last = m[m.length - 1];
    if (!last || !/^(2-1|1-2|3-2|2-3)$/.test(c.facts!.score) || Math.abs(last.us - last.them) > 3) return null;
    return { topic: "decider", cat: "laga", w: 7, about: `map penentu ${last.map}`,
      text: [`Map penentu ${last.map} berakhir ${last.us}-${last.them}. Seberapa tipis batasnya hari ini?`, `Laga selesai di map terakhir, ${last.us}-${last.them}. Apa yang membedakan kedua tim?`],
      answers: [
        A("tenang", "Dua tiga ronde ekonomi. Di level ini memang setipis itu.", { team: 1 }),
        A("emosional", "Saya kehilangan suara, dan mungkin beberapa tahun umur.", { team: 2, fans: 1200 }),
        A("tegas", c.won ? "Kami menginginkannya lebih dari mereka." : "Laga seperti ini harus kami menangkan. Tidak ada alasan.", { team: c.won ? 2 : -1, pro: 1 }),
      ] };
  },
  // ---- what it means
  (c) => {
    const final = /^(Grand )?Final$/.test(c.f.round);
    const pl = c.comp?.placings?.[c.me.id] ?? (final ? (c.won ? "Juara" : "2") : undefined);
    if (!pl || !c.comp || c.f.group || (pl !== "Juara" && (c.won || c.next))) return null;
    if (pl === "Juara") return { topic: "champions", cat: "manajer", w: 60, must: true, about: "gelar juara",
      text: [`Juara ${c.comp.name}! Apa yang pertama kali terlintas di kepalamu?`, `${c.me.name} mengangkat trofi ${c.comp.short}. Ini gelar untuk siapa?`],
      answers: [
        A("emosional", "Untuk semua orang yang percaya saat belum ada alasan untuk percaya.", { team: 4, fans: 5000, rep: 1, headline: `Air mata dan trofi: ${c.me.short} juara ${c.comp.short}` }),
        A("tenang", "Pemain dan staf yang memenangkannya. Saya cuma menulis catatan.", { team: 4, rep: 1 }),
        A("tegas", "Ini baru yang pertama dari sekian banyak.", { team: 3, fans: 3000, trust: 1, headline: `Manajer ${c.me.short}: "Ini baru yang pertama"` }),
        A("agresif", "Tolong baca lagi prediksi kalian di awal turnamen.", { team: 3, fans: 3500, rep: -1, headline: `Manajer ${c.me.short} balas para pengkritik setelah juara` }),
      ] };
    return { topic: "eliminated", cat: "manajer", w: 30, must: true, about: `akhir perjalanan di ${c.comp.short}`,
      text: [`Perjalanan kalian di ${c.comp.name} berakhir. Ini sukses atau kegagalan?`, `${c.me.short} tersingkir dari ${c.comp.short}. Apa yang kurang untuk melangkah lebih jauh?`],
      answers: [
        A("tenang", "Kami pulang dengan pelajaran yang jelas. Itu ada harganya.", { team: 2 }),
        A("tegas", "Kegagalan. Kami datang untuk trofi, bukan untuk pengalaman.", { team: -1, pro: 2, trust: 1, headline: `Manajer ${c.me.short}: "Ini kegagalan"` }),
        A("emosional", "Sakit, tapi saya tidak akan menukar tim ini dengan tim lain.", { team: 4, fans: 1500 }),
        A("agresif", "Beberapa orang perlu bertanya pada diri sendiri apakah mereka mau ini.", { team: -5, pro: 2, follow: "changes", headline: `Tanda tanya di ${c.me.short} setelah tersingkir dari ${c.comp.short}` }),
      ] };
  },
  (c) => {
    if (!c.next) return null;
    const { f, opp: o } = c.next;
    return { topic: "next", cat: "laga", w: 5, about: `laga berikutnya lawan ${o.short}`, oppId: o.id,
      text: [`Berikutnya ${o.name}. Bagaimana persiapannya?`, `Kalian bertemu ${o.name} pada ${fmtShort(f.date)}. Apa yang harus berubah dari hari ini?`, `Cepat sekali, ${o.short} sudah menunggu. Fokusmu ke mana dulu?`],
      answers: [
        A("tenang", "Satu laga dalam satu waktu. Kami mulai analisis besok.", { team: 1 }),
        A("tegas", `Kami akan siap. ${o.short} harus khawatir soal kami.`, { team: 2, fans: 1000 }),
        A("santai", "Pertama, istirahat dulu. Setelah itu baru mikir.", { team: 2, pro: -1 }),
        A("tertutup", "Saya baru selesai satu laga. Tanya lagi nanti."),
      ] };
  },
  (c) => (c.streak.n >= 3 ? { topic: "streakPost", cat: "manajer", w: 11, about: c.streak.won ? "rentetan kemenangan" : "rentetan kekalahan",
    text: c.streak.won ? [`Itu kemenangan ke-${c.streak.n} berturut-turut. Sampai di mana batas tim ini?`, `${c.streak.n} menang beruntun. Boleh kita mulai bicara gelar?`]
      : [`Itu kekalahan ke-${c.streak.n} berturut-turut. Kamu masih orang yang tepat untuk tim ini?`, `${c.streak.n} kalah beruntun. Apa yang kamu katakan ke fans malam ini?`],
    answers: c.streak.won ? [
      A("tenang", "Besok semua mulai dari nol lagi. Itu pesan saya ke pemain.", { team: 1, pro: 1 }),
      A("tegas", "Boleh. Kami mengejar gelar, dan saya tidak malu mengatakannya.", { team: 3, fans: 2500, ...(c.comp && !c.comp.tier2 && c.comp.status !== "done" ? { stance: "title" as const } : {}), headline: `${c.me.short} terang-terangan mengejar gelar` }),
      A("santai", "Batasnya mungkin kapasitas lemari piala.", { team: 1, fans: 1500 }),
    ] : [
      A("tenang", "Saya mengerti pertanyaannya. Jawabannya ada di pekerjaan kami minggu ini.", { team: 1 }),
      A("tegas", "Ya. Saya yang membawa tim ini masuk, saya juga yang membawanya keluar.", { team: 2, trust: 1, follow: "job" }),
      A("emosional", "Untuk fans: marah saja ke saya, jangan ke pemain.", { team: 4, fans: 1500, headline: `Manajer ${c.me.short} ke fans: "Marah saja ke saya"` }),
      A("agresif", "Pertanyaan yang gampang ditulis dari kursi empuk.", { rep: -1, fans: 400, headline: `Manajer ${c.me.short} semprot wartawan` }),
      A("tertutup", "Lanjut ke pertanyaan berikutnya.", { fans: -800 }),
    ] } : null),
  (c) => {
    const bench = c.squad.filter((p) => !c.me.starters.includes(p.id) && !(p.injuryUntil && p.injuryUntil > c.g.date) && p.reputation >= 35).sort((a, b) => b.reputation - a.reputation)[0];
    if (!bench) return null;
    return { topic: "bench", cat: "pemain", w: c.won ? 3 : 7, about: `situasi ${bench.handle}`, playerId: bench.id,
      text: c.won ? [`${bench.handle} kembali duduk di bangku cadangan. Bagaimana posisinya?`] : [`${bench.handle} hanya menonton kekalahan ini. Tidak terpikir untuk memainkannya?`, `Fans meneriakkan nama ${bench.handle}. Kapan dia dapat kesempatan?`],
      answers: [
        A("tenang", "Dia akan dapat kesempatan, dan segera.", { player: 4, promise: "minutes" }),
        A("tegas", "Tempat di tim ini direbut di latihan, bukan di media sosial.", { player: -4, pro: 1 }),
        A("emosional", "Dia profesional luar biasa. Tidak main itu berat, dan dia tetap mendorong yang lain.", { player: 5, team: 1 }),
        A("agresif", "Kalau ada yang tidak betah, pintunya tidak dikunci.", { player: -9, team: -1, headline: `Pesan dingin manajer ${c.me.short} untuk ${bench.handle}` }),
      ] };
  },
  (c) => {
    const tired = [...c.five].sort((a, b) => b.fatigue - a.fatigue)[0];
    if (!tired || tired.fatigue < 55) return null;
    const near = c.next && c.next.f.date <= addDays(c.g.date, 5);
    return { topic: "fatigue", cat: "klub", w: 6, about: "kelelahan pemain", playerId: tired.id,
      text: [`${tired.handle} terlihat habis di akhir laga. Kamu memforsir pemainmu?`, `Pemain tampak lelah${near ? " dan laga berikutnya tinggal hitungan hari" : ""}. Perlu istirahat?`],
      answers: [
        A("tenang", "Kami memantau beban mereka setiap hari. Jadwal latihan akan disesuaikan.", { player: 2, team: 1 }),
        A("emosional", "Mereka sudah memberi segalanya. Besok tidak ada yang boleh menyentuh mouse.", { team: 3, trust: -1 }),
        A("tegas", "Semua tim di level ini lelah. Yang kuat bertahan.", { team: -1, pro: 2, trust: 1 }),
      ] };
  },
];

