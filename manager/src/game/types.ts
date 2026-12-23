// Core data model for the manager game. Follows the GDD "Format data" and "Model pemain" sections.

export type RegionId = "americas" | "emea" | "pacific" | "china";
export type AgentClass = "duelist" | "initiator" | "controller" | "sentinel";
export type TeamRole = "entry" | "lurk" | "anchor" | "support" | "igl" | "flex";
export type Tier = "tier1" | "challengers" | "free";

export const ATTR_GROUPS = {
  Mekanik: ["aim", "reaksi", "spray", "headshot", "movement", "operator"],
  Taktik: ["gameSense", "positioning", "utility", "trading", "timing", "mapAwareness"],
  Mental: ["composure", "clutch", "agresi", "teamwork", "komunikasi", "leadership"],
  Fisik: ["stamina", "pergelangan"],
} as const;

export type AttrKey = (typeof ATTR_GROUPS)[keyof typeof ATTR_GROUPS][number];
export const ATTR_KEYS = Object.values(ATTR_GROUPS).flat() as AttrKey[];

export const HIDDEN_KEYS = [
  "profesionalisme", "ambisi", "konsistensi", "bigMatch",
  "temperamen", "loyalitas", "adaptabilitas", "rawanCedera",
] as const;
export type HiddenKey = (typeof HIDDEN_KEYS)[number];

export interface Contract {
  teamId: string;
  wage: number;        // per year, USD
  start: string;       // ISO date
  end: string;         // ISO date
  buyout: number;
  signingBonus?: number;
  winBonus?: number;
  streaming?: boolean;
  tier1Clause?: boolean;
}

export interface SeasonStats {
  maps: number; rounds: number; k: number; d: number; fk: number; fd: number;
  kast: number; clutchWon: number; mapsWon: number;
  a?: number; dmg?: number; acs?: number;   // assists, damage and combat score (boxscore.ts)
}

export interface Player {
  id: string;
  handle: string;
  firstName: string;
  lastName: string;
  nationality: string;          // ISO-2
  residency: RegionId;
  birth: string;                // ISO date
  languages: string[];
  cls: AgentClass;
  primaryRole: TeamRole;
  roles: Record<TeamRole, number>;
  attrs: Record<AttrKey, number>;
  hidden: Record<HiddenKey, number>;
  pa: number;
  agents: Record<string, number>;
  maps: Record<string, number>;
  teamId: string | null;
  contract: Contract | null;
  tier: Tier;
  morale: number;               // 0-100
  fatigue: number;              // 0-100
  injuryUntil?: string;
  stress?: number;
  followers?: number;
  careerMaps?: number;          // maps in earlier seasons (legends.ts)           // social following (content.ts)              // mental load 0-100 (wellbeing.ts)
  stressWarn?: string; lastBreak?: string; lastPsych?: string;
  injuryNote?: string;
  visaUntil?: string;
  legacyExc?: string;           // VCT 2027 legacy import exception: the partner club it holds at
  reputation: number;           // 0-100
  story: string[];
  club?: string;                // Challengers / Premier club for unsigned talent
  stats: SeasonStats;
  caHistory: { date: string; ca: number }[];   // monthly; 24 months for the user's people, 13 for others
  peakCA?: number;              // highest monthly CA (kept when the history is trimmed)
  transferListed?: boolean;
  focus?: TrainingFocus;
  load?: "ringan" | "normal" | "berat";   // individual training load (daily.ts)
  promisedStarter?: boolean;
  personalSponsor?: string;
  negoBlockUntil?: string;      // agent walked out of talks with the user club
  academyOf?: string;           // youth academy team id (not on the main roster)
  form?: number[];              // last 10 map ratings (1.0 = average)
  devWeek?: import("./growth").DevWeek;     // this week's official matches, reset after development
  devNote?: { date: string; train: number; xp: number; perf: number; result: number; dCA: number; perfAvg: number | null; paDelta: number };
  paSample?: { n: number; sum: number; base: number };   // official maps vs CA-expected rating, for PA drift
  retireThinking?: boolean;     // told the user in July he may retire
  retireTalk?: "bujuk" | "kontrak" | "gagal"; // the manager's response this season
  regenSeason?: number;         // season an unsigned prospect entered the world
  oqTeam?: string;              // open qualifier / Premier squad of an unsigned prospect
  inactiveUntil?: number;       // stepped away from competitive play (school/work) until this season
  career?: { rating: number | null; acs: number; kast: number | null; kpr: number | null; dpr: number | null; maps: number }; // real pooled stats (vlr)
  mapStats?: Record<string, [number, number | null]>; // real rounds and rating per map
  honours?: string[];           // real Masters/Champions placings
  vctDebut?: number;            // season of the first VCT map (0 = before the save began)
  traits?: { id: string; name: string }[];
  photo?: [string, string | null];   // Liquipedia Commons image URL and its file page (credit); loaded at runtime
  skillFocus?: SkillFocus;      // individual agent / map / trait training (one at a time)
  agentSeen?: Record<string, number>; // agent -> month index (season*12+month) last played officially
  sellOn?: { teamId: string; pct: number }; // a previous club gets pct% of the next transfer fee
  loan?: { from: string; until: string };   // on loan from the parent club (which still holds the contract)
  preContract?: { teamId: string; wage: number; years: number; buyout: number; starter: boolean; winBonus?: number }; // joins when the contract ends
}

export type StaffRole =
  | "headCoach" | "aimCoach" | "tacticalCoach" | "analyst"
  | "performanceCoach" | "psychologist" | "scout" | "gm";

export type StaffAttr =
  | "taktik" | "manManagement" | "motivasi" | "bacaLawan"
  | "latihMekanik" | "latihTaktik" | "latihMuda" | "analisis" | "ketelitian" | "meta"
  | "kebugaran" | "cegahCedera" | "psikologi" | "empati"
  | "nilaiKemampuan" | "nilaiPotensi" | "negosiasi" | "jaringan";

export interface Staff {
  id: string;
  name: string;
  nationality: string;
  role: StaffRole;
  attrs: Partial<Record<StaffAttr, number>>;
  birth: string;
  wage: number;
  contractEnd: string;
  teamId: string | null;
  joined?: string;              // date this staff member joined his club (jobs.ts)
  reputation: number;
  scoutFocus?: string;          // scouting pool key for scouts
  negoBlockUntil?: string;      // walked out of talks with the user club
}

export type SliderKey =
  | "tempo" | "agresiDefense" | "utilityUse" | "info" | "rotasi"
  | "jarakTrade" | "lurk" | "ekonomi" | "operator";

export interface SkillFocus { kind: "agent" | "map" | "trait"; id: string; prog: number; since: string; unlearn?: boolean }

export type TrainingFocus = "umum" | "aim" | "utility" | "komunikasi" | "peran" | "istirahat";
export type SessionKind = "scrim" | "vod" | "aim" | "utility" | "playbook" | "istirahat";

export interface TrainingPlan {
  week: SessionKind[][];        // 7 days x 2 slots
  intensity: number;            // 0-100
}

export interface Tactics {
  sliders: Record<SliderKey, number>;
  comps: Record<string, Record<string, string>>;   // mapId -> playerId -> agent
  mapPriority: string[];                           // best map first
  training: TrainingPlan;
  familiarity: Record<string, number>;             // mapId -> 0-100 playbook familiarity
  instructions?: Record<string, Instruction>;      // playerId -> individual instruction
  plans?: Record<string, import("./gameplan").MapPlan>; // mapId -> attack and defense game plan (gameplan.ts)
  buy?: import("./gameplan").BuyRules;
  mastery?: Partial<Record<import("./gameplan").CardKey, number>>;            // how well each card is drilled (0-100)
  cardStats?: Partial<Record<import("./gameplan").CardKey, [number, number]>>; // official rounds won / played with it
}

export type Instruction = "bebas" | "agresif" | "aman" | "lurk" | "operator";

export interface Team {
  id: string;
  academyOf?: string;           // academy side of this organisation (never promoted)
  youth?: "uni" | "youth";      // university / youth team of the Youth & Campus circuit (youth.ts)
  opensExcUntil?: string;       // academy side registered for the Opens under Riot's exception (Art. 17)
  name: string;
  short: string;
  region: RegionId;
  colors: [string, string];
  logo?: [string, string | null];    // Liquipedia Commons logo URL and file page; loaded at runtime, crest as fallback
  reputation: number;           // 0-10000
  partner: boolean;
  balance: number;
  fans: number;
  facilities: number;           // 1-5
  infra?: import("./infra").Infra;     // the user's club: facilities item by item (infra.ts); facilities is its rating
  playerIds: string[];
  starters: string[];
  staffIds: string[];
  tactics: Tactics;
  aiStyle: "agresif" | "hemat" | "pengembang";
  champPoints: number;
  tier?: 2 | 3;                 // 2 = Challengers / tier-2 club, 3 = folded (absent = VCT league team)
  defunct?: string;             // date the organisation folded
  founded?: string;             // date a new organisation was founded in-game
  subregion?: string;
  homePool?: string;            // VCT 2027 Opens: home sub-region picked by the club (subregions.ts)
  homePoolSeason?: number;      // season the user last changed it           // tier 2: Challengers league ("Indonesia", "North America", ...)
  country?: string;             // home country (ISO-2), real world only
  city?: string;
  history?: string[];           // recent real results, newest first
  igl?: string;                 // chosen in-game leader (leadership.ts)
  captain?: string;             // chosen captain (leadership.ts)
  lastBuy?: string;             // date of the club's last AI market signing (market.ts)
  lastFrom?: string;            // club it bought from then (market.ts: cores move together)
}

export type CompKind = "league" | "event";

export interface Competition {
  id: string;
  name: string;
  short: string;
  kind: CompKind;
  start: string;
  end: string;
  groups?: { A: string[]; B: string[] };
  qualified?: string[];         // teams from our league that go to this event
  qualifiedBy?: Partial<Record<RegionId, string[]>>; // events: qualifiers per region
  region?: RegionId;            // leagues of the other three regions (simulated in the background)
  swiss?: string[];             // Masters: the eight teams in the Swiss stage
  placings?: Record<string, string>;
  champion?: string;
  prize?: number[];             // prize by placing index
  rosterLock?: [string, string];
  playoff?: { r16?: string; qf?: string; sf: string; final: string };
  field?: string[];             // events: the 8 teams in seed order
  format?: "triple" | "double" | "single" | "cup" | "qp8" | "de8" | "de16" | "se"; // cup = VCT 2027 Cup, 12-team double elimination; Kickoff triple elimination / Masters double-elimination playoffs / third-party single elimination
  thirdParty?: boolean;         // offseason invitational outside the VCT (thirdparty.ts)
  tier2?: { kind: "oq" | "pi" | "po" | "lcq" | "circuit" | "youth"; cycle?: "kickoff" | "cup1" | "cup2"; pool?: string; slots?: number; prize?: number; lan?: boolean };  // tier-2 bracket (opens.ts, circuit.ts)
  advance?: number;             // Open Qualifier: teams left standing that go on to the playoffs
  requested?: string[];         // clubs whose request for a place the organiser accepted
  declined?: string[];          // ... and turned down
  gsl?: Record<string, string[]>; // Champions: GSL groups A-D (4 teams each, in seed order)
  seeds?: string[];             // bracket seeds (Kickoff: 12 teams; Masters playoffs: 8)
  champPoints?: number[];       // points by placing index
  host?: { city: string; country: string }; // host city (hosts.ts)
  pending?: boolean;
  awards?: { mvp?: import("./awards").AwardPick; finalMvp?: import("./awards").AwardPick };            // Cup whose field is drawn a week before it starts (opens.ts)
  status: "upcoming" | "running" | "done";
}

/** A finished competition, kept across seasons (history.ts). Team names are frozen at the time. */
export interface ArchiveEntry {
  season: number; compId: string; name: string; short: string;
  kind: "league" | "event" | "challengers" | "ascension" | "offseason";
  region?: RegionId; host?: string;
  champion: string; runnerUp?: string;
  top: [string, string][];              // [teamId, placing label], champion first
  names: Record<string, string>;
  awards?: { mvp?: import("./awards").AwardPick; finalMvp?: import("./awards").AwardPick };
}

export interface MapResultSummary { map: string; score: [number, number] }

export interface Fixture {
  id: string;
  compId: string;
  round: string;                // "Grup A · Pekan 1", "Semifinal", "Final"
  group?: "A" | "B";
  date: string;
  home: string;
  away: string;
  bestOf: number;
  result?: { score: [number, number]; winner: string; maps: MapResultSummary[]; engine: string };
  mvp?: string;                 // player of the match in a final (awards.ts)
}

export type InboxKind = "board" | "transfer" | "player" | "staff" | "riot" | "match" | "scout" | "finance" | "news";

export interface SponsorDeal {
  id: string;
  brand: string;
  category: string;
  yearly: number;                 // USD per year
  start: string;
  end: string;
  target: { key: "none" | "playoff" | "masters" | "champions"; label: string; bonus: number };
  hours: number;                  // obligation hours per week (streams, shoots, brand events)
  satisfaction: number;           // 0-100
  status: "aktif" | "selesai" | "diputus";
}

export interface ScrimLog { date: string; partner: string; map: string; score: [number, number]; note: string; goal?: string; top?: string; low?: string }
export interface ScrimSettings { partner: string; map: string }   // team id / map id, or "auto"

export interface InboxAction {
  type: "transferBid" | "contractRequest" | "sponsorOffer" | "press" | "jobOffer" | "none";
  sponsor?: SponsorDeal;
  choices?: string[];             // press: answer options
  press?: string;                 // press: topic key
  playerId?: string;
  fromTeamId?: string;
  fee?: number;
  wage?: number;
  sellOn?: number;              // transfer bids: sell-on percentage for the selling club
}

export interface InboxMsg {
  id: string;
  date: string;
  from: string;
  kind: InboxKind;
  subject: string;
  body: string;
  read: boolean;
  important?: boolean;
  action?: InboxAction;
  resolved?: string;            // text describing the outcome
  link?: string;
}

export interface LedgerEntry { date: string; cat: string; amount: number; note: string }

export interface RoundLog {
  no: number; attacker: 0 | 1; buys: [string, string]; winner: 0 | 1; how: string;
  planted: boolean; firstBlood: 0 | 1 | null; clutches: { team: 0 | 1; vs: number; won: boolean }[];
  kills: Record<string, number>;
  feed?: [string, string][];      // [killer, victim] in order (for the 2D replay)
  plantAfter?: number | null;     // kills before the plant
  site?: string;                  // site the attackers went for (gameplan.ts)
  plan?: [string, string];        // [attack approach, defense setup]
  read?: boolean;                 // the defense was stacked on that site
  stack?: string;                 // site the defense stacked, hit or not
  posts?: string[];               // defenders' posts in lineup order (gameplan.ts Post)
  arr?: number[];                 // duels before each defender reached the attacked site (0 = there already)
  lurk?: string;                  // attacker who went the other way
  hr?: [number[], number[]];      // heart rate per player after the round (mood.ts), with confidence and stress
  conf?: [number[], number[]];
  stress?: [number[], number[]];
  kit?: number[];                 // both lineups after the buy: credits, gun tier, shields (roundeco.ts unpackKit)
  saved?: 0 | 1;                  // this team gave the round up to keep its guns
  ults?: string[];                // players who used their ultimate
}

export interface BoxLine { k: number; d: number; fk: number; fd: number; kast: number; clutchWon: number; a?: number; dmg?: number; acs?: number }

export interface MapPlay {
  map: string;
  score: [number, number];
  overtime: boolean;
  rounds: RoundLog[];
  box: Record<string, BoxLine>;
  agents: Record<string, string>;
  enriched?: boolean;           // assists, KAST, damage and ACS derived (boxscore.ts)
}

export interface SeriesResult {
  engine: string;
  teams: [string, string];
  lineups: [string[], string[]];
  maps: MapPlay[];
  score: [number, number];
  winner: 0 | 1;
  veto: VetoStep[];
}

export interface VetoStep { team: 0 | 1 | null; action: "ban" | "pick" | "decider"; map: string }

export interface OwnerTarget { label: string; level: "wajib" | "diharapkan" | "bonus"; key: string; status: "berjalan" | "tercapai" | "gagal" }

export interface Manager {
  name: string;
  nationality: string;
  reputation: number;
  joined: string;
  style: string;
}

export interface GameState {
  teamForm?: Record<string, number>;   // team form random walk in attribute points (form.ts)
  aiRebuild?: Record<string, number>;  // AI clubs' appetite for an offseason overhaul, 0-3 (market.ts)
  teamSeason?: Record<string, number>; // team fit with this season's meta, redrawn every season (form.ts)
  teamScouted?: Record<string, number>; // recent champions studied by every opponent (form.ts)
  formSalt?: number;                    // seed of the form-on-the-day hash (form.ts)
  version: number;
  mapPool?: string[];           // active competitive map pool (maps.ts)
  mapHistory?: Record<string, string>; // map -> date it last entered or left the pool
  saveId: string;
  saveName: string;
  createdAt: string;
  updatedAt: string;
  manager: Manager;
  date: string;
  season: number;
  region: RegionId;
  userTeamId: string;
  players: Record<string, Player>;
  teams: Record<string, Team>;
  staff: Record<string, Staff>;
  fixtures: Fixture[];
  comps: Competition[];
  inbox: InboxMsg[];
  ledger: LedgerEntry[];
  knowledge: Record<string, number>;
  shortlist: string[];
  chemistry: Record<string, number>;
  reports: Record<string, SeriesResult>;
  sponsors?: SponsorDeal[];
  academy?: { level: number; season: { w: number; l: number }; lastMonth?: string; open?: boolean; prestige?: number; exc?: { name: string; decide: string };
    fac?: Record<import("./infra").AcademyKey, number>;   // its facilities one by one (infra.ts); level is their average
    source?: import("./academy").TalentSource; cls?: AgentClass;   // where the club looks for teenagers, and for which class
    trial?: { date: string; until: string; ids: string[] }; lastTrial?: string };
  scrimSettings?: ScrimSettings;
  talkDone?: string;
  unemployed?: { since: string; from: string };
  youthCircuit?: boolean;       // migrate: Youth & Campus circuit set up (youth.ts)
  wageMarket?: boolean;         // migrate: tier-2 wages rescaled to the local market
  board?: { asked: Record<string, string | undefined>; fanMood: number };
  patch?: { name: string; strength: Record<string, number> };            // fixture id of the last pre-match talk
  scrimLog?: ScrimLog[];
  daily?: import("./daily").DailyState;   // the manager's daily work: agenda, delegation, training week
  media?: { pending?: string; stance?: { fixtureId: string; bold: boolean } };
  owner: { trust: number; targets: OwnerTarget[]; personality: string };
  rngSeed: number;
  pendingMatch?: string;
  prep?: { fixture: string; focus?: import("./prep").PrepFocus }; // match preparation (prep.ts)
  gameOver?: string;
  idCounter: number;
  world?: "asli" | "fiksi";     // real 2027 database or the fictional world
  challengers?: ChallengersState;
  circuit?: import("./circuit").CircuitState; // tier-2 third-party cups (circuit.ts)
  circuitOptIn?: boolean;               // a non-partner VCT user also plays the circuit cups
  hosts?: Record<number, import("./hosts").SeasonHosts>; // host cities per season, fixed once drawn
  archive?: ArchiveEntry[];     // finished competitions, newest first (history.ts)
  homesAssigned?: boolean;      // subregions.ts assignHomes ran
  ruleset?: "2026" | "2027";    // competition format (calendar.ts); real world plays VCT 2027
  opens?: Record<number, import("./opens").OpenBracket[]>;
  opensState?: import("./opens").OpensState;  // VCT 2027 Opens cycles (opens.ts)
  gpr?: import("./gpr").GprState;
  press?: import("./press").PressState;
  travel?: import("./travel").TravelState;
  social?: import("./social").SocialState;
  jobs?: import("./jobs").JobsState;
  wellbeing?: { teamOff?: string };
  content?: import("./content").ContentState;
  preview?: import("./preview").Preview;
  hallOfFame?: import("./legends").HallEntry[]; // retired greats, newest first        // media season preview (preview.ts)   // streaming hours and club content team
  mentors?: import("./leadership").Mentorship[]; // mentoring pairs in the user team           // manager job market (jobs.ts)     // social feed (social.ts)   // trip plans and bootcamps (travel.ts)
  promises?: import("./promises").PlayerPromise[];   // promises to players (promises.ts)   // press conferences (press.ts)
  compStats?: Record<string, Record<string, import("./awards").CompLine>>; // this season's player lines per competition
  seasonAwards?: Record<number, import("./awards").SeasonAwards>;  // Global Power Ranking (gpr.ts) // Open Qualifier / Open Playoffs brackets per season
}

// ---------------------------------------------------------------- tier 2

export interface ChRow { w: number; l: number; mw: number; ml: number }
export interface ChSeries { a: string; b: string; date: string; round: string; score?: [number, number]; winner?: string; fx?: string }
export interface ChLeague {
  id: string; region: RegionId; name: string; teams: string[];
  split: 1 | 2;
  tables: [Record<string, ChRow>, Record<string, ChRow>];
  series: ChSeries[];                    // league matches and playoffs of both splits
  champions: (string | undefined)[];     // split winners
  points: Record<string, number>;        // Ascension points from split placings
}
export interface ChallengersState {
  season: number;
  leagues: ChLeague[];
  ascension: Partial<Record<RegionId, { teams: string[]; series: ChSeries[]; champion?: string; via?: Record<string, string> }>>;
  promoted?: Partial<Record<RegionId, string>>;
  history?: string[];                    // promotion/relegation log, newest first
}
