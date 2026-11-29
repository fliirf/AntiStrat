import type { RegionId } from "../types";

// Talent map: where pro players actually come from per league (GDD "Regen dan jalur talenta").
// Weights are rough shares of the pro scene, not exact figures.
export interface Country {
  code: string; name: string; flag: string; region: RegionId; lang: string[];
  first: string[]; last: string[];
}

export const COUNTRIES: Record<string, Country> = {
  ID: { code: "ID", name: "Indonesia", flag: "🇮🇩", region: "pacific", lang: ["id"],
    first: ["Rizky", "Fadli", "Bagas", "Dimas", "Aditya", "Yoga", "Kevin", "Raka", "Fajar", "Ilham", "Galih", "Reza", "Bayu", "Hafiz"],
    last: ["Pratama", "Saputra", "Nugroho", "Wijaya", "Hidayat", "Siregar", "Kurniawan", "Halim", "Santoso", "Gunawan", "Putra", "Ramadhan"] },
  PH: { code: "PH", name: "Filipina", flag: "🇵🇭", region: "pacific", lang: ["tl", "en"],
    first: ["Jayvee", "Mark", "Carlo", "Paolo", "Jerome", "Miguel", "Rafael", "Joshua", "Kurt", "Angelo"],
    last: ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza", "Dela Cruz", "Villanueva", "Ramos", "Aquino"] },
  KR: { code: "KR", name: "Korea Selatan", flag: "🇰🇷", region: "pacific", lang: ["ko"],
    first: ["Min-jun", "Seo-jun", "Ji-ho", "Hyun-woo", "Do-hyun", "Jae-won", "Sung-min", "Tae-yang", "Woo-jin", "Ha-neul", "Jun-seo", "Dong-hyun"],
    last: ["Kim", "Lee", "Park", "Choi", "Jung", "Kang", "Cho", "Yoon", "Jang", "Lim", "Han", "Shin"] },
  JP: { code: "JP", name: "Jepang", flag: "🇯🇵", region: "pacific", lang: ["ja"],
    first: ["Haruto", "Ren", "Sota", "Yuto", "Riku", "Kaito", "Daiki", "Takumi", "Shun", "Kenta"],
    last: ["Sato", "Suzuki", "Takahashi", "Tanaka", "Watanabe", "Ito", "Yamamoto", "Nakamura", "Kobayashi", "Kato"] },
  TH: { code: "TH", name: "Thailand", flag: "🇹🇭", region: "pacific", lang: ["th"],
    first: ["Krit", "Thanawat", "Nattapong", "Pongsakorn", "Chaiwat", "Phumin", "Siwakorn", "Tanakorn"],
    last: ["Srisuk", "Chaiyaporn", "Wongsakul", "Boonmee", "Rattanakul", "Saetang", "Phromma", "Kaewmanee"] },
  SG: { code: "SG", name: "Singapura", flag: "🇸🇬", region: "pacific", lang: ["en", "zh"],
    first: ["Ryan", "Marcus", "Jun Wei", "Darren", "Ethan", "Bryan", "Isaac"],
    last: ["Tan", "Lim", "Ng", "Ong", "Goh", "Teo", "Chua"] },
  MY: { code: "MY", name: "Malaysia", flag: "🇲🇾", region: "pacific", lang: ["ms", "en"],
    first: ["Aiman", "Haziq", "Danial", "Irfan", "Syafiq", "Wei Jie", "Harith"],
    last: ["Ismail", "Rahman", "Hassan", "Abdullah", "Wong", "Lee", "Aziz"] },
  VN: { code: "VN", name: "Vietnam", flag: "🇻🇳", region: "pacific", lang: ["vi"],
    first: ["Minh", "Huy", "Khang", "Phuc", "Quang", "Tuan", "Long"],
    last: ["Nguyen", "Tran", "Le", "Pham", "Hoang", "Vu", "Dang"] },
  AU: { code: "AU", name: "Australia", flag: "🇦🇺", region: "pacific", lang: ["en"],
    first: ["Jack", "Liam", "Noah", "Cooper", "Mitchell", "Lachlan", "Riley"],
    last: ["Smith", "Wilson", "Taylor", "Brown", "Walker", "Harris", "Kelly"] },
  IN: { code: "IN", name: "India", flag: "🇮🇳", region: "pacific", lang: ["hi", "en"],
    first: ["Arjun", "Rohan", "Karan", "Aditya", "Vivek", "Siddharth"],
    last: ["Sharma", "Patel", "Singh", "Gupta", "Mehta", "Rao"] },
  TR: { code: "TR", name: "Turki", flag: "🇹🇷", region: "emea", lang: ["tr"],
    first: ["Emir", "Yusuf", "Arda", "Kerem", "Berk", "Mert", "Eren", "Can", "Burak", "Ozan"],
    last: ["Yilmaz", "Kaya", "Demir", "Sahin", "Celik", "Aydin", "Ozturk", "Arslan", "Dogan", "Kilic"] },
  FR: { code: "FR", name: "Prancis", flag: "🇫🇷", region: "emea", lang: ["fr"],
    first: ["Lucas", "Hugo", "Théo", "Nathan", "Enzo", "Louis", "Mathis", "Axel"],
    last: ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Girard", "Roux", "Fournier"] },
  GB: { code: "GB", name: "Inggris", flag: "🇬🇧", region: "emea", lang: ["en"],
    first: ["Oliver", "Harry", "George", "Charlie", "Alfie", "Jacob", "Callum"],
    last: ["Jones", "Davies", "Evans", "Thomas", "Roberts", "Hughes", "Wright"] },
  DE: { code: "DE", name: "Jerman", flag: "🇩🇪", region: "emea", lang: ["de"],
    first: ["Leon", "Finn", "Jonas", "Lukas", "Niklas", "Paul"],
    last: ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Wagner"] },
  ES: { code: "ES", name: "Spanyol", flag: "🇪🇸", region: "emea", lang: ["es"],
    first: ["Pablo", "Álvaro", "Javier", "Sergio", "Adrián", "Mario", "Iker"],
    last: ["García", "Fernández", "López", "Martínez", "Sánchez", "Romero", "Navarro"] },
  PL: { code: "PL", name: "Polandia", flag: "🇵🇱", region: "emea", lang: ["pl"],
    first: ["Jakub", "Kacper", "Szymon", "Mateusz", "Bartosz", "Filip"],
    last: ["Nowak", "Kowalski", "Wiśniewski", "Wójcik", "Kamiński", "Lewandowski"] },
  UA: { code: "UA", name: "Ukraina", flag: "🇺🇦", region: "emea", lang: ["uk", "ru"],
    first: ["Andriy", "Oleksandr", "Dmytro", "Maksym", "Bohdan", "Artem"],
    last: ["Shevchenko", "Kovalenko", "Bondarenko", "Tkachenko", "Kravchenko", "Melnyk"] },
  FI: { code: "FI", name: "Finlandia", flag: "🇫🇮", region: "emea", lang: ["fi"],
    first: ["Eetu", "Aleksi", "Juho", "Onni", "Veeti", "Lauri"],
    last: ["Korhonen", "Virtanen", "Mäkinen", "Nieminen", "Heikkinen", "Laine"] },
  SE: { code: "SE", name: "Swedia", flag: "🇸🇪", region: "emea", lang: ["sv"],
    first: ["William", "Elias", "Hugo", "Oscar", "Viktor", "Albin"],
    last: ["Andersson", "Johansson", "Karlsson", "Nilsson", "Eriksson", "Larsson"] },
  MA: { code: "MA", name: "Maroko", flag: "🇲🇦", region: "emea", lang: ["ar", "fr"],
    first: ["Youssef", "Amine", "Mehdi", "Hamza", "Anas", "Ilyas"],
    last: ["Benali", "El Amrani", "Alaoui", "Bennani", "Tazi", "Idrissi"] },
  SA: { code: "SA", name: "Arab Saudi", flag: "🇸🇦", region: "emea", lang: ["ar"],
    first: ["Abdullah", "Faisal", "Khalid", "Saud", "Turki", "Nasser"],
    last: ["Al-Harbi", "Al-Qahtani", "Al-Ghamdi", "Al-Otaibi", "Al-Shehri", "Al-Zahrani"] },
  US: { code: "US", name: "Amerika Serikat", flag: "🇺🇸", region: "americas", lang: ["en"],
    first: ["Tyler", "Jordan", "Austin", "Brandon", "Ethan", "Logan", "Mason", "Dylan", "Ryan", "Nick", "Jacob", "Aiden"],
    last: ["Johnson", "Williams", "Miller", "Davis", "Anderson", "Thompson", "Moore", "Jackson", "White", "Martinez", "Nguyen", "Kim"] },
  CA: { code: "CA", name: "Kanada", flag: "🇨🇦", region: "americas", lang: ["en", "fr"],
    first: ["Liam", "Owen", "Noah", "Félix", "Carter", "Gabriel"],
    last: ["Tremblay", "Gagnon", "Roy", "Campbell", "MacDonald", "Wong"] },
  BR: { code: "BR", name: "Brasil", flag: "🇧🇷", region: "americas", lang: ["pt"],
    first: ["Gabriel", "Lucas", "Matheus", "Pedro", "Rafael", "Gustavo", "Felipe", "Vinicius", "Bruno", "Leonardo", "Caio", "Thiago"],
    last: ["Silva", "Santos", "Oliveira", "Souza", "Lima", "Pereira", "Costa", "Ferreira", "Almeida", "Ribeiro", "Carvalho", "Gomes"] },
  AR: { code: "AR", name: "Argentina", flag: "🇦🇷", region: "americas", lang: ["es"],
    first: ["Santiago", "Mateo", "Tomás", "Joaquín", "Facundo", "Nicolás"],
    last: ["González", "Rodríguez", "Fernández", "Pérez", "Gómez", "Díaz"] },
  CL: { code: "CL", name: "Chile", flag: "🇨🇱", region: "americas", lang: ["es"],
    first: ["Benjamín", "Vicente", "Martín", "Agustín", "Cristóbal", "Diego"],
    last: ["Muñoz", "Rojas", "Soto", "Contreras", "Silva", "Morales"] },
  MX: { code: "MX", name: "Meksiko", flag: "🇲🇽", region: "americas", lang: ["es"],
    first: ["Emiliano", "Diego", "Alejandro", "Iván", "Luis", "Jorge"],
    last: ["Hernández", "López", "Ramírez", "Flores", "Torres", "Cruz"] },
  CN: { code: "CN", name: "China", flag: "🇨🇳", region: "china", lang: ["zh"],
    first: ["Hao", "Yu", "Jie", "Lei", "Tao", "Peng", "Chen", "Bo", "Xin", "Kai", "Rui", "Zhen"],
    last: ["Wang", "Li", "Zhang", "Liu", "Chen", "Yang", "Zhao", "Huang", "Zhou", "Wu", "Xu", "Sun"] },
};

export const TALENT_MAP: Record<RegionId, [string, number][]> = {
  pacific: [["KR", 0.24], ["JP", 0.12], ["ID", 0.12], ["PH", 0.12], ["TH", 0.08], ["AU", 0.07], ["SG", 0.06], ["MY", 0.06], ["VN", 0.07], ["IN", 0.06]],
  emea: [["TR", 0.2], ["FR", 0.11], ["GB", 0.08], ["ES", 0.09], ["PL", 0.08], ["UA", 0.08], ["FI", 0.07], ["SE", 0.06], ["DE", 0.07], ["MA", 0.08], ["SA", 0.08]],
  americas: [["US", 0.42], ["BR", 0.3], ["CA", 0.09], ["AR", 0.07], ["CL", 0.07], ["MX", 0.05]],
  china: [["CN", 1]],
};

export const REGION_NAMES: Record<RegionId, string> = {
  americas: "Americas", emea: "EMEA", pacific: "Pacific", china: "China",
};

export const LANG_NAMES: Record<string, string> = {
  id: "Indonesia", tl: "Tagalog", en: "Inggris", ko: "Korea", ja: "Jepang", th: "Thai", zh: "Mandarin",
  ms: "Melayu", vi: "Vietnam", hi: "Hindi", tr: "Turki", fr: "Prancis", de: "Jerman", es: "Spanyol",
  pl: "Polandia", uk: "Ukraina", ru: "Rusia", fi: "Finlandia", sv: "Swedia", ar: "Arab", pt: "Portugis",
};

// Handles are built from these parts. They are invented words, not real players' tags.
export const HANDLE_PARTS = {
  a: ["kai", "vex", "zen", "ryo", "nox", "lux", "kiro", "tak", "mav", "jin", "sol", "rex", "vail", "oro", "zed", "fen", "hiro", "dax", "milo", "ash",
      "kova", "nyx", "riv", "sable", "tidal", "ember", "frost", "quill", "rune", "drift", "echo", "flint", "gale", "haze", "ion", "jolt", "koi", "lumen", "mire", "onyx"],
  b: ["", "", "", "o", "x", "z", "ii", "en", "ra", "ko", "y", "is", "u", "er", "on", "a"],
};

// Fictional organizations per league. Original names, not real teams.
export const TEAM_NAMES: Record<RegionId, [string, string, string, string][]> = {
  pacific: [
    ["Garuda Vanguard", "GRV", "#d6453d", "#f2c14e"], ["Seoul Arclight", "SAL", "#3d7bd6", "#e6e6e6"],
    ["Tokyo Kitsune", "TKK", "#e07a2f", "#1b1b1b"], ["Manila Tide", "MNT", "#1fa2a6", "#f5f5f5"],
    ["Bangkok Naga", "BKN", "#2fbf71", "#0b2b1a"], ["Lion City Aegis", "LCA", "#c03b6a", "#ffffff"],
    ["Busan Harbor", "BSH", "#3851a3", "#f4d35e"], ["Saigon Lotus", "SGL", "#e85d75", "#fff1e6"],
    ["Kuala Raptors", "KLR", "#6c4bd8", "#f0e6ff"], ["Osaka Ronin", "OSR", "#8b1e3f", "#f2e3c6"],
    ["Southern Cross", "SCX", "#2c6e49", "#ffc857"], ["Mumbai Monsoon", "MMS", "#1d84b5", "#fdfffc"],
  ],
  emea: [
    ["Bosphorus Wolves", "BSW", "#c0392b", "#ffffff"], ["Paris Aurore", "PAU", "#2e5aac", "#f7c548"],
    ["Thames Sentinels", "THS", "#1c2541", "#5bc0be"], ["Madrid Fuego", "MDF", "#e4572e", "#ffc914"],
    ["Vistula Hussars", "VHS", "#a4243b", "#d8c99b"], ["Nordic Frostbite", "NFB", "#5fa8d3", "#1b4965"],
    ["Rhein Kraft", "RHK", "#373f51", "#d8dbe2"], ["Atlas Lions", "ATL", "#127475", "#f2542d"],
    ["Dnipro Storm", "DPS", "#ffd60a", "#003566"], ["Desert Falcons", "DSF", "#b5838d", "#2d3142"],
    ["Helsinki Aurora", "HKA", "#6a4c93", "#8ac926"], ["Lisboa Navegantes", "LSN", "#0b6e4f", "#fde74c"],
  ],
  americas: [
    ["Bay Area Volt", "BAV", "#ff9f1c", "#011627"], ["São Paulo Jaguars", "SPJ", "#2ec4b6", "#ffbf69"],
    ["Midwest Blizzard", "MWB", "#3a86ff", "#ffffff"], ["Rio Tempest", "RIT", "#8338ec", "#ffbe0b"],
    ["Toronto North", "TRN", "#d00000", "#f1f1f1"], ["Austin Outlaws", "AUO", "#bc6c25", "#283618"],
    ["Buenos Aires Cóndor", "BAC", "#4cc9f0", "#22223b"], ["Santiago Andes", "SAA", "#06d6a0", "#073b4c"],
    ["Brooklyn Static", "BKS", "#ef476f", "#118ab2"], ["Miami Riptide", "MIR", "#00bbf9", "#f15bb5"],
    ["Seattle Evergreen", "SEV", "#2b9348", "#eeef20"], ["Monterrey Lobos", "MTL", "#9d0208", "#ffba08"],
  ],
  china: [
    ["Shanghai Dragon Gate", "SDG", "#d62828", "#fcbf49"], ["Beijing Jade", "BJJ", "#2a9d8f", "#e9c46a"],
    ["Chengdu Pandas", "CDP", "#264653", "#f4a261"], ["Hangzhou Tide", "HZT", "#0077b6", "#caf0f8"],
    ["Shenzhen Circuit", "SZC", "#7209b7", "#4cc9f0"], ["Wuhan Thunder", "WHT", "#e76f51", "#264653"],
    ["Guangzhou Phoenix", "GZP", "#ff006e", "#ffbe0b"], ["Xi'an Terracotta", "XAT", "#9c6644", "#ede0d4"],
    ["Nanjing Plum", "NJP", "#b5179e", "#f8f9fa"], ["Chongqing Fog", "CQF", "#6c757d", "#e9ecef"],
    ["Tianjin Harbor", "TJH", "#1d3557", "#a8dadc"], ["Suzhou Silk", "SZS", "#e5989b", "#6d6875"],
  ],
};

export const STAFF_FIRST = ["Alex", "Sam", "Chris", "Daniel", "Michael", "Jonas", "Kenji", "Hendra", "Mateo", "Pierre", "Erik", "Arif", "Seung-ho", "Wei", "Ricardo", "Tomasz"];
export const STAFF_LAST = ["Hartono", "Novak", "Okafor", "Lindqvist", "Moreno", "Yamada", "Becker", "Park", "Chen", "Rossi", "Kowal", "Santoso", "Dubois", "Haddad", "Ivanov", "Costa"];
