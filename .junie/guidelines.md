# Junie guidelines for Fearless Board

## Project
- TypeScript (strict, `noUncheckedIndexedAccess`), Vite + React 19 for the board UI, Vitest for tests.
- Domain logic lives in pure functions under `src/` (`draft/`, `scouting/`, `board/`). UI components under `src/ui/` only render and dispatch; they never compute statistics themselves.
- Run `npm test`, `npm run typecheck` and `npm run check:data` before you finish. All must pass.

## How to work
- Test first: write one failing test at the public function you are adding, make it pass, then the next. Tests go in `tests/`, named after the module.
- Expected values in tests come from a worked example written by hand in the test, never recomputed the way the code does.
- Reuse the existing functions (`teamDraftProfile`, `setShiftSummary`, `banImpact`, `describeBanImpact`, `describeLockImpact`, `nextBanCandidates`, `describeBanCandidate`) instead of re-deriving numbers.
- Every rate shown to a coach carries its sample size ("7 of 12"). With too few games say so instead of giving a percentage.

## Data rules (licensed data)
- The official GRID match data and anything extracted from it (`data/derived/`, `*.jsonl`, `*.zst`) must never be committed, bundled into the web build, or copied into tests. Tests use hand-written records (`tests/helpers/records.ts`) or the invented demo teams in `data/demo/`.
- Champions are names only: no Riot images, icons or splash art.

## Style
- Small modules, named exports, no default exports except React components' files if needed.
- Plain English in UI text: short sentences, no jargon beyond draft terms coaches use (ban, pick, Fearless lock, game 3).
