# Database pemain VCT asli (VM26)

Dataset pemain, tim, dan staf nyata tier 1 dan tier 2 untuk game manajer VALORANT
(GDD bagian "Model pemain" dan "Format data"). Snapshot: 29 November 2026 (offseason).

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
| Riot Global Contract Database | tahun habis kontrak dan status resident tim partner | Google Sheet publik (CSV) |
| vlr.gg | statistik karier per agent (ronde, rating, ACS, KAST, ADR, K/D/A, first kill/death) | halaman pemain, 1 request/3 dtk, cache disk |

```
cd engine
python -m antistrat.players.fetch --cache ~/.cache/vm26   # lama (±1–2 jam) pertama kali, berikutnya dari cache
python -m antistrat.players.build
python -m pytest tests/test_players.py
```

## Dari statistik ke atribut

Lihat docstring `attributes.py`. Ringkasnya: statistik vlr digabung per pemain, disusutkan
ke rata-rata peran (prior 600 ronde), dijadikan persentil *di dalam tier dan peran yang sama*,
lalu dipetakan ke pita tier: tier 1 = 11–19, tier 2 = 7–15 (2% teratas +1). Pita yang
bertumpuk berarti bintang Challengers setara pemain tier 1 papan tengah.
CA memakai rumus GDD (rata-rata tertimbang per peran ×10). PA = CA + ruang tumbuh menurut
umur, menyempit saat CA mendekati 200.

Yang **bukan** hasil ukur dan ditandai di field `estimasi` tiap pemain: Headshot, Operator,
Clutch, Komunikasi, Leadership, Stamina, Ketahanan Pergelangan, semua atribut tersembunyi,
PA, dan gaji (`kontrak.gaji_estimasi = true`). Pemain tanpa statistik vlr (banyak di tier 2)
mendapat atribut perkiraan di bawah median tiernya dan semua atributnya masuk `estimasi`.
UI sebaiknya menampilkan atribut berlabel estimasi sebagai rentang (pilar "informasi tidak
sempurna").

Belum ada: kemahiran map (`map` kosong, perlu statistik per map dari halaman match vlr),
kontrak tim tier 2 (Riot hanya mempublikasikan kontrak tim partner).
