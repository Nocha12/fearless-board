import { isComplete, newGameDraft, picksOf, type GameDraft } from './game';

/** hard: a picked champion is gone for both teams. soft: only for the team that picked it. */
export type FearlessMode = 'hard' | 'soft' | 'none';

export interface SeriesGame {
  gameNumber: number;
  blueTeam: string;
  redTeam: string;
  draft: GameDraft;
  winner: string;
}

export interface Series {
  teamA: string;
  teamB: string;
  bestOf: 1 | 3 | 5;
  mode: FearlessMode;
  games: readonly SeriesGame[];
  winner?: string;
}

export const newSeries = (opts: Pick<Series, 'teamA' | 'teamB' | 'bestOf' | 'mode'>): Series => ({
  ...opts,
  games: [],
});

const otherTeam = (series: Series, team: string): string => {
  if (team === series.teamA) return series.teamB;
  if (team === series.teamB) return series.teamA;
  throw new Error(`${team} is not in this series`);
};

const picksByTeam = (game: SeriesGame, team: string): string[] =>
  picksOf(game.draft, game.blueTeam === team ? 'blue' : 'red');

export const lockedChampions = (series: Series, team: string): string[] => {
  otherTeam(series, team);
  if (series.mode === 'none') return [];
  const locked = series.games.flatMap((g) =>
    series.mode === 'hard' ? [...picksOf(g.draft, 'blue'), ...picksOf(g.draft, 'red')] : picksByTeam(g, team),
  );
  return [...new Set(locked)];
};

export const recordGame = (
  series: Series,
  game: { blueTeam: string; draft: GameDraft; winner: string },
): Series => {
  if (series.winner) throw new Error('series already decided');
  if (!isComplete(game.draft)) throw new Error('draft incomplete');
  const redTeam = otherTeam(series, game.blueTeam);
  otherTeam(series, game.winner);
  const entry: SeriesGame = { gameNumber: series.games.length + 1, redTeam, ...game };
  for (const team of [entry.blueTeam, redTeam]) {
    const locked = lockedChampions(series, team);
    const broken = picksByTeam(entry, team).find((c) => locked.includes(c));
    if (broken) throw new Error(`${team} picked ${broken}, which is locked by Fearless`);
  }
  const games = [...series.games, entry];
  const needed = Math.ceil(series.bestOf / 2);
  const winner = [series.teamA, series.teamB].find((t) => games.filter((g) => g.winner === t).length >= needed);
  return { ...series, games, ...(winner ? { winner } : {}) };
};

/**
 * Draft for the next game. In soft Fearless each team has its own locks, so the shared
 * lock list is empty there and callers check lockedChampions per team.
 */
export const startNextGame = (series: Series): { gameNumber: number; draft: GameDraft } => {
  if (series.winner) throw new Error('series already decided');
  const locked = series.mode === 'hard' ? lockedChampions(series, series.teamA) : [];
  return { gameNumber: series.games.length + 1, draft: newGameDraft(locked) };
};

export type RolePool = Record<string, readonly string[]>;

export const remainingPool = (
  series: Series,
  team: string,
  pool: RolePool,
): Record<string, { left: string[]; total: number }> => {
  const locked = new Set(lockedChampions(series, team));
  return Object.fromEntries(
    Object.entries(pool).map(([role, champs]) => [
      role,
      { left: champs.filter((c) => !locked.has(c)), total: champs.length },
    ]),
  );
};
