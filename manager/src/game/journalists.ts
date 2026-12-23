// The press room. A fixed cast of journalists covers the user's club, each with an outlet, a way of
// asking and a memory: how they get on with the manager (0-100) moves with every answer. A
// journalist who is treated well writes kinder pieces and offers exclusives; one who keeps getting
// "no comment" asks harder and writes colder. All names and outlets are invented.
import type { PressTone } from "./presstypes";
import type { GameState, RegionId } from "./types";

export type JStyle = "taktis" | "tajam" | "gosip" | "ramah" | "lokal" | "data";
export type PressCat = "laga" | "taktik" | "pemain" | "bursa" | "klub" | "manajer" | "scene";
export interface Journalist { id: string; name: string; outlet: string; style: JStyle; region?: RegionId }

export const J_STYLES: Record<JStyle, { label: string; help: string; likes: PressTone[]; dislikes: PressTone[]; cats: PressCat[]; leads: string[] }> = {
  taktis: { label: "Analis taktik", help: "Suka jawaban soal permainan. Tidak tertarik drama.", likes: ["tenang", "tegas"], dislikes: ["agresif", "tertutup"], cats: ["taktik", "laga"],
    leads: ["Kita bicara permainannya.", "Pertanyaan teknis dari saya.", "Saya mau masuk ke detail."] },
  tajam: { label: "Kritikus", help: "Menghargai jawaban jujur dan tegas. Mengejar kalau kamu mengelak.", likes: ["tegas", "agresif"], dislikes: ["santai", "tertutup"], cats: ["manajer", "laga", "klub"],
    leads: ["Saya langsung saja.", "Maaf kalau ini kurang enak didengar.", "Banyak yang menanyakan ini ke saya."] },
  gosip: { label: "Pemburu kabar", help: "Mencari kutipan panas. Jawaban datar membuatnya bosan.", likes: ["agresif", "emosional"], dislikes: ["tenang", "tertutup"], cats: ["bursa", "pemain"],
    leads: ["Pembaca kami penasaran.", "Ini ramai dibicarakan.", "Boleh sedikit bocoran?"] },
  ramah: { label: "Media komunitas", help: "Menulis untuk fans. Suka kehangatan dan humor.", likes: ["santai", "emosional"], dislikes: ["agresif"], cats: ["pemain", "scene", "manajer"],
    leads: ["Halo, senang ketemu lagi.", "Titipan pertanyaan dari fans.", "Dari komunitas kami."] },
  lokal: { label: "Wartawan klub", help: "Mengikuti klubmu setiap hari dan paling sabar dengan jawaban hati-hati.", likes: ["tenang", "emosional"], dislikes: ["agresif"], cats: ["klub", "pemain", "bursa"],
    leads: ["Dari kami yang ikut tim ini setiap hari.", "Untuk pembaca di kota sendiri."] },
  data: { label: "Jurnalis data", help: "Datang membawa angka. Tidak suka jawaban yang cuma perasaan.", likes: ["tenang", "tegas"], dislikes: ["emosional", "tertutup"], cats: ["taktik", "scene", "laga"],
    leads: ["Saya bawa beberapa angka.", "Kalau melihat statistiknya.", "Sedikit soal data."] },
};

const J = (id: string, name: string, outlet: string, style: JStyle, region?: RegionId): Journalist => ({ id, name, outlet, style, region });
export const CAST: Journalist[] = [
  J("sarah", "Sarah Lindgren", "Round Report", "taktis"), J("jonas", "Jonas Adler", "Eco Round", "tajam"),
  J("mei", "Mei Castellan", "Clutch Weekly", "gosip"), J("idris", "Idris Vale", "Plant Point", "data"),
  J("tomas", "Tomás Figueira", "Spike Line", "ramah"),
  J("rina", "Rina Prameswari", "Site Retake", "lokal", "pacific"), J("haneul", "Han Eul-bi", "Defuse Daily", "taktis", "pacific"),
  J("dimas", "Dimas Wirayuda", "Ult Orb", "gosip", "pacific"), J("aiko", "Aiko Shirane", "Ronde Malam", "tajam", "pacific"),
  J("camila", "Camila Brandt", "Site Retake", "lokal", "americas"), J("derek", "Derek Oyelaran", "Defuse Daily", "taktis", "americas"),
  J("bia", "Bia Vasconcelos", "Ult Orb", "gosip", "americas"), J("wes", "Wes Harlan", "Ronde Malam", "tajam", "americas"),
  J("ines", "Inès Caradec", "Site Retake", "lokal", "emea"), J("kerem", "Kerem Aslanoğlu", "Defuse Daily", "taktis", "emea"),
  J("pola", "Pola Zawadzka", "Ult Orb", "gosip", "emea"), J("ruairi", "Ruairí Keane", "Ronde Malam", "tajam", "emea"),
  J("lanxin", "Shen Lanxin", "Site Retake", "lokal", "china"), J("bowen", "Qiu Bowen", "Defuse Daily", "taktis", "china"),
  J("yutong", "Mo Yutong", "Ult Orb", "gosip", "china"), J("zhiyuan", "Fan Zhiyuan", "Ronde Malam", "tajam", "china"),
];
const BY_ID = Object.fromEntries(CAST.map((j) => [j.id, j]));
export const journalistById = (id?: string): Journalist | undefined => (id ? BY_ID[id] : undefined);

/** Journalists who cover this club: the international desk plus those of its region. */
export const pressRoom = (g: GameState) => { const r = g.teams[g.userTeamId]?.region ?? g.region; return CAST.filter((j) => !j.region || j.region === r); };
export const relOf = (g: GameState, id: string) => g.press?.rel?.[id] ?? 50;
export const relLabel = (v: number) => (v >= 75 ? "Akrab" : v >= 58 ? "Hangat" : v >= 42 ? "Netral" : v >= 25 ? "Dingin" : "Bermusuhan");

/** How an answer lands with the journalist who asked. */
export function toneTaste(j: Journalist, tone: PressTone): number {
  const s = J_STYLES[j.style];
  if (s.likes.includes(tone)) return 2;
  if (s.dislikes.includes(tone)) return tone === "tertutup" ? -3 : -2;
  return tone === "tertutup" ? -1 : 0.5;
}
