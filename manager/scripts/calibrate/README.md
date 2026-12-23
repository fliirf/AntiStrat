# Attribute calibration against pro stats

Fits every real player's game attributes so the TS quick engine (`src/game/sim.ts` + `boxscore.ts`)
reproduces their real numbers, and fits the engine constants that set how much one attribute point is
worth. Output: `src/game/data/calibration.json`, applied by `realworld.ts` to new saves.

Run after every database refresh (`python3 scripts/build_realdb.py <data dir>`), from `manager/`:

```
npx vite-node scripts/calibrate/engine.ts    # 1. engine constants (prints SKILL, CLUTCH_BASE, ASSIST_P; copy into sim.ts / boxscore.ts)
npx vite-node scripts/calibrate/players.ts   # 2. per-player fit -> calibration.json (~5 min)
npx vite-node scripts/calibrate/verify.ts    # 3. per-player check (~3 min)
npx vite-node scripts/calibrate/league.ts 20 # 4. team check: four leagues, 20 seasons each
npx vite-node scripts/calibrate/rounds.ts 6000 # 5. round check: attack share, eco, clutch, saves (--fit refits the map bias)
```

## Targets (`targets.ts`)

The database stats (`realdb.json` field `s`) are already pooled the way ratings should weigh events:
Champions 2.0 > Masters 1.6 > VCT league 1.0 > Challengers 0.35 > qualifiers 0.25, newer seasons count
more, Challengers and qualifier numbers are lowered onto the VCT-league scale by the gap measured on
players who played both, and domestic numbers carry each region's strength (half from how its players drop
at Masters/Champions, half from its teams' placements there). On top of that the targets are shrunk toward
the mean of the player's level and class (500-round prior), and tier-1 players with under 1500 VCT rounds
are pulled toward a lower-table K/D until VCT play backs them up.

Fitted per player: K/D, first-duel rate (FK + FD per round), clutch win rate, assists per round.
KAST, ACS, ADR and first-duel win rate follow from those and are checked, not fitted.

## Method

1. **Neutral lobby** (`lobby.ts`): a player plays next to four league-average teammates against five
   league-average opponents, so their numbers mean "against average VCT opposition", like the targets.
2. **Engine constants** (`engine.ts`): the attribute scale is kept (tier-1 duel skill spreads over about
   10-19), so `K.SKILL` is set so this spread gives the real K/D spread of VCT players. Before, one point
   was worth about 2.7 times too much: the simulated K/D spread was 3.7 times the real one and favourites
   won 90% of their league series. `CLUTCH_BASE` and `ASSIST_P` match an average pro's 1vX win rate and
   assists. The first duel now goes to aggressive players on both sides (`K.AGG`), so entry duelists get
   ~30% of opening duels and passive controllers ~12%, as on vlr.
3. **Response model** (`players.ts`): 2,500 probe players (real players with random duel skill,
   aggression, clutch and utility) play 140 maps each; least squares gives the engine's response
   (R² 0.96 for log K/D, 0.99 for first-duel rate, 0.98 for assists).
4. **Inversion**: per player, solve the model for duel skill + aggression (K/D and first-duel rate
   together), then clutch, then utility/teamwork. The six duel attributes shift together, so a player's
   shape (great aim, weak movement) is kept. Players without public stats keep their place in their tier.
5. **CA** follows the new attributes; PA keeps the player's headroom above CA.

## CA scale

The real numbers say Challengers players are much closer to VCT pros than the old rating bands assumed
(tier-2 average CA moves from ~108 to ~131, tier 1 stays ~151). Regens, the academy, prospect pools, wages,
market values, reputation and career thresholds were tuned on the old scale, so they convert through
`caFromDesign` / `designCA` in `player.ts` (two anchors in `calibration.json` `meta.skala_ca`).

## Not covered

- The fit is to the season-weighted average, not to per-map or per-agent splits.
- Saves made before this change keep their old attributes (only the engine constants change for them).

## Dynamics vs real history (form.ts)

Player-level fit alone still let the same teams win year after year. Real VCT 2024-2026 (database
`results.json`): 9 Masters/Champions, 9 different winners; the same team won back-to-back regional events
in 5 of 24 cases (21%); over three years the top team of a region won 3-5 of its 9 events.
Team level now also carries: weekly form (random walk pulled toward morale), form on the day (one draw per
team per match day), a season-long meta fit redrawn every season, and a "target on their back" penalty
for recent VCT champions. Measured with the PR #10 playtest (4 x 6 seasons):

| | before | after | real 2024-26 |
|---|---|---|---|
| top team's share of international titles | 22% | 12% | 11% (1 of 9) |
| regional back-to-back champion | 24-28% | 22% | 21% |
| favourite (by CA) wins a series | 63-68% | ~62% | |

## CA should predict results (K.BRAIN, K.TACTIC in sim.ts)

The duel model only reads mechanics (aim, reaction, ...) plus trading/clutch/composure. Game sense,
utility, map awareness, timing and comms count in CA but did nothing in a match, so a high-CA team built
on those (Alter Ego in the real DB: CA 131 but a lower duel average than ZeroFrags at 111) lost far more
often than its CA said. `brainOf` (sim.ts) now gives each lineup a game-IQ number and every duel gets
`K.BRAIN * (brain_att - brain_def)`. It is a team term, so the per-player K/D fit is unchanged.
Plan and style edges are duel logits that were tuned when K.SKILL was 0.07; they are now scaled by
`K.TACTIC` (0.7) so tactics keep their weight relative to talent after the cut to 0.025.

Favourite's Bo3 win rate by lineup CA gap (fresh real world, Pacific, form on, 1500 series):

| CA gap | 0-5 | 5-10 | 10-20 | 20-30 | 30+ |
|---|---|---|---|---|---|
| before | 53% | 57% | 65% | 85% | 90% |
| after (TACTIC 0.7, BRAIN 0.025) | 55% | 64% | 79% | 92% | 96% |

Dynasty check (4 seeds x 3 seasons): distinct regional winners per 9 events 5.1 (was 5.2, real 5.5),
regional back-to-back 16% (real 21%).

## Challengers league strength (`leagues.ts`)

Inside one Challengers league the numbers are zero-sum, so before this every league's average player
looked equally good (South Asia = Korea). `leagues.ts` scores each league by its teams' places at
Ascension 2023-2025 (vlr.gg / thespike.gg prize tables; only stated places), shrinks the score toward
average with 3 phantom teams, turns it into a rating offset (x0.6, the region-results scale of
attributes.py) and centres it per region. `targets.ts` adds it to the domestic part of a tier-2
player's sample along the Challengers->VCT stat direction; `players.ts` moves players without stats by
the same offset times the fitted duel-points-per-rating slope (17.6).

| League | rating offset |
|---|---|
| Türkiye | +0.12 |
| Korea | +0.11 |
| North America | +0.10 |
| France | +0.05 |
| DACH | +0.04 |
| SEA | 0.00 |
| Japan | -0.02 |
| Brazil | -0.02 |
| MENA | -0.03 |
| Oceania | -0.03 |
| South Asia | -0.06 |
| Eastern / Northern Europe | -0.07 |
| HK/TW | -0.10 |
| Latin America | -0.11 |

Average CA change of tier-2 players: Türkiye +4.4, NA +3.9, Korea +3.0 ... South Asia -1.5, Latin
America -5.0. EMEA rests on few known places (2023-24 standings were incomplete), so its offsets are
mostly prior.

## Round economy, saves and ultimates (`roundeco.ts`, `rounds.ts`)

The TS engine used one team wallet that always bought five fresh rifles. It now keeps credits, gun and
shields per player with VALORANT's own prices and rewards: survivors keep their kit, a side two or more
down may save, richer players drop for poorer ones. Ultimates charge from kills, deaths and orbs and are
used on buy rounds. Each map has its own attack bias (`data/mapbias.ts`). Constants refitted afterwards.

| 6000 maps, random VCT pairings | before | after | goal |
|---|---|---|---|
| attack rounds won | 50.6% | 49.5% | 49% ±2 |
| round 2 after a won pistol | 88.1% | 87.0% | 90% ±3 |
| eco beats full buy | 11.3% | 13.4% | 13% ±3 |
| 1vX won | 15.8% | 15.3% | 15.5% ±1.5 |
| attack wins after plant | 69.2% | 68.0% | 68% ±3 |
| first blood wins the round | 71.1% | 71.5% | 72% ±3 |

The Python engine already had this economy; it has no ultimates.

## World turnover (`npm run playtest -- 9 asli-pacific`, seeds 21-23)

The playtest prints the age and level of VCT starters and club money every season. The world should keep
the age pyramid of the real database. Knobs: `REGEN` and `retireBase` (lifecycle.ts), `AGE_DECLINE`
(advance.ts), `clubEye` (player.ts, how AI clubs price youth), `CLUBFIN` (clubfinance.ts).
