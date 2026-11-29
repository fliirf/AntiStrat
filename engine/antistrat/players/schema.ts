// Types for engine/antistrat/players/data/*.json (schema_version 1).
// Keys follow the GDD "Format data" section (Indonesian names).

export type Region = "Americas" | "EMEA" | "Pacific" | "China";
export type RoleClass = "duelist" | "initiator" | "controller" | "sentinel" | "flex";

export interface Meta {
  schema_version: 1;
  dibuat: string; // ISO date the files were built
  musim_mulai: string; // reference date for ages, "2027-01-01"
  snapshot: { liquipedia: string | null; vlr: string | null; gcd: string[] };
  atribusi: string[]; // show these in the UI (Liquipedia is CC-BY-SA 3.0)
  lisensi: string;
  jumlah: { tim: number; pemain: number; staf: number; tim_tier1: number; tim_tier2: number };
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
  tipe: string | null; // "Partner" | "Ascended"
  musim_pertama: string | null;
  pemilik: string | null;
  markas: { kota: string | null; negara: string | null }; // ISO alpha-2
  pemain: string[]; // player ids
  staf: string[]; // staff ids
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
  negara: string | null; // ISO alpha-2 (nationality shown on Liquipedia)
  negara_nama: string | null;
  kewarganegaraan_lain: string[];
  residensi: Region | null; // league region the player counts as resident of
  status_impor: boolean | null; // residensi !== team region
  tim: string; // team id
  tier: 1 | 2; // tier of the team
  status_roster: "starter" | "cadangan" | "tidak_aktif" | "dipinjamkan" | "stand_in";
  bergabung: string | null; // join date
  peran_utama: RoleClass;
  peran: string[]; // e.g. ["controller", "igl"]
  igl: boolean;
  ca: number; // 1-200
  pa: number; // 1-200, hidden in game
  atribut: Record<VisibleAttr, number>; // 1-20
  kecocokan_peran: Record<"entry" | "lurk" | "anchor" | "support" | "igl" | "flex", number>; // 1-20
  tersembunyi: Record<HiddenAttr, number>; // 1-20, never shown as numbers
  agent: Record<string, number>; // agent -> 0-20, most proficient first
  map: Record<string, number>; // empty for now
  kontrak: {
    tim: string;
    habis: string | null; // "2028-12" (season end) from Riot GCD, null if unknown
    sumber: "riot_gcd" | null;
    gcd_diperbarui: string | null;
    gaji_tahunan: number; // USD, estimate
    gaji_estimasi: true;
    buyout: number | null;
  };
  statistik: null | {
    sumber: string;
    rnd: number; maps: number; rating: number; acs: number; kast: number; adr: number;
    kpr: number; dpr: number; apr: number; fkpr: number; fdpr: number;
    role_shares: Record<"duelist" | "initiator" | "controller" | "sentinel", number>;
  };
  sumber: { liquipedia: string | null; vlr_id: string | null }; // null = no Liquipedia page
  estimasi: string[]; // attribute keys (plus "tersembunyi", "pa") that are estimates, not measured
}

export interface Staff {
  id: string;
  nama: string;
  nama_lengkap: string | null;
  negara: string | null;
  negara_nama: string | null;
  tim: string;
  jabatan: string; // "Head Coach", "Analyst", ...
  bergabung: string | null;
  kontrak_habis: string | null;
  sumber: { liquipedia: string | null };
}

export interface TeamsFile { meta: Meta; teams: Team[] }
export interface PlayersFile { meta: Meta; players: Player[] }
export interface StaffFile { meta: Meta; staff: Staff[] }
