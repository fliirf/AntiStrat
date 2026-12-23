// Types for engine/antistrat/players/data/*.json (schema_version 1).
// Keys follow the GDD "Format data" section (Indonesian names).

export type Region = "Americas" | "EMEA" | "Pacific" | "China";
export type RoleClass = "duelist" | "initiator" | "controller" | "sentinel" | "flex";

export interface Meta {
  schema_version: 1;
  dibuat: string; // ISO date the files were built
  musim_mulai: string; // reference date for ages, "2027-01-01"
  snapshot: { liquipedia: string | null; vlr: string | null; gcd: string[]; offseason: string | null }; // offseason = date raw/offseason.json was checked
  atribusi: string[]; // show these in the UI (Liquipedia is CC-BY-SA 3.0)
  lisensi: string;
  gambar?: string; // rules for foto/logo: credit, cache on device, don't redistribute
  jumlah: { tim: number; pemain: number; staf: number; tim_tier1: number; tim_tier2: number };
}

// Liquipedia Commons image. Load from url at runtime, cache locally, credit halaman_file. lisensi/pembuat
// are usually null (Commons metadata is empty), so the file page is the attribution.
export interface Media {
  url: string; lebar: number; tinggi: number; halaman_file: string; lisensi: string | null; pembuat: string | null;
}

export interface Team {
  id: string; // "t_sentinels"
  nama: string;
  halaman_liquipedia: string;
  region: Region;
  subregion: string | null; // tier 2 only: "North America", "DACH", "Indonesia", ...
  tier: 1 | 2; // 1 = VCT partner 2027; 2 = everyone else (Challengers, ex-partners)
  roster_sumber: { halaman: string; tanggal: string | null }; // Liquipedia page the roster came from
  partner_2026: boolean;
  partner_2027: boolean;
  kickoff_2027: boolean; // partner, or qualified for VCT 2027 Kickoff through the Opens
  bubar: boolean; // left VALORANT this offseason: no players or staff, kept for its history
  tipe: string | null; // "Partner" | "Ascended" | "free_agent" (per-region pool "Bebas transfer (<region>)")
  musim_pertama: string | null;
  pemilik: string | null;
  markas: { kota: string | null; negara: string | null }; // ISO alpha-2
  logo: { terang: Media | null; gelap: Media | null } | null; // gelap = dark-background variant
  pemain: string[]; // player ids
  staf: string[]; // staff ids
  // Economy (estimates, same units as the manager Team type). Present when raw/results.json exists.
  // All economy fields are null on tipe "free_agent" pools (they are not clubs).
  reputasi: number; // 0-10000, from status + 2024-2026 results + market + legacy + roster quality
  fans: number;
  fasilitas: 1 | 2 | 3 | 4 | 5;
  saldo: number; // USD at season start
  pasar: string | null; // home market, ISO alpha-2
  faktor_pasar: number; // 1.0 = average VALORANT market
  hasil: {
    skor: number; // weighted results score
    hadiah_2024_2026: number; // USD prize money from listed events (0 where unknown)
    riwayat: { event: string; tempat: string; usd: number }[]; // latest first, max 12
  };
  keuangan: {
    stipend_riot: number; sponsor: number; merch_konten: number; gaji_pemain: number; // per year, USD
    estimasi: true;
  };
}

export type VisibleAttr =
  | "aim" | "reaksi" | "spray_control" | "headshot" | "movement" | "operator"
  | "game_sense" | "positioning" | "utility" | "trading" | "timing" | "map_awareness"
  | "composure" | "clutch" | "agresi" | "teamwork" | "komunikasi" | "leadership"
  | "stamina" | "ketahanan_pergelangan";
export type HiddenAttr =
  | "profesionalisme" | "ambisi" | "konsistensi" | "big_match" | "temperamen"
  | "loyalitas" | "adaptabilitas" | "rawan_cedera";

export interface Player {
  id: string; // "p_johnqt"
  nama: string; // handle
  nama_lengkap: string | null;
  tanggal_lahir: string | null; // YYYY-MM-DD
  umur: number | null; // at meta.musim_mulai
  umur_perkiraan?: number; // only when umur is null: debut year + 18 (estimate)
  negara: string | null; // ISO alpha-2 (nationality shown on Liquipedia)
  negara_nama: string | null;
  kewarganegaraan_lain: string[];
  residensi: Region | null; // league region the player counts as resident of
  status_impor: boolean | null; // residensi !== team region
  tim: string; // team id (a "free_agent" pool team for free agents)
  tier: 1 | 2; // tier of the team
  foto: Media | null;
  status_roster: "starter" | "cadangan" | "tidak_aktif" | "dipinjamkan" | "stand_in" | "bebas"; // bebas = free agent
  roster_kabar: boolean; // the move to this club is reported, not announced
  bergabung: string | null; // join date
  peran_utama: RoleClass;
  peran: string[]; // e.g. ["controller", "igl"]
  igl: boolean;
  ca: number; // 1-200
  pa: number; // 1-200, hidden in game
  pa_rentang: [number, number]; // what scouts see: a range that contains pa, not always centred on it
  atribut: Record<VisibleAttr, number>; // 1-20
  kecocokan_peran: Record<"entry" | "lurk" | "anchor" | "support" | "igl" | "flex", number>; // 1-20
  tersembunyi: Record<HiddenAttr, number>; // 1-20, never shown as numbers
  agent: Record<string, number>; // agent -> 0-20, most proficient first (2025-26 rounds weigh fully, career 0.25)
  map: Record<string, number>; // map -> 0-20; unplayed maps = 7 and listed in estimasi as "map:<name>"
  trait: PlayerTrait[]; // max 5, most distinctive first; catalog in data/traits.json
  kontrak: {
    tim: string | null; // null for free agents (gaji_tahunan is then the asking wage)
    habis: string | null; // "2028-12" (season end), null if unknown or already past
    sumber: "riot_gcd" | "pengumuman" | null; // pengumuman = the club said so (raw/offseason.json)
    gcd_diperbarui: string | null;
    gaji_tahunan: number; // USD, estimate
    gaji_estimasi: true;
    buyout: number | null;
  };
  // Pooled, level-adjusted (VCT-league scale) stats; weights: Champions > Masters > league > Challengers.
  statistik: null | {
    sumber: string;
    rating: number; acs: number; kast: number; adr: number; kpr: number; dpr: number | null; apr: number;
    fkpr: number; fdpr: number; hs: number | null;
    rnd: number; rnd_efektif: number; rnd_vct: number; rnd_intl: number; maps: number; maps_karier: number;
    cl_won: number; cl_played: number;
    role_shares: Record<"duelist" | "initiator" | "controller" | "sentinel", number>;
    // raw per-set numbers, e.g. "2026_champions", "2026_masters", "2026_league", "2026_vcl", "2026_q"
    musim: Record<string, { maps: number; rnd: number; rating: number; acs: number; kast: number; adr: number;
      kpr: number; dpr: number | null; apr: number; fkpr: number; fdpr: number; hs: number | null;
      cl_won: number; cl_played: number; kmax: number }>;
    // 2025->2026 level-adjusted rating change (shrunk by sample) and levels climbed; display only, not used
    // for PA because season-to-season changes are mostly noise
    tren?: { delta: number; naik_level: number };
    // vlr per-map stats 2025-01-01..2026-10-20, VCT + Challengers combined, not level-adjusted
    per_map?: Record<string, { rnd: number; rating: number; acs: number; kd: number | null }>;
  };
  prestasi: { event: string; tim: string; tempat: string }[]; // Masters/Champions 2024-2026, latest first
  sumber: { liquipedia: string | null; vlr_id: string | null; vlr_cocok_nama: boolean }; // matched by handle
  estimasi: string[]; // attribute keys (plus "tersembunyi", "pa") that are estimates, not measured
}

export interface Staff {
  id: string;
  nama: string;
  nama_lengkap: string | null;
  negara: string | null;
  negara_nama: string | null;
  tim: string | null; // null = between jobs (free staff market)
  tim_terakhir?: string; // only when tim is null: name of the last club
  region?: Region; // only when tim is null: region of the last club
  jabatan: string; // "Head Coach", "Analyst", ...
  bergabung: string | null;
  kontrak_habis: string | null;
  sumber: { liquipedia: string | null };
  // 1-20, estimated from job, team reputation and team results since joining
  atribut: Record<"taktik" | "latih_mekanik" | "latih_taktik" | "latih_muda" | "manajemen_pemain" | "analisis" | "motivasi", number>;
  reputasi: number; // 0-10000
  atribut_estimasi: true;
}

export interface TeamsFile { meta: Meta; teams: Team[] }
export interface PlayersFile { meta: Meta; players: Player[] }
export interface StaffFile { meta: Meta; staff: Staff[] }

export interface PlayerTrait {
  id: string; // catalog id, templates expanded: "main_chamber", "spesialis_bind"
  nama: string;
  deskripsi: string;
  grup: "agent" | "senjata" | "duel" | "aim" | "output" | "posisi" | "utility" | "taktik" | "mental" | "map";
  sumber: "terukur" | "turunan" | "manual" | "estimasi"; // measured stat / derived / curated / unmeasurable guess
}

export interface TraitCatalogEntry {
  id: string; // "main_{x}" / "spesialis_{x}" are templates
  nama: string;
  deskripsi: string;
  grup: PlayerTrait["grup"];
  latih: boolean; // can be learned in game through individual training
  konflik: string[]; // cannot be held together
  negatif: boolean; // a habit to train away
}
