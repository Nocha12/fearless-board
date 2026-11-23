import type { GameRecord, SeriesRecord, TeamRef } from '../../src/ingest/parse-feed';

export const A: TeamRef = { id: '1', name: 'Alpha' };
export const B: TeamRef = { id: '2', name: 'Beta' };

export interface GameSpec {
  blue?: TeamRef;
  won: boolean;
  picks?: string[];
  oppPicks?: string[];
  bans?: string[];
  oppBans?: string[];
}

/** Game seen from team A: `picks`/`bans` are A's, `opp*` are B's. */
export const game = (gameNumber: number, spec: GameSpec): GameRecord => {
  const blue = spec.blue ?? A;
  const red = blue === A ? B : A;
  let seq = 0;
  const mk = (type: 'ban' | 'pick', teamId: string, list: string[] = []) =>
    list.map((champion) => ({ seq: ++seq, type, teamId, champion }));
  return {
    gameNumber,
    blue,
    red,
    winnerId: spec.won ? A.id : B.id,
    actions: [
      ...mk('ban', A.id, spec.bans),
      ...mk('ban', B.id, spec.oppBans),
      ...mk('pick', A.id, spec.picks),
      ...mk('pick', B.id, spec.oppPicks),
    ],
  };
};

export const series = (seriesId: string, games: GameRecord[], valid = true): SeriesRecord => ({
  seriesId,
  bestOf: 5,
  startedAt: '2026-01-10T10:00:00.000Z',
  valid,
  teams: [A, B],
  games,
});
