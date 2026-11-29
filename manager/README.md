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

## Isi

| Layar | Isi |
| --- | --- |
| Menu utama | Karier baru (pilih liga dan organisasi fiktif), lanjutkan, daftar save, hapus save |
| Home | Match berikutnya, klasemen grup, hasil terakhir, status skuad, berita |
| Inbox | Pesan owner, Riot, staf, scout, pemain; tawaran transfer bisa diterima/ditolak |
| Roster | Starter (maks. 5), atribut, kontrak & planner, kepatuhan aturan (4 lokal, umur 18, ukuran roster) |
| Profil pemain | 20 atribut (rentang untuk pemain yang belum dikenal), peran, agent pool, map, kepribadian, kontrak, statistik, tren CA, fokus latihan, asal-usul regen |
| Strategi | Komposisi agent per map, prioritas pick-ban, slider identitas tim |
| Training | Jadwal mingguan 7×2 sesi, intensitas, unit perhatian coach, fatigue, cedera |
| Dynamics | Heatmap chemistry per pasangan, hierarki & lingkaran inti, bahasa, konflik peran |
| Staf | Staf per peran dengan atribut, pasar staf, batas aturan liga, tugas scout |
| Scouting | Database pemain dengan pengetahuan scout, rentang kemampuan & potensi, shortlist |
| Transfer | Jendela & roster lock, tawaran masuk, pemain dijual, agen bebas, berita bursa |
| Jadwal | Kalender bulanan VCT dengan match, event, dan roster lock |
| Kompetisi | Grup, jadwal & hasil, playoff, hadiah, Championship Points, event internasional |
| Data Hub | Statistik tim kita dari laporan match, tabel pemain liga, tabel tim |
| Keuangan | Arus kas bulanan, pemasukan/pengeluaran per kategori, proyeksi setahun, sponsor, buku besar |
| Akademi | Skuad akademi, kandidat remaja, Challengers bulanan, promosi ke tim utama, upgrade level |
| Organisasi & Owner | Target owner berlapis, kepercayaan owner, reputasi liga |
| Hari pertandingan | Lineup + cek aturan → pick-ban interaktif → "Pimpin dari bangku" (round per round, rencana round, timeout) atau "Tonton saja" → box score |

## Sistem yang sudah jalan

- Perkembangan mingguan memakai rumus GDD (umur, celah ke PA, profesionalisme, coach × perhatian,
  lawan, menit main, beban, morale), penurunan mekanik mulai 26, breakthrough bulanan.
- Atribut efektif per map = atribut + modifier morale, kemahiran map & agent, kekuatan patch,
  chemistry, fatigue, familiaritas playbook, dan head coach. Modifier ini yang dikirim ke engine.
- Transfer & kontrak: respons klub (buyout, starter, gaya AI), keputusan pemain pakai skor GDD
  (uang, ambisi × reputasi, menit main, lokasi, loyalitas), gaji minimum, visa 2–8 minggu untuk impor,
  roster lock, bid AI untuk pemainmu, AI mengisi roster dari agen bebas.
- Kalender Ruleset A: Kickoff, Stage 1, Stage 2 (grup Bo3 + playoff Bo3/Bo5), Championship Points,
  pergantian musim dengan regen 16–18 tahun.
- Masters ×2 dan Champions dimainkan: bracket gugur 8 tim (perempat final & semifinal Bo3, final Bo5)
  berisi wakil liga kita dan tim terkuat dari tiga liga lain (dibuat sekali saat event pertama).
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

## Belum ada (berikutnya)

- Instruksi per pemain belum memengaruhi engine.
- Scrim belum dimainkan sebagai match; Kickoff masih format grup; Masters belum punya fase Swiss.
- Pinjaman pemain, Content & Fans lebih dalam, rencana round di engine Python (mode manajer pakai TS).
- Database pemain asli dari pipeline Liquipedia (sekarang dunia fiktif hasil generator).
- Liga lain disimulasikan penuh (sekarang hanya liga yang dipilih), tilt/burnout dalam match.
- Bungkus desktop (Tauri/Electron) dan save ke file.
