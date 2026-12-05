# Methodology

## The problem

In a Fearless Draft series every champion picked in game 1 is gone for the rest of the series. By game 3 or game 5 each team's comfort pool has shrunk, and the useful question for a coach is no longer "what does this team like" but "what does this team still have, and which of those should we take away now". Today that answer lives in spreadsheets: one tab of past drafts, one tab of picks so far, and a coach counting by hand between games.

Fearless Board puts the series and the scouting on one screen and keeps them in sync: every pick on the board updates what is locked, what is left by position, and which bans are worth spending in the next game.

## Approach

1. **Rules first, as plain functions.** The tournament draft order (bans 3-3, picks 1-2-2-1, bans 2-2, picks 1-2-1), hard and soft Fearless, and series scoring are pure TypeScript functions with tests. The UI only renders their results, so a rule is enforced in one place and the board cannot show a state the rules forbid. When a champion is refused, the board says why: "locked · G1".
2. **Read the match history once.** `npm run ingest` turns the official GRID series feeds into a small local list of drafts (who banned and picked what, in which order, on which side, and who won). The browser opens that file directly; nothing is uploaded. The public demo uses four invented teams instead, because the licensed data cannot be published.
3. **Count from the team's own turn.** A pick rate is "picked in X of Y games where it was still there on their turn": a game only counts when the champion was not locked by Fearless and not banned or taken before the team's first pick. Without this, a champion banned against the team in most games looks unpopular when it is actually feared.
4. **Weight toward the game being prepared.** Past games with the same game number and the same side as the next game count in full; others count half (adjustable, and an option groups games 1-2 and 3-5). This answers "how does their draft shift in game 3, 4 or 5" without throwing away the rest of the data.
5. **Rank bans by reliance, not by a single lucky streak.** Candidates are ordered by weighted pick rate times the low end of the 95% Wilson range of the win rate when picked. A champion the team takes often and wins with ranks high; three lucky games do not, because the low end of a range over three games stays low.
6. **Say how sure we are.** Every rate carries its sample ("7 of 12"). Below five games the board gives counts only and says "too few games". Ban effects ("with Rumble banned: 48% wins in 42 games vs 75% in 12 with it open") are called clear only when the two ranges do not overlap, and the board says when they overlap.
7. **Keep positions honest.** The data has no position on draft actions, so positions come from a hand-written table. Unknown champions are shown as "position unknown" instead of guessed. The board shows, per position, how many of the champions each team has played are still open.

## What it answers

- "What pick/ban tendencies repeat most often for this opponent?" Draft habits panel: most picked, banned against them, blue-side first pick, each with its sample.
- "How does the opponent's draft strategy shift in a Fearless Draft game 3, 4 or 5?" Games 1-2 vs 3-5 sentences, and ban candidates weighted to the next game's number and side.
- "What should we ban next?" The ban list for the game on the board, recomputed after every pick and ban, without champions already locked or banned.
- "What does a ban cost them?" Win rate with the champion banned or Fearless-locked against open, with ranges, plus what they pick instead in the same position.
- "How does the opponent play around objectives and game length?" First-objective rates (with 95% Wilson ranges, or counts on small samples), objective averages, and win rates for games under 30 minutes vs. 30 minutes or longer, with samples.

## Deliberate limits

- No "live predicted win rate". With tens of games per team, a single percentage for a draft would look precise and be mostly noise. The board shows the evidence behind each number instead.
- Bans are not random: a team may get a champion banned mostly by stronger opponents. A drop in win rate is a reason to look closer, not proof.
- The game and side weights are chosen values, not fitted. Many candidates are compared at once without a multiple-comparison correction.
- Macro summaries use games with macro data only; games without a positive known duration or winner do not contribute to pace win rates. Missing objective fields within a macro game default to zero or false, so incomplete feeds can undercount objectives. Tower counts use `destroyTower` only, excluding inhibitors and Nexus. Dragon counts exclude Elder Dragon. First dragon is omitted because final GRID `seriesState` snapshots only flag the first kill per elemental drake type; jungle paths are not tracked.
