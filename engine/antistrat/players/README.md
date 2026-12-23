# Database pemain VCT asli (VM26)

Dataset pemain, tim, dan staf nyata tier 1 dan tier 2 untuk game manajer VALORANT
(GDD bagian "Model pemain" dan "Format data"). Snapshot: 29 November 2026 (statistik dan halaman
Liquipedia), roster tier 1 dan peserta Kickoff 2027 dicek ulang 23 Desember 2026.

```
data/teams.json     tim tier 1 + tier 2, roster, staf, markas
data/players.json   pemain: identitas, umur, negara, residensi, kontrak, statistik, atribut GDD, CA/PA
data/staff.json     coach, analyst, manager
raw/                snapshot mentah (sumber untuk build, bisa di-diff antar tanggal)
```

## Cakupan

| Tier | Isi | Roster dari |
| --- | --- | --- |
| 1 | 34 tim partner VCT 2027 | halaman tim Liquipedia (roster aktif saat ini) |
| 2 | Tim Challengers (VCL) 2026 semua region + tim di kualifikasi Kickoff 2027 tier-A + partner 2026 yang tidak lanjut ke 2027 | event terbaru tim itu (`roster_sumber`) |

Open qualifier (ratusan tim amatir) tidak ikut. Karena offseason, sebagian roster tier 1
belum lengkap 5 orang (transfer belum diumumkan), dan roster tier 2 bisa basi kalau tim
itu belum main lagi sejak event terakhirnya. Pemain yang muncul di dua tim masuk ke
tim tier 1 dulu, lalu ke event yang paling baru.

## Pakai di UI

Ketiga file berbentuk `{ "meta": {...}, "<nama>": [...] }`. `meta` memuat versi skema,
tanggal snapshot per sumber, dan atribusi yang wajib ditampilkan (Liquipedia CC-BY-SA 3.0).
Tipe TypeScript: [`schema.ts`](schema.ts).

CSV datar (untuk spreadsheet) tidak di-commit karena repo memblokir `*.csv`; buat lokal:

```
cd engine && python -m antistrat.players.build --csv ../out/csv
```

## Sumber dan cara update

| Sumber | Isi | Cara akses |
| --- | --- | --- |
| Liquipedia VALORANT | daftar tim partner, roster, staf, profil pemain (tanggal lahir, negara, IGL, id vlr), daftar peserta Challengers | API MediaWiki resmi: 1 request/2 dtk, 1 `parse`/30 dtk, cache disk |
| Riot Global Contract Database | tahun habis kontrak dan status resident tim partner | Google Sheet publik (tampilan HTML, bisa dibuka dari cloud): `fetch --only-gcd` |
| Pengumuman klub (sheepesports, halaman tim vlr.gg) | transfer, staf, dan klub bubar setelah snapshot | `raw/offseason.json`, diisi tangan dengan tanggal dan sumber |
| vlr.gg | statistik karier per agent (ronde, rating, ACS, KAST, ADR, K/D/A, first kill/death) | halaman pemain, 1 request/3 dtk, cache disk |

```
cd engine
python -m antistrat.players.fetch --cache ~/.cache/vm26   # lama (±1–2 jam) pertama kali, berikutnya dari cache
python -m antistrat.players.build
python -m pytest tests/test_players.py
```

### Update tiap jendela transfer

Kalau jaringan bisa ke liquipedia.net dan vlr.gg, `fetch.py` cukup. Kalau tidak (mis. dari cloud),
pakai skrip di [`browser/`](browser/): tempel di console DevTools tab situsnya, skrip mengunduh JSON,
lalu ubah jadi file `raw/` dengan `ingest.py` (hanya pemain yang dipakai build yang disimpan):

| Skrip | Tab | Hasil | Lalu |
| --- | --- | --- | --- |
| `vlr_stats.js` | vlr.gg | statistik per musim/level (`SETS`: Champions, Masters, liga, Challengers, kualifikasi) | `ingest stats <file>` → `raw/vlr_season.json` |
| `vlr_maps.js` | vlr.gg | statistik per map 2025–2026 (VCT + Challengers) | `ingest maps <file>` → `raw/vlr_maps.json` |
| `liquipedia_media.js` | liquipedia.net | foto pemain, logo tim (isi `PAGES` dari `ingest pages`) | `ingest media <file>` → `raw/media.json` (digabung) |

Urutan: roster Liquipedia + GCD (`fetch.py`) → `build` → statistik/map/media → `build` lagi.
Tiap musim baru: geser tanggal di `SETS`/`FROM`/`TO`, tambah map baru di `MAPS`.

### Transfer offseason (`raw/offseason.json`, `offseason.py`)

Diterapkan paling akhir, di atas Liquipedia dan GCD. Tiap entri `tim` adalah roster **lengkap** klub itu
pada tanggal `per`: `pemain`, `cadangan`, `tidak_aktif`, dan `kabar` (baru dilaporkan media, belum
diumumkan; pemainnya ditandai `roster_kabar: true`). Kunci lain:

| Kunci | Isi |
| --- | --- |
| `sumber` | id sumber → URL, dirujuk dari tiap entri |
| `halaman` | `"Tim/handle"` → halaman Liquipedia, untuk handle yang dipakai lebih dari satu orang (`"@Tim"` = yang sekarang di tim itu) |
| `profil` | identitas pemain yang tidak ada atau salah di Liquipedia (id vlr, tanggal lahir, negara, IGL) |
| `kontrak` | tahun habis kontrak yang diumumkan klub |
| `gabung`, `nama`, `bubar` | entri ganda satu klub, ganti nama, klub yang keluar dari VALORANT |
| `bebas` | pemain bebas transfer yang tidak ada di roster mana pun |
| `staf_bebas` | staf yang diumumkan keluar dan belum punya klub baru |
| `lolos_kickoff` | tim nonpartner yang lolos Kickoff 2027 (`kickoff_2027` di `teams.json`) |

Pemain yang tidak lagi terdaftar di klubnya dan tidak pindah ke mana pun masuk bebas transfer. Handle yang
ambigu membuat build gagal, jadi tidak ada pemain yang tertukar diam-diam. Setelah halaman Liquipedia
di-fetch ulang, hapus entri yang sudah sama.

### Koreksi roster (`roster_fix.py`)

Saat offseason halaman tim Liquipedia sering tertinggal dari Riot Global Contract Database.
Sebelum build:

1. Pemain dengan kontrak aktif di GCD untuk tim partner dipindah ke tim itu (tabel roster `h4: "GCD"`)
   dan dihapus dari roster lain.
2. Pemain yang main VCT/Challengers 2025–26 tapi tidak di roster mana pun (`raw/free_agents.json`) masuk
   tim semu **"Bebas transfer (<region>)"** (`tipe: "free_agent"`, tier 2). Pemainnya
   `status_roster: "bebas"`, `kontrak.tim: null`, dan `kontrak.gaji_tahunan` = gaji yang diminta.
   Tim semu ini tidak punya ekonomi (reputasi, fans, keuangan = null). Game bisa merekrut dari sini.
3. Halaman pemain tanpa id vlr ditautkan lewat id vlr pemain bebas transfer dengan handle yang sama.
4. Staf yang didaftarkan Riot sebagai pemain (mis. pelatih di daftar darurat) tidak dipindah ke roster.
5. Pemain yang di GCD berstatus reserve jadi `cadangan`. Pemain tanpa halaman Liquipedia bisa ditautkan ke vlr
   lewat `raw/vlr_manual.json` (handle → id vlr, dicek manual).

Id vlr ganda (satu orang dua halaman) dibersihkan di build: nama sama → duplikat dibuang, nama beda →
id yang salah dihapus.

## Foto dan logo

`pemain.foto` dan `tim.logo.{terang,gelap}` berisi URL Liquipedia Commons, ukuran, dan `halaman_file`
(tidak ada file gambar di repo). Lisensi foto beragam dan metadata lisensi di Commons umumnya kosong,
jadi: unduh dan cache di perangkat saat runtime, tampilkan kredit (link `halaman_file`), jangan
didistribusikan ulang dalam paket game. Placeholder Liquipedia ("VALORANT …") dibuang.

Liquipedia memblokir hotlink (permintaan dari situs lain dapat banner 289×33), jadi game tidak memuat
URL ini langsung. Sekali per update data, `browser/liquipedia_thumbs.js` (tab liquipedia.net) mengunduh
thumbnail 256 px, lalu `python -m antistrat.players.ingest thumbs <file> manager/public/media` menulis
`pemain/<id>.<ext>`, `tim/<id>_{terang,gelap}.<ext>`, dan `index.json` (key → file + `halaman_file`).
Folder itu tidak di-commit.

## Staf

`staff.json` mendapat `atribut` 1–20 (taktik, latih_mekanik, latih_taktik, latih_muda,
manajemen_pemain, analisis, motivasi) dan `reputasi` 0–10000, diperkirakan dari jabatan, reputasi tim,
dan hasil tim sejak staf itu bergabung (`atribut_estimasi: true`).

Staf yang tidak punya klub sekarang ikut masuk dengan `tim: null`, `tim_terakhir`, dan `region`: yang diumumkan
keluar (`staf_bebas` di `raw/offseason.json`), staf klub yang bubar, dan pelatih yang posisinya sudah diganti.

## Dari statistik ke atribut

Lihat docstring `attributes.py`. Ringkasnya:

1. Statistik turnamen vlr.gg (angka yang sama dengan stat card broadcast Riot: rating, ACS, KAST, ADR,
   K/D, first kill/death, HS%, clutch) dipisah per level event dan musim (`raw/vlr_season.json`).
2. Bobot: **Champions 2,0 > Masters 1,6 > liga VCT 1,0 > Challengers 0,35 > kualifikasi/tier 3 0,25**,
   dikali musim (2026 1,0; 2025 0,55; 2024 0,25). Karier hanya pelengkap kecil (dibatasi).
3. Angka Challengers/kualifikasi diturunkan ke skala VCT dengan selisih nyata dari pemain yang main di
   dua level; angka Masters/Champions tidak pernah diturunkan.
4. Disusutkan ke rata-rata tier+peran (prior 500 ronde), persentil di dalam tier+peran, dipetakan ke
   pita tier (tier 1 = 10,5–19, tier 2 = 6,5–15). Pemain tier 1 dengan < 1.500 ronde VCT ditarik ke
   level papan bawah sampai terbukti.
5. CA = 60% rata-rata atribut tertimbang peran (rumus GDD) + 40% skor impact (rating, ACS, KAST, ADR,
   selisih duel pembuka) + bonus prestasi Masters/Champions (maks +12, `prestasi` di tiap pemain).
   PA: lihat bagian di bawah.

## Potensi (PA)

PA = CA + perkiraan perkembangan sisa karier, dari **kurva umur yang diukur** dari data asli
(perubahan rating pemain yang sama 2024→2025→2026, sudah disesuaikan level, hanya pemain yang
tanggal lahirnya diketahui):

| Umur saat musim | 17 | 18 | 19 | 20 | 21 | 22 | 23+ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Naik rating per musim | +0,064 | +0,048 | +0,028 | +0,016 | +0,018 | +0,009 | ±0 |

* Kurva dihaluskan jadi `0,06 × e^(−(umur−17)/3)` per musim lalu dijumlah sampai umur 30, dikonversi
  ke CA (1 poin rating ≈ 190 CA) dan dikali 0,55 (angka longitudinal ikut terdongkrak regresi ke rata-rata
  dan pemain yang turun hilang dari data).
* Tren satu musim **tidak** dipakai: perubahan rating musim ini dan musim lalu berkorelasi −0,44, artinya
  musim yang meledak biasanya sebagian keberuntungan. `statistik.tren` tetap ada untuk ditampilkan saja.
* Perbedaan antarpemain yang nyata (bukan noise) ±0,03 rating per musim berkembang. Tiap pemain dapat
  undian sendiri: setengah dari Ambisi + Profesionalisme (tersembunyi), setengah keberuntungan, digeser
  +0,5 sd karena PA adalah plafon dengan perkembangan yang baik, bukan hasil rata-rata.
* Ruang naik makin sempit dekat 200 (CA berskala persentil, pemain CA 196 hampir tidak bisa naik lagi).
* Umur tanpa tanggal lahir diperkirakan dari tahun debut + 18 (`umur_perkiraan`) dan ketidakpastiannya
  dilebarkan 30%.
* `pa_rentang` adalah perkiraan scout: rentang ±1 sd yang memuat PA asli tapi tidak selalu di tengahnya.

## Reputasi dan keuangan tim

`club.py`, dari `raw/results.json` (penempatan prize pool Liquipedia 2024–2026 + roster Masters/Champions):
reputasi 0–10000 = status (partner 3900, eks-partner 2800, tier 2 900) + hasil (Champions > Masters >
liga > Kickoff > Ascension > Challengers, musim lama meluruh) + pasar (negara markas) + lama jadi partner
+ kualitas roster. Dari reputasi: `fans`, `fasilitas` (1–5), `saldo` awal, dan rincian `keuangan` per
tahun (stipend Riot, sponsor, merch, gaji). Semua kecuali penempatan adalah estimasi.

Yang **bukan** hasil ukur dan ditandai di field `estimasi` tiap pemain: Operator, Komunikasi, Leadership, Stamina, Ketahanan Pergelangan, semua atribut tersembunyi,
PA, dan gaji (`kontrak.gaji_estimasi = true`). Pemain tanpa statistik vlr (banyak di tier 2)
mendapat atribut perkiraan di bawah median tiernya dan semua atributnya masuk `estimasi`.
UI sebaiknya menampilkan atribut berlabel estimasi sebagai rentang (pilar "informasi tidak
sempurna").

## Map, agent, dan trait

`skills.py`, dari `raw/vlr_maps.json` (statistik vlr.gg per map, 1 Jan 2025 sampai 20 Okt 2026, VCT dan Challengers):

* `map` (0–20): seberapa sering dimainkan (ronde Challengers dihitung 0,7) ditambah rating pemain di map itu
  dibanding rata-ratanya sendiri. Map yang belum pernah dimainkan mulai di 7 dan masuk `estimasi`.
  Angka mentahnya ada di `statistik.per_map`.
* `agent` (0–20): ronde 2025–2026 dihitung penuh, ronde karier lama 0,25, jadi pool terbaru di atas.
* `trait`: maksimal 5 per pemain dari katalog 40+ trait (`data/traits.json`). Sumbernya ditandai:
  `terukur` (statistik di 12% teratas tier-nya), `turunan` (gabungan statistik dan atribut, misalnya
  lurker, anchor, Operator), `manual` (kurasi di `raw/trait_manual.json`, selalu dipasang), dan `estimasi`
  (gaya main yang tidak terukur seperti fake atau Sheriff, diundi jarang). Trait yang bertentangan
  (`konflik`) tidak bisa dipegang bersamaan. `latih: true` artinya bisa dipelajari lewat latihan di game.

Belum ada: kontrak tim tier 2 (Riot hanya mempublikasikan kontrak tim partner).
