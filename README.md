# Fearless Board

Plan a League of Legends **Fearless Draft** series on one board and see which bans are worth spending in the next game, with the number of games behind every figure.

**Live demo:** https://nocha12.github.io/fearless-board/ (invented demo teams; see [Data](#data)) · **Video:** https://youtu.be/nnQGMK-dRTY · **Methodology:** [docs/methodology.md](docs/methodology.md) · **AI workflow story:** [AI_SHOWCASE.md](AI_SHOWCASE.md)

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 2 (LoL Macro Scouting & Draft Management), with WebStorm and the Junie coding agent.

![Fearless Board: Fearless Draft planner with position filters, quick-ban telemetry, and head-to-head macro comparison](docs/board.png)

## What a coach can do

- **Run the series on one board.** Pick the two teams, Bo3 or Bo5, hard Fearless, soft Fearless or standard draft, and who is on blue. Fill the 20 draft slots in tournament order (type a name, Enter). Record the winner, choose next game's side, and the next game opens with every Fearless lock applied.
- **See why a champion is refused.** Locked champions stay in the picker, greyed out with the game that locked them ("locked · G1"); champions already used in this game say so.
- **Ban for the next game.** "Bans against" lists the opponent's champions still open to them, recomputed after every pick and ban. Each one shows how often they take it when it is there on their turn, their win range with it (95% Wilson), the games behind it, and how many champions they have left in that position. Thin samples are marked "few games".
- **Watch pools shrink.** "Champions left by position" shows, for both teams, how many of the champions they have played in each position are still open (low counts are highlighted).
- **Read the opponent's habits.** Most picked, banned against them, blue-side first pick, how picks and bans change from games 1-2 to games 3-5, and what happens to their win rate when a main champion is banned or Fearless-locked, with what they pick instead.
- **Compare macro & objectives head-to-head.** Side-by-side team macro comparison (first blood, first tower, first void grub, short <30 min vs. long 30 min+ win rates, objective averages, and average game length with sample-gated edge deltas), plus full 95% Wilson ranges in the scouting report.
- **Filter by position & spot filled roles.** Filter both the champion picker and ban recommendations by position (`top`/`jungle`/`mid`/`bot`/`support`), one-click quick-ban on your ban turns, and automatically tag or hide ban candidates whose main role the scouted team has already picked in the current game.
- **Copy a prep sheet.** A plain-text summary for the next game, ready to paste into the team chat.
- **Use real match data locally.** Build an extract from the official GRID data and open it in the board ("Open local extract"). The file is read in the browser and never uploaded.

## Run it

Requires Node.js 22 or newer.

```bash
npm install
npm run dev        # board at http://localhost:5173 with the demo teams
npm test           # all tests (engine, board state, report, UI)
npm run typecheck
npm run build      # static site in dist/
```

## JetBrains tools used

- **WebStorm 2026.3**: project IDE (`.idea/`), used to read and review every change. Activated with the hackathon All Products Pack code.
- **Junie CLI**: built the coach-facing scouting and workflow features end-to-end—early/late game weighting, opponent report, prep sheet, and full macro scouting (GRID objective/duration parser, macro profile, Wilson-range summaries, synthetic demo simulation, and real-GRID review fixes)—test-first under [`.junie/guidelines.md`](.junie/guidelines.md). Details and timings in [AI_SHOWCASE.md](AI_SHOWCASE.md).

## How it is built

- `src/draft/`: tournament draft order, game draft validation, series with hard/soft Fearless locks.
- `src/scouting/`: team draft profile, macro & objective profile (`macro.ts`), ban impact with Wilson ranges, next-game ban ranking, games 1-2 vs 3-5 shifts.
- `src/board/`: board state for the UI (series on the board, lock reasons, ban view, position pools), opponent report, prep sheet, data loading.
- `src/ui/`: React components that only render board state and dispatch actions.
- `src/ingest/` and `scripts/ingest.ts`: GRID series-event feed reader that builds the local extract.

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

## Data

The official GRID match data is licensed for hackathon use only and is not part of this repository. Clone it next to this project and build the local extract:

```bash
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
(cd ../stl-hackathon-2026-grid-starter && git sparse-checkout set lol meta)
npm run ingest          # or STL_DATA_DIR=/path/to/clone npm run ingest
```

The extract is written to `data/derived/lol-drafts.json`, which git ignores. Start the board with `npm run dev`, click **Open local extract** and choose that file; teams are listed by number of games. `npm run check:data` fails if any licensed data is tracked, and the public demo never contains it.

Local validation against the official GRID LoL starter dataset (`stl-hackathon-2026-grid-starter/lol`, aggregate counts only—no team names or match records are published): 745 series parsed (0 skipped, 18 flagged `valid: false` in the feed), 45 teams, and 1,735 games with drafts (across all parsed series). Game duration was present in 100% of games (1,735/1,735), first blood and first tower in 99.9% (1,734/1,735, 0 double-counts), first void grub in 99.8% (1,732/1,735, 0 double-counts), and elemental drakes in 99.9% (1,734/1,735).

`data/demo/demo-series.json` is not match data. The four teams are invented and every draft and result is simulated by `src/demo/generate.ts` from hand-written preferences and a fixed seed. Rebuild it with `npm run demo:data`.

## License

MIT, see [LICENSE](LICENSE). League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, Cloud9, JetBrains or GRID.
