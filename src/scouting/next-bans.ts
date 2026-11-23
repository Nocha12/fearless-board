import { mainRoleOf, playsRole, type Role } from '../data/champion-roles';
import { lockedChampions, type FearlessMode, type Series } from '../draft/series';
import type { SeriesRecord } from '../ingest/parse-feed';
import type { Side } from '../draft/sequence';
import { intervalsOverlap, wilsonRange, type Interval } from './stats';
import { countPicks, openOnTurn, splitByChampion, teamGames, winRecord, type TeamGame, type WinRecord } from './team-games';

/** One champion worth considering as a ban against the scouted team in the next game. */
export interface BanCandidate {
  champion: string;
  /** Main position from the hand-written table; null when the champion is not in it. */
  role: Role | null;
  /**
   * Past games where the champion was still there on one of the team's pick turns: not
   * Fearless-locked, and not banned by either team or taken by the opponent before the team's first pick.
   */
  openGames: number;
  /** Share of those games in which the team picked it. */
  pickRate: number;
  /**
   * The same share with each past game weighted by how much it resembles the next game (same game
   * number in the series, same side). Equal to `pickRate` when nothing is known about the next game.
   */
  weightedPickRate: number;
  /**
   * Sum of the weights of the open games and of the picked games: a game at half weight counts as
   * half a game. Equal to `openGames` and `picked.games` when nothing is known about the next game.
   */
  weightedOpenGames: number;
  weightedPickedGames: number;
  /** Weighted win rate when picked, and its 95% range over `weightedPickedGames`. Null when that is 0. */
  weightedWinRate: number | null;
  weightedWinRange: Interval | null;
  /** Unweighted counts over the past games that match what is known about the next game; null when nothing is known. */
  fit: { gameNumber: number | null; side: Side | null; openGames: number; pickedGames: number; games: 'exact' | 'early' | 'late' } | null;
  /** The team's record in the games where it picked the champion. */
  picked: WinRecord;
  /**
   * The team's record with the champion not banned by the opponent and not locked, and with it
   * banned by the opponent at any point in the draft. This is the ban-impact split, wider than `openGames`.
   */
  available: WinRecord;
  banned: WinRecord;
  /** banned win rate minus available win rate; null when either side has no games. */
  banChange: number | null;
  /** True when the 95% ranges of the banned and open win rates do not overlap. */
  banClear: boolean;
  /**
   * Champions the team has picked that can play this position according to the position table
   * (flex picks count in each of their positions), and which of them are still open right now.
   */
  roleOpen: { role: Role; open: string[]; total: number } | null;
  /**
   * weightedPickRate times the low end of weightedWinRange. A champion the team takes often and
   * wins with scores high; a few lucky games do not, because the low end stays low.
   * It is an ordering aid, not a probability.
   */
  score: number;
  /** False when `weightedOpenGames` or `weightedPickedGames` is below `minSample`. */
  enoughSample: boolean;
}

export interface NextBanOptions {
  /** Champions the team cannot pick in the next game: Fearless locks, plus bans already made in this draft. */
  locked: readonly string[];
  /**
   * Fearless mode the past series were played under, used to work out what was open in each past
   * game. Match records do not carry it; the default is hard, which is what the hackathon data follows.
   */
  historyMode?: FearlessMode;
  minSample?: number;
  top?: number;
  opponentId?: string;
  /** What is known about the game about to be drafted: its number in the series and the scouted team's side. */
  next?: { gameNumber?: number; side?: Side };
  /**
   * How to decide whether a past game matches the next game's number.
   * - `'exact'` (default): the game number must be identical.
   * - `'phase'`: games 1-2 are the early phase, games 3-5 are the late phase; a past game in the
   *   same phase gets full weight.
   */
  gameMatch?: 'exact' | 'phase';
  /**
   * Weight (0 to 1) of a past game with a different game number, and of one played on the other
   * side. Defaults 0.5 each; they multiply. These are chosen values, not fitted to data: 1 ignores
   * the difference, 0 uses matching games only. With `gameMatch: 'exact'` (the default) the game
   * number must match exactly: for game 4, a past game 3 weighs the same as a past game 1.
   * With `gameMatch: 'phase'`, games 1-2 are early and 3-5 are late; a past game in the same
   * phase gets full weight. Both are unused when `next` is not given.
   */
  otherGameWeight?: number;
  otherSideWeight?: number;
}

const unitWeight = (name: string, value: number): number => {
  if (!(value >= 0 && value <= 1)) throw new Error(`${name} must be between 0 and 1`);
  return value;
};

/** Weighted share of `games` where `hit` holds; `games` in the result is the sum of the weights. */
const weightedRate = (games: readonly TeamGame[], weight: (g: TeamGame) => number, hit: (g: TeamGame) => boolean) => {
  let sum = 0;
  let hits = 0;
  for (const g of games) {
    const w = weight(g);
    sum += w;
    if (hit(g)) hits += w;
  }
  return { rate: sum > 0 ? hits / sum : null, games: sum };
};

/**
 * Ranks the champions still open to a team by how much the team leans on them, from its past games.
 * Champions in `locked` are left out: banning them would waste a ban.
 */
export const nextBanCandidates = (records: readonly SeriesRecord[], teamId: string, options: NextBanOptions): BanCandidate[] => {
  const minSample = options.minSample ?? 5;
  const locked = new Set(options.locked);
  const next = options.next ?? {};
  if (next.gameNumber !== undefined && !(Number.isInteger(next.gameNumber) && next.gameNumber >= 1)) {
    throw new Error('next.gameNumber must be a positive whole number');
  }
  const otherGame = unitWeight('otherGameWeight', options.otherGameWeight ?? 0.5);
  const otherSide = unitWeight('otherSideWeight', options.otherSideWeight ?? 0.5);
  const matchMode: 'exact' | 'phase' = options.gameMatch ?? 'exact';
  if (options.gameMatch !== undefined && options.gameMatch !== 'exact' && options.gameMatch !== 'phase') {
    throw new Error(`gameMatch must be "exact" or "phase"`);
  }
  const isEarlyGame = (gn: number) => gn <= 2;
  const sameGame = (g: TeamGame) => {
    if (next.gameNumber === undefined) return true;
    if (matchMode === 'phase') return isEarlyGame(g.game.gameNumber) === isEarlyGame(next.gameNumber);
    return g.game.gameNumber === next.gameNumber;
  };
  const sameSide = (g: TeamGame) => next.side === undefined || g.side === next.side;
  const weight = (g: TeamGame) => (sameGame(g) ? 1 : otherGame) * (sameSide(g) ? 1 : otherSide);
  const known = next.gameNumber !== undefined || next.side !== undefined;
  const games = teamGames(records, teamId, { mode: options.historyMode ?? 'hard', opponentId: options.opponentId });
  const played = [...countPicks(games).keys()].sort((a, b) => a.localeCompare(b));

  const candidates = played
    .filter((champion) => !locked.has(champion))
    .map((champion): BanCandidate => {
      const split = splitByChampion(games, champion);
      const pickedGames = games.filter((g) => g.picks.includes(champion));
      const open = games.filter((g) => openOnTurn(g, champion));
      const picked = winRecord(pickedGames);
      const available = winRecord(split.available);
      const banned = winRecord(split.banned);
      const pickRate = open.length ? picked.games / open.length : 0;
      const taken = weightedRate(open, weight, (g) => g.picks.includes(champion));
      const wins = weightedRate(pickedGames, weight, (g) => g.won);
      const weightedPickRate = taken.rate ?? 0;
      const weightedWinRange = wins.rate === null ? null : wilsonRange(wins.rate, wins.games);
      const like = open.filter((g) => sameGame(g) && sameSide(g));
      const role = mainRoleOf(champion);
      const pool = role ? played.filter((c) => playsRole(c, role)) : [];
      return {
        champion,
        role,
        openGames: open.length,
        pickRate,
        weightedPickRate,
        weightedOpenGames: taken.games,
        weightedPickedGames: wins.games,
        weightedWinRate: wins.rate,
        weightedWinRange,
        fit: known
          ? {
              gameNumber: next.gameNumber ?? null,
              side: next.side ?? null,
              openGames: like.length,
              pickedGames: like.filter((g) => g.picks.includes(champion)).length,
              games: matchMode === 'phase' && next.gameNumber !== undefined ? (isEarlyGame(next.gameNumber) ? 'early' : 'late') : 'exact',
            }
          : null,
        picked,
        available,
        banned,
        banChange: available.winRate === null || banned.winRate === null ? null : banned.winRate - available.winRate,
        banClear: !intervalsOverlap(banned.range, available.range),
        roleOpen: role ? { role, open: pool.filter((c) => !locked.has(c)), total: pool.length } : null,
        score: weightedPickRate * (weightedWinRange?.low ?? 0),
        enoughSample: taken.games >= minSample && wins.games >= minSample,
      };
    })
    .sort(
      (a, b) =>
        Number(b.enoughSample) - Number(a.enoughSample) ||
        b.score - a.score ||
        b.picked.games - a.picked.games ||
        a.champion.localeCompare(b.champion),
    );
  return options.top === undefined ? candidates : candidates.slice(0, options.top);
};

/**
 * Same ranking for a series being played on the board: the locks come from the series and its
 * Fearless mode. Past series are still read with `historyMode`, whatever the mode of this series.
 * Past games are weighted toward the number of the game about to be played; pass `next.side` once
 * the scouted team's side is known.
 * `team` is the scouted team's name in the series, `teamId` its id in the match records.
 */
export const nextBansForSeries = (
  records: readonly SeriesRecord[],
  series: Series,
  scouted: { team: string; teamId: string },
  options: Omit<NextBanOptions, 'locked'> = {},
): BanCandidate[] => {
  if (series.winner) throw new Error('series already decided');
  return nextBanCandidates(records, scouted.teamId, {
    ...options,
    next: { gameNumber: options.next?.gameNumber ?? series.games.length + 1, side: options.next?.side },
    locked: lockedChampions(series, scouted.team),
  });
};

const pct = (rate: number): string => `${Math.round(rate * 100)}%`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line for the board. On a small sample it gives the counts and says so, without a percentage. */
export const describeBanCandidate = (c: BanCandidate): string => {
  const pool = c.roleOpen
    ? ` ${c.roleOpen.open.length} of ${c.roleOpen.total} ${c.roleOpen.total === 1 ? 'champion' : 'champions'} this team has picked ` +
      `that can play ${c.roleOpen.role} ${c.roleOpen.open.length === 1 ? 'is' : 'are'} still open.`
    : '';
  const head = `${c.champion}: picked in ${c.picked.games} of ${plural(c.openGames, 'game')} where it was still there on their turn`;
  const gameLabel =
    c.fit == null
      ? ''
      : c.fit.games === 'exact' && c.fit.gameNumber != null
        ? `in game ${c.fit.gameNumber}`
        : c.fit.games === 'early'
          ? 'in games 1-2'
          : c.fit.games === 'late'
            ? 'in games 3-5'
            : '';
  const sideLabel = c.fit?.side == null ? '' : `on ${c.fit.side} side`;
  const where = [gameLabel, sideLabel].filter(Boolean).join(' ');
  const fit = !c.fit || !where
    ? ''
    : c.fit.openGames === 0
      ? ` No past games ${where} where it was still there.`
      : ` ${where[0]!.toUpperCase()}${where.slice(1)}: picked in ${c.fit.pickedGames} of ${c.fit.openGames}.`;
  // The order comes from the weighted figures, so the line shows them whenever weighting is on.
  const weighted = fit
    ? ` Weighted toward those games: pick rate ${pct(c.weightedPickRate)}, ` +
      `win range ${Math.round((c.weightedWinRange?.low ?? 0) * 100)}-${pct(c.weightedWinRange?.high ?? 1)}.`
    : '';
  const record = `won ${c.picked.wins} of ${c.picked.games} with it`;
  if (!c.enoughSample) return `${head}, ${record}. Too few games to rank with confidence.${fit}${pool}`;
  return (
    `${head} (${pct(c.pickRate)}), ${record} ` +
    `(likely range ${Math.round((c.picked.range?.low ?? 0) * 100)}-${pct(c.picked.range?.high ?? 1)}).${fit}${weighted}${pool}`
  );
};
