# AI-Powered Workflow Story: building Fearless Board with Junie and WebStorm

Fearless Board was built by one developer in a test-first loop where an AI coding agent writes code and a human reviews every diff before it lands. JetBrains tools did two jobs:

- **WebStorm 2026.3** is the project's IDE (the `.idea` folder in this repository), activated with the hackathon's All Products Pack code. It is where diffs were read and the README, data rules and UI were checked.
- **Junie CLI** (JetBrains' coding agent, `junie` 26.11) was given whole features to build, guided by the project rules in [`.junie/guidelines.md`](.junie/guidelines.md).

The initial draft rules engine, base draft statistics and first board UI were bootstrapped with a general-purpose AI coding assistant outside JetBrains tools under the same test-first review loop; **Junie CLI + WebStorm** then drove the coach-facing scouting and workflow features—early/late game weighting, opponent scouting reports, prep sheets, and full macro & objective scouting—across 7 recorded runs.

## The rules we gave the agent

`.junie/guidelines.md` is short and specific to this project. The three rules that mattered most:

1. **Test first, at the public function, with worked examples.** Expected values are written out by hand in the test, never recomputed the way the code does. This stops an agent from writing tests that pass by construction.
2. **Reuse, don't re-derive.** The statistics already exist (`teamDraftProfile`, `banImpact`, `nextBanCandidates`, Wilson ranges). A new view must call them, so numbers on screen cannot drift from the tested engine.
3. **Licensed data never leaves the machine.** GRID match data and extracts are git-ignored, and `npm run check:data` fails if any is tracked. Tests use hand-written records or invented demo teams. Junie ran this check at the end of every task.

## The runs

| # | Task given to Junie | Time | What came back | Human review |
|---|---|---|---|---|
| 1 | Group past games into early (games 1-2) and late (games 3-5) when weighting ban candidates (`gameMatch: 'phase'`), and make the board sentence say which games were counted | 1 min 44 s | 5 tests first, then the option, then README | 4 findings: the sentence said "in game 4" while counting games 3-5; a vague name (`samePhase`); no check on bad input; an unused constant |
| 2 | Fix those 4 findings | 1 min 10 s | All 4 fixed, tests updated | One more bug found on re-read (with only the side known, the sentence said "in games 3-5"). Fixed by hand, test first. The only line in this feature not written by Junie |
| 3 | Opponent scouting report view model for the board (`src/board/report.ts`): top picks, bans against, blue-side first picks, late-series shifts, ban effects, every line with its sample | 4 min 38 s | 7 tests with literal expected sentences, then the module. Also noticed the TypeScript config did not enable JSX for the new UI and fixed it | 2 findings: "won 6." read as six games in total; ban effects listed champions that were never banned or locked, which is noise for a coach |
| 4 | Fix those 2 findings | 1 min 47 s | Tests changed first ("won 6 of them."), filter added before the top-3 cut, locked-only champions kept on purpose | Accepted. Junie also reported that the Vite config rejected the `test` key during type checking; fixed by importing `defineConfig` from `vitest/config` |
| 5 | "Copy prep sheet" button: a plain-text sheet for the next game built only from existing board functions | 2 min 53 s | Prep sheet module, tests, button | No changes needed after reading the diff and running the full test suite |
| 6 | End-to-end Macro Scouting: GRID ISO-8601 duration & objective parser (`src/ingest/parse-feed.ts`), `src/scouting/macro.ts` with Wilson ranges, synthetic demo styles, UI panel, prep sheet, methodology doc, and unit tests | 6 min 34 s | 12 files created/updated, 195 tests passing, `tsc` and `check:data` green | Validating against the local 745-series GRID feed plus independent code review caught 2 real-data schema bugs (`slay*Drake` `completedFirst` is per-element, causing both teams to be flagged on `firstDragon`; `structuresDestroyed` includes inhibitors and Nexus) plus missing Wilson ranges in macro prose and repeated small-sample caveats |
| 7 | Fix all real-GRID and independent-review findings: replace `firstDragon` with `firstVoidGrub`, read pure towers from `destroyTower`, add Wilson ranges & clean empty/small-sample prose, enforce demo invariants, and add regression tests | 2 min 48 s | 10 files updated, `demo-series.json` regenerated, 197 tests passing, `tsc` and `check:data` green | Verified on 50 real GRID series (79 games: 0 double-counts on first blood/tower/void grub, 950 pure towers (`destroyTower` only)) and accepted after independent re-review |

Commits with Junie work say "written with Junie CLI" or "Junie CLI" in the message. Runs 1 and 2 share one commit (6c99c09) together with one fix made by hand, which the message notes. Runs 3-5 each have their own commit (d8df4e5, 41d83c9, 979e32a). Runs 6 and 7 land in the macro scouting feature PR (test-first implementation plus real-GRID and independent-review fixes).

## What worked

- **Small, closed tasks with a named seam.** "Create `src/board/report.ts` exporting `opponentReport(records, teamId, options)` with these fields" produced code that slotted into the UI with no glue. Open-ended asks were avoided.
- **Literal expected strings.** Because the tests spell out sentences such as "Azir: picked in 9 of 20 games (45%), won 6 of them.", review was reading English, not re-deriving math. The wording bug in run 3 was obvious in the test file before looking at the code.
- **The agent runs the gates.** Each task ended with `npm test`, `npm run typecheck` and `npm run check:data`. Junie reported a failing type check it had not caused (run 4) instead of hiding it.

## What we learned

- **Review the sentences, not only the numbers.** Both bugs that reached review were about what a sentence claimed ("in game 4" vs games 3-5, "won 6"). A coach reads the sentence, so the sentence is the product.
- **Keep the human fix tiny and test-first too.** The one hand fix (run 2) followed the same rule: failing test, then the one-line change.
- **Guidelines file beats long prompts.** Putting the data rules and test style in `.junie/guidelines.md` meant each task prompt could be a few lines about the feature itself.
- **Verify agent code against real feeds, not only fixtures.** Unit fixtures passed on run 6, but testing against the local 745-series GRID starter feed immediately revealed that `completedFirst` on elemental drakes is per-element (double-counting both teams) and `structuresDestroyed` counts inhibitors and Nexus. Run 7 fixed both with regression tests in under three minutes.

## Reproduce

```bash
npm install
npm test            # all suites, including the Junie-written ones (tests/macro.test.ts, tests/report.test.ts, tests/next-bans-phase.test.ts)
git log --oneline   # Junie commits are labelled
```
