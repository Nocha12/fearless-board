import type { GameRecord, SeriesRecord, TeamRef } from '../ingest/parse-feed';

/** One champion's share of a sample. `of` is the sample size, shown next to every rate. */
export interface Tendency {
  champion: string;
  count: number;
  of: number;
  rate: number;
  wins: number;
}

export interface Breakdown {
  games: number;
  picks: Tendency[];
  bansBy: Tendency[];
  bansAgainst: Tendency[];
}

export interface TeamDraftProfile extends Breakdown {
  team: TeamRef | null;
  byGameNumber: Record<number, Breakdown>;
  bySide: { blue: Breakdown; red: Breakdown };
  blueFirstPick: Tendency[];
}

export interface ProfileFilter {
  opponentId?: string;
}

interface TeamGame {
  game: GameRecord;
  side: 'blue' | 'red';
  won: boolean;
}

const rank = (games: TeamGame[], championsOf: (g: TeamGame) => string[]): Tendency[] => {
  const tally = new Map<string, { count: number; wins: number }>();
  for (const g of games) {
    for (const champion of new Set(championsOf(g))) {
      const t = tally.get(champion) ?? { count: 0, wins: 0 };
      t.count += 1;
      if (g.won) t.wins += 1;
      tally.set(champion, t);
    }
  }
  return [...tally.entries()]
    .map(([champion, t]) => ({ champion, count: t.count, of: games.length, rate: t.count / games.length, wins: t.wins }))
    .sort((a, b) => b.count - a.count || b.wins - a.wins || a.champion.localeCompare(b.champion));
};

const actionsOf = (g: TeamGame, type: 'ban' | 'pick', own: boolean, teamId: string): string[] =>
  g.game.actions.filter((a) => a.type === type && (a.teamId === teamId) === own).map((a) => a.champion);

const breakdown = (games: TeamGame[], teamId: string): Breakdown => ({
  games: games.length,
  picks: rank(games, (g) => actionsOf(g, 'pick', true, teamId)),
  bansBy: rank(games, (g) => actionsOf(g, 'ban', true, teamId)),
  bansAgainst: rank(games, (g) => actionsOf(g, 'ban', false, teamId)),
});

export const teamDraftProfile = (
  records: readonly SeriesRecord[],
  teamId: string,
  filter: ProfileFilter = {},
): TeamDraftProfile => {
  const games: TeamGame[] = [];
  let team: TeamRef | null = null;
  for (const series of records) {
    if (!series.valid) continue;
    for (const game of series.games) {
      const side = game.blue.id === teamId ? 'blue' : game.red.id === teamId ? 'red' : null;
      if (!side) continue;
      const opponent = side === 'blue' ? game.red : game.blue;
      if (filter.opponentId && opponent.id !== filter.opponentId) continue;
      team = side === 'blue' ? game.blue : game.red;
      games.push({ game, side, won: game.winnerId === teamId });
    }
  }

  const byGameNumber: Record<number, Breakdown> = {};
  for (const n of [...new Set(games.map((g) => g.game.gameNumber))].sort((a, b) => a - b)) {
    byGameNumber[n] = breakdown(games.filter((g) => g.game.gameNumber === n), teamId);
  }
  const blueGames = games.filter((g) => g.side === 'blue');

  return {
    team,
    ...breakdown(games, teamId),
    byGameNumber,
    bySide: { blue: breakdown(blueGames, teamId), red: breakdown(games.filter((g) => g.side === 'red'), teamId) },
    blueFirstPick: rank(blueGames, (g) => actionsOf(g, 'pick', true, teamId).slice(0, 1)),
  };
};
