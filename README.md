# Fearless Board

Draft preparation for League of Legends coaches: plan a Fearless Draft series on one board and see what the opponent tends to pick and ban, with the sample size next to every number.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 2 (LoL Macro Scouting & Draft Management). Work in progress.

## What works today

- Tournament draft sequence (bans 3-3, picks 1-2-2-1, bans 2-2, picks 1-2-1) with slot labels.
- Game draft that rejects repeated champions, Fearless-locked champions and skipped picks.
- Series tracking for hard Fearless (a picked champion is gone for both teams), soft Fearless and standard draft, including how each role pool shrinks by game 3 or 5.
- Reader for GRID series-event feeds and a per-team draft profile: picks, bans made, bans received, split by game number and side, plus blue-side first pick.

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

## License

MIT, see [LICENSE](LICENSE). League of Legends is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games, Cloud9, JetBrains or GRID.
