# VM26 Manager (UI)

Game manajemen tim VALORANT untuk dimainkan sendiri, dibangun dari GDD proyek. Ini aplikasi
web (Vite + React + TypeScript) yang memuat seluruh lapisan manajemen; round dimainkan oleh
engine Python mode Cepat (`engine/antistrat/quick`) lewat API kecil, dengan simulator
TypeScript sebagai cadangan kalau API tidak jalan.

## Menjalankan

```bash
# 1) engine (opsional tapi disarankan)
cd engine
pip install -e .
uvicorn antistrat.quick.service:app --port 8000

# 2) UI
cd manager
npm install
npm run dev          # http://localhost:5173, /api diproksikan ke :8000
```

Tanpa langkah 1, match hari pertandingan tetap jalan memakai simulator TypeScript, dan layar
match menampilkan engine mana yang dipakai. Match AI vs AI selalu memakai simulator TypeScript
supaya memajukan waktu tetap cepat.

```bash
npm test             # kalibrasi simulator TS + simulasi satu musim penuh
npm run build
```

### Versi desktop (Electron)

```bash
cd manager/desktop
npm install
npm start            # build web lalu buka jendela desktop
npm run dist:win     # installer Windows (.exe, NSIS); juga dist:mac / dist:linux
```

Aplikasi desktop menyajikan hasil build dari server lokal di port tetap (47826) supaya save tetap
di tempat yang sama, dan meneruskan `/api` ke engine Python di `:8000` kalau jalan. Set
`VM26_ENGINE_DIR=<repo>/engine` supaya engine ikut dinyalakan otomatis; tanpa itu game memakai
simulator TypeScript.

### Save ke file

Save tersimpan di IndexedDB browser/aplikasi (dunia asli beberapa MB, melebihi batas localStorage;
save lama dari localStorage tetap terbaca dan pindah otomatis), dan bisa diekspor jadi file `.vm26.json` (tombol Ekspor di
sidebar atau di daftar save) lalu diimpor lagi dari menu utama, untuk backup atau pindah perangkat.

### Dunia asli (database 2027)

Karier baru memakai database asli secara default: 333 tim dan 1.573 pemain dari pipeline
`engine/antistrat/players` (Liquipedia CC-BY-SA 3.0, vlr.gg, Riot VCT Global Contract Database),
lengkap dengan CA/PA, atribut, peran, agent, kontrak, gaji, reputasi, fans, fasilitas, saldo, staf, dan
statistik karier. Pilihan "Dunia fiktif" masih tersedia.

- Liga VCT 12 tim per region: partner 2027 dulu, lalu organisasi terkuat lain (ditandai "mengisi slot").
- Roster offseason yang belum lengkap diisi pemain tier 2 terbaik di regionnya (sampai 6 pemain).
- Klub tier 2 dengan 3–4 pemain dilengkapi talenta Premier; klub dengan kurang dari 3 pemain bubar
  dan pemainnya jadi tanpa tim.
- Skala CA mengikuti database (tier 1 median ~153, tier 2 ~105); ekspektasi rating, nilai pasar,
  tuntutan gaji, dan bintang sudah dikalibrasi ulang.
- Perbarui data setelah pipeline dijalankan ulang (mis. tiap jendela transfer):
  `python3 scripts/build_realdb.py [folder data]` menulis `src/game/data/realdb.json`. Save lama tidak
  berubah; karier baru memakai data terbaru.

## Isi

| Layar | Isi |
| --- | --- |
| Menu utama | Karier baru (pilih liga dan organisasi fiktif), lanjutkan, daftar save, hapus save |
| Home | Match berikutnya, klasemen grup, hasil terakhir, status skuad, berita |
| Inbox | Pesan owner, Riot, staf, scout, pemain; tawaran transfer bisa diterima/ditolak |
| Roster | Starter (maks. 5), atribut, kontrak & planner, kepatuhan aturan (4 lokal, umur 18, ukuran roster) |
| Profil pemain | 20 atribut (rentang untuk pemain yang belum dikenal), peran, agent pool, map, kepribadian, kontrak, statistik, tren CA, fokus latihan, asal-usul regen |
| Strategi | Komposisi agent per map, prioritas pick-ban, slider identitas tim, playbook per map/side, instruksi pemain |
| Training | Jadwal mingguan 7×2 sesi, intensitas, unit perhatian coach, fatigue, cedera |
| Dynamics | Heatmap chemistry per pasangan, hierarki & lingkaran inti, bahasa, konflik peran |
| Staf | Staf per peran dengan atribut; bursa ratusan staf (tier 1-3) dengan filter, minat, gaji lokal; rekrut staf klub lain dengan kompensasi; tugas scout |
| Scouting | Database pemain dengan pengetahuan scout, rentang kemampuan & potensi, shortlist |
| Transfer | Jendela & roster lock, tawaran masuk, pemain dijual, agen bebas, berita bursa |
| Jadwal | Kalender bulanan VCT dengan match, event, dan roster lock |
| Kompetisi | Grup, jadwal & hasil, playoff, hadiah, Championship Points untuk keempat liga; Masters dengan Swiss stage, Champions dengan empat grup GSL; playoff double elimination |
| Data Hub | Statistik tim kita dari laporan match, tabel pemain liga, tabel tim |
| Keuangan | Arus kas bulanan, pemasukan/pengeluaran per kategori, proyeksi setahun, sponsor, buku besar |
| Akademi | Skuad akademi, kandidat remaja, Challengers bulanan, promosi ke tim utama, upgrade level |
| Organisasi & Owner | Target owner berlapis, kepercayaan owner, permintaan ke owner (dana, fasilitas, target), mood fans, reputasi liga |
| Bandingkan | Dua pemain berdampingan: atribut (rentang kalau belum di-scout), peran, map, statistik |
| Hari pertandingan | Lineup + cek aturan → pick-ban interaktif → "Pimpin dari bangku" (round per round, rencana round, timeout) atau "Tonton saja" → box score |

## Sistem yang sudah jalan

- Format turnamen: Kickoff 12 tim triple elimination (empat unggulan langsung ke perempat final
  upper; juara upper, middle, dan lower lolos ke Masters). Masters: Swiss stage lalu playoff 8 tim
  double elimination dengan grand final Bo5.
- Challengers (dunia asli): liga tier 2 per subregion, dua split + playoff, Ascension per region,
  juara Ascension promosi ke liga VCT dan tim non-partner terlemah terdegradasi.

- Perkembangan mingguan = umur × celah ke PA × (50% latihan + 30% pengalaman match + 20% performa)
  × morale/hasil. Pengalaman dihitung per map dan diberi bobot level (Champions 2.0, Masters 1.6,
  liga 1.0, Challengers 0.35, scrim 0.2). Performa = rating map dari box score dibanding ekspektasi
  dari CA; main di atas ekspektasi mempercepat perkembangan dan menaikkan morale. Profil statistik
  mengarahkan atribut yang tumbuh (first kill → aim/reaksi, KAST → teamwork/positioning, clutch →
  composure). Menang final menaikkan big match; kalah telak di panggung besar menggoyang pemain
  bertemperamen rendah. PA bisa bergeser maksimal ±5 seumur karier dari performa yang konsisten,
  diperkecil dengan bobot n/(n+40) map. Penurunan mekanik mulai 26, breakthrough bulanan.
  Kurva umur dari data asli (akar dari kenaikan rating per musim relatif umur 21).
- Pensiun tiap akhir musim: peluang dasar per umur dari data asli (24: 2%, 26: 10%, 28: 25%, 31+:
  50%), naik kalau tanpa tim, kemampuan turun, ambisi rendah, sering cedera; turun kalau starter di
  tim besar atau baru juara. Juli ada peringatan di Inbox; bujuk atau kontrak baru menurunkan
  peluangnya. Mantan IGL/pemimpin bisa masuk pasar staf, pemain populer jadi streamer, sebagian rehat
  dan bisa comeback.
- Regen di keempat region tiap musim (34 di region kamu, 24 di region lain, ditambah satu per pemain
  pro yang pensiun) dari Premier, akademi klub (termasuk AI), Game Changers, dan pindahan FPS lain
  (aim jadi, taktik mentah); sekitar 1 dari 14 berpotensi bintang.
- Sirkuit open qualifier: prospek tanpa kontrak membentuk squad (maks 5) yang terbentuk, terisi, dan
  bubar tiap bulan; anggota squad dapat map kompetitif tiap minggu sehingga berkembang lebih cepat.
  Juara open qualifier bulanan di region kamu masuk berita dan lebih dikenal scout.
- Tidak semua prospek tembus pro. Akhir musim, yang stagnan, makin tua tanpa kontrak, atau kalah
  bersaing di region yang terlalu ramai bisa pensiun dini, atau rehat 1–2 musim (kuliah/kerja) lalu
  mungkin comeback. Ukuran dunia stabil di sekitar 650 pemain.
- Tim yang tinggal kurang dari 5 pemain otomatis mengontrak pemain darurat satu tahun.
- Atribut efektif per map = atribut + modifier morale, kemahiran map & agent, kekuatan patch,
  chemistry, fatigue, familiaritas playbook, dan head coach. Modifier ini yang dikirim ke engine.
- Transfer & kontrak: respons klub (buyout, starter, gaya AI), keputusan pemain pakai skor GDD
  (uang, ambisi × reputasi, menit main, lokasi, loyalitas), gaji minimum, visa 2–8 minggu untuk impor,
  roster lock, bid AI untuk pemainmu, AI mengisi roster dari agen bebas.
- Kalender Ruleset A: Kickoff, Stage 1, Stage 2 (grup Bo3 + playoff Bo3/Bo5), Championship Points,
  pergantian musim dengan regen 16–18 tahun.
- Keempat liga (Pacific, EMEA, Americas, China, 12 tim per liga) dimainkan penuh di belakang layar,
  dengan Championship Points masing-masing.
- Masters ×2: 12 tim (3 per liga). Juara Stage tiap liga langsung ke playoff; delapan lainnya main
  Swiss stage Bo3 (2 menang lolos, 2 kalah gugur), lalu playoff gugur 8 tim dengan final Bo5.
- Champions: 16 tim (4 per liga: finalis Stage 2 + dua teratas Championship Points) dalam empat grup
  GSL (satu tim per liga di tiap grup, Bo3, kalah dua kali gugur). Dua teratas tiap grup masuk playoff
  double elimination 8 tim; juara grup lawan runner-up grup lain, grand final Bo5.
- Patch meta tiap tiga bulan (buff/nerf agent). Karier manajer: reputasi, dipecat tanpa game over,
  tawaran kerja dari klub lain.
- Slider identitas tim masuk ke kedua engine sebagai keunggulan duel per sisi yang saling melawan
  (tempo vs agresi defense, lurk vs rotasi, utility selaras tempo), plus ambang force buy, jarak trade
  dan operator. Gaya ekstrem dibaca analis lawan dan butuh familiaritas playbook. Tim AI punya gaya
  sendiri; layar Strategi dan hari pertandingan menampilkan matchup gaya.
- Keuangan: arus bulanan yang sama untuk semua tim (partner, sponsor per reputasi, merch per fans,
  fasilitas, perjalanan), gaji mingguan, bonus performa per Championship Point, proyeksi setahun.
  Tim rata-rata kira-kira impas hanya dengan hadiah dan bonus.
- Owner vision dengan kepercayaan dan pemecatan di bawah 20.
- Sponsor: tawaran lewat Inbox dengan nilai, target prestasi + bonus, dan jam kewajiban per minggu
  (mengurangi fokus latihan, menambah fatigue). Kepuasan sponsor naik-turun dari hasil; di bawah 25
  kontrak diputus, di atas 55 ada perpanjangan. Pemain bintang bisa dapat sponsor personal.
- Mode manajer di match: main round per round dengan simulator TS, rencana attack/defense/ekonomi
  (override slider sementara), 2 timeout per map, dan tilt saat kalah beruntun (AI juga timeout).
- Negosiasi agen: tiap pemain punya agen dengan gaya dan kesabaran; agen membalas dengan gaji,
  release clause, bonus tanda tangan, bonus per seri menang; tawaran rendah menghabiskan kesabaran,
  agen bisa walk out 30 hari; fee agen dibayar saat tanda tangan.
- Media: konferensi pers lewat Inbox (jelang playoff/event, kalah beruntun, bintang match, rumor
  pemain cadangan) dengan pilihan jawaban yang memengaruhi morale, kepercayaan owner, dan fans.
- Scrim: tiap sesi scrim di jadwal dimainkan sebagai satu map latihan melawan partner (otomatis atau
  pilihan), menaikkan familiaritas map dan info scouting, dengan log di layar Training.
- Akademi: remaja ≤20 tanpa tim bisa direkrut, berlatih dengan staf tim utama, main blok Challengers
  bulanan, dipromosikan mulai 18 tahun; intake regen tiap musim, level 1–3 menentukan kapasitas & mutu.

- Replay 2D per round (peta abstrak, posisi direkonstruksi dari urutan kill, plant/defuse), team talk
  sebelum match dan di half-time, laporan analis lawan dengan saran rencana.
- Playbook: rencana attack/defense default per map; rencana yang dipanggil saat match menimpanya.
  Instruksi pemain (duel pembuka, main aman, lurk, Operator) menggeser atribut efektif di kedua engine,
  dengan bonus/penalti kecocokan.
- Pinjaman keluar/masuk sampai akhir musim, pra-kontrak gratis untuk pemain yang kontraknya habis,
  sell-on clause (saat beli dan saat menjual), negosiasi gaji/durasi staf, kontrak staf bisa habis.
- Permintaan ke owner (anggaran, fasilitas, target lebih realistis) dan mood fans yang mengikuti
  hasil dan transfer besar; mood menggerakkan merch, jumlah fans, dan kepercayaan owner. Fasilitas
  mempercepat pemulihan fatigue dan perkembangan.
- Pencarian global (Ctrl+K), filter scouting (region, peran, nilai, potensi, kontrak habis,
  cadangan yang bisa dipinjam), tooltip atribut.
- Kemahiran agent dan map dari data asli (vlr.gg, 13 map). Latihan skill individual, satu fokus per
  pemain: agent (sekelas lebih cepat), map, atau trait. Agent yang 3 bulan tidak dimainkan dan di luar
  empat teratas turun pelan (minimal 6); map di luar pool aktif juga memudar. Sesi playbook dan map
  resmi menaikkan kemahiran map pool aktif.
- Trait (katalog dari pipeline data, `src/game/data/traits.json`): pemain asli membawa trait terukur,
  pemain buatan dapat beberapa dari atributnya, maksimal 5. Trait yang bisa dilatih butuh berminggu
  sampai berbulan; profesionalisme, adaptabilitas, umur, coach dan syarat atribut menentukan cepat dan
  berhasilnya. Trait negatif bisa dihilangkan lewat latihan, trait yang bentrok tidak bisa digabung.
  Trait statistik (raja duel, pemburu kill, selalu berguna, clutch) dihitung ulang tiap akhir musim
  dari 12% teratas pemain VCT. Trait memengaruhi simulasi (agent/map andalan, ronde pistol dan eco,
  duel pembuka, retake, clutch, konsistensi, tilt).
- Pemain bebas transfer dari database (pool "Bebas transfer" per region) masuk pasar tanpa biaya
  transfer; tim liga yang rosternya kurang dari 6 merekrut mereka dulu sebelum membeli dari tim tier 2.
  Atribut dan reputasi staf asli dipakai untuk kualitas latihan dan taktik.
- Foto pemain dan logo tim: thumbnail lokal (lebar 256 px) di `public/media/`, dibuat pipeline
  dataset dan tidak masuk git (`.gitignore`). Dev server dan build menyajikannya di `media/`.
  Semua path dibaca lewat `media/index.json` (`pemain/<id pemain>`, `tim/<id tim>_gelap` lalu
  `_terang`). Kalau index atau berkasnya tidak ada, tampil lambang warna dan inisial. Game tidak
  memuat gambar langsung dari Liquipedia. Kredit (CC-BY-SA) ditautkan ke halaman file Commons.
  Tampilan bisa dimatikan lewat centang "Foto & logo" di sidebar (default nyala).

## Belum ada (berikutnya)

- Rencana round live di engine Python (mode manajer memakai simulator TS).
