const MS = 86400000;
export const toDate = (s: string) => new Date(s + "T00:00:00Z");
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => iso(new Date(toDate(s).getTime() + n * MS));
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / MS);
export const weekday = (s: string) => toDate(s).getUTCDay(); // 0 = Sunday
export const ageOn = (birth: string, on: string) => {
  // ISO dates compare as text, which is far cheaper than parsing them (called for every player, daily)
  const a = Number(on.slice(0, 4)) - Number(birth.slice(0, 4));
  return on.slice(5, 10) < birth.slice(5, 10) ? a - 1 : a;
};
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const fmtDate = (s: string) => { const d = toDate(s); return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const fmtShort = (s: string) => { const d = toDate(s); return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]}`; };
export const fmtLong = (s: string) => { const d = toDate(s); return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BULAN_PANJANG[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const monthName = (m: number) => BULAN_PANJANG[m];
export const dayName = (i: number) => HARI[i];
