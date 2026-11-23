# Fearless Board

Draft preparation for League of Legends coaches: plan a Fearless Draft series on one board and see what the opponent tends to pick and ban, with the sample size next to every number.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 2 (LoL Macro Scouting & Draft Management). Work in progress.

## What works today

- Tournament draft sequence (bans 3-3, picks 1-2-2-1, bans 2-2, picks 1-2-1) with slot labels.
- Game draft that rejects repeated champions, Fearless-locked champions and skipped picks.
- Series tracking for hard Fearless (a picked champion is gone for both teams), soft Fearless and standard draft, including how each role pool shrinks by game 3 or 5.
- Reader for GRID series-event feeds and a per-team draft profile: picks, bans made, bans received, split by game number and side, plus blue-side first pick.
- Ban impact: for a team's most picked champions, the win rate when the opponent bans the champion against the win rate when it is open. Fearless locks are reported apart from bans and compared with open games from game 2 on, because a lock cannot happen in game 1. Every win rate carries a 95% range (Wilson interval), and an effect is called clear only when the two ranges do not overlap.
- Same-position replacements: what the team picks instead, limited to champions that play the denied champion's position. Positions come from a hand-written table (`src/data/champion-roles.ts`), since the match data has no position on draft actions.
- Next-game ban candidates: give the champions locked so far in a series (or the series itself) and get the champions still open to the opponent, ranked by how often the team takes each one when it is still there on its pick turn times the low end of its win-rate range. Past games from the same game number and the same side as the next game count in full, the others at half weight (adjustable). Each candidate shows how many of the champions the team has picked that can play that position are still open.
- Late-series summary: short sentences on how picks and bans change from games 1-2 to games 3-5. With few games the sentence gives the counts and does not claim a trend.
- Example data with made-up teams (`data/demo/demo-series.json`) so the board can be shown without the licensed match data.

## Reading the numbers

- The ranges are there because most samples are small. Two win rates whose ranges overlap may differ by chance; the board says so instead of ranking them as a finding.
- An effect is called clear when the two 95% ranges do not overlap. That is strict for one comparison, but the board looks at ten champions at a time and does not correct for that, so one clear result among many is still weak evidence.
- Locked games are compared with open games from game 2 on. That removes game 1, but locks still pile up in games 3-5 of long, close series, so the two groups are not like for like.
- Past series are read as hard Fearless when working out what was open in each game (the hackathon data has no repeated pick within a series). Set `historyMode` for data played under other rules.
- Bans are not random. A team that gets a champion banned against it may be facing stronger opponents in those games, so a drop in win rate is a reason to look closer, not proof that the ban caused it.
- The ban score is an ordering aid, not a probability. For the pick rate, a game counts only when the champion was still there on one of the team's pick turns: not Fearless-locked, and not banned by either team or taken by the opponent before the team's first pick. A champion removed later in the draft still counts, because the team had a turn and passed. Position is not considered: a game where the team had already filled that position counts too.
- The game-number and side weights (0.5 each by default) are chosen values, not fitted to data. A game at half weight counts as half a game, both in the rates and in the number of games behind a range, so a candidate seen mostly in other game numbers or on the other side gets a wider range and can fall below the minimum sample. By default the game number must match exactly: for game 4, a past game 3 counts no more than a past game 1. With `gameMatch: 'phase'` games 1-2 are treated as the early phase and games 3-5 as the late phase, so a past game 3 gets full weight when preparing game 4. The weighted win rate can sit above the plain one when the few matching games went well; weighting changes which games are trusted, it does not add evidence. The sentence on the board gives the plain counts, the count for games like the next one, and the weighted pick rate and win range the order is based on.
- The ban-impact figures (win rate when banned against when open) keep the wider meaning of open: not banned by the opponent and not Fearless-locked.
- Positions come from the hand-written table, not from where a team actually played the champion. Flex picks count in each position the table lists. A champion missing from the table is shown with position unknown and is never guessed; `npm run ingest` prints the names that are missing.

## Run

```bash
npm install
npm test
npm run typecheck
```

## Data

The official GRID match data is licensed for hackathon use only and is not part of this repository. Clone it next to this project and build the local extract:

```bash
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
(cd ../stl-hackathon-2026-grid-starter && git sparse-checkout set lol meta)
npm run ingest          # or STL_DATA_DIR=/path/to/clone npm run ingest
```

The extract is written to `data/derived/`, which git ignores. `npm run check:data` fails if any licensed data is tracked.

`data/demo/demo-series.json` is not match data. The four teams are invented and every draft and result is simulated by `src/demo/generate.ts` from hand-written preferences and a fixed seed. Rebuild it with `npm run demo:data`.

## License

MIT, see [LICENSE](LICENSE). League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, Cloud9, JetBrains or GRID.
