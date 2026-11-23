import { describe, expect, it } from 'vitest';
import { teamDraftProfile } from '../src/scouting/tendencies';
import type { SeriesRecord, GameRecord } from '../src/ingest/parse-feed';

const A = { id: '1', name: 'Alpha' };
const B = { id: '2', name: 'Beta' };

const g = (
  gameNumber: number,
  blue: typeof A,
  winnerId: string,
  d: { bluePicks?: string[]; redPicks?: string[]; blueBans?: string[]; redBans?: string[] },
): GameRecord => {
  const red = blue === A ? B : A;
  let seq = 0;
  const mk = (type: 'ban' | 'pick', teamId: string, list: string[] = []) =>
    list.map((champion) => ({ seq: ++seq, type, teamId, champion }));
  return {
    gameNumber,
    blue,
    red,
    winnerId,
    actions: [
      ...mk('ban', blue.id, d.blueBans),
      ...mk('ban', red.id, d.redBans),
      ...mk('pick', blue.id, d.bluePicks),
      ...mk('pick', red.id, d.redPicks),
    ],
  };
};

const series = (id: string, games: GameRecord[], valid = true): SeriesRecord => ({
  seriesId: id,
  bestOf: 3,
  startedAt: '2026-01-10T10:00:00.000Z',
  valid,
  teams: [A, B],
  games,
});

const data: SeriesRecord[] = [
  series('S1', [
    g(1, A, '1', { bluePicks: ['Sejuani', 'Azir'], redPicks: ['Vi'], blueBans: ['Kalista'], redBans: ['Rumble'] }),
    g(2, B, '2', { bluePicks: ['Vi'], redPicks: ['Maokai', 'Corki'], blueBans: ['Rumble'], redBans: ['Kalista'] }),
    g(3, A, '1', { bluePicks: ['Skarner', 'Taliyah'], redPicks: ['Xin Zhao'], blueBans: ['Kalista'], redBans: ['Rumble'] }),
  ]),
  series('S2', [
    g(1, A, '2', { bluePicks: ['Sejuani', 'Corki'], redPicks: ['Vi'], blueBans: ['Yone'], redBans: ['Rumble'] }),
    g(2, A, '1', { bluePicks: ['Maokai', 'Azir'], redPicks: ['Vi'], blueBans: ['Kalista'], redBans: ['Aurora'] }),
  ]),
];

describe('teamDraftProfile', () => {
  const p = teamDraftProfile(data, '1');

  it('counts the games the team played', () => {
    expect(p.games).toBe(5);
    expect(p.team).toEqual(A);
  });

  it('ranks picks with count, rate, sample size and wins', () => {
    expect(p.picks[0]).toEqual({ champion: 'Azir', count: 2, of: 5, rate: 0.4, wins: 2 });
    expect(p.picks.find((x) => x.champion === 'Sejuani')).toEqual({ champion: 'Sejuani', count: 2, of: 5, rate: 0.4, wins: 1 });
  });

  it('separates bans the team makes from bans made against it', () => {
    expect(p.bansBy[0]).toMatchObject({ champion: 'Kalista', count: 4, of: 5, rate: 0.8 });
    expect(p.bansAgainst[0]).toMatchObject({ champion: 'Rumble', count: 4, of: 5, rate: 0.8 });
  });

  it('breaks picks down by game number so late-series shifts are visible', () => {
    expect(p.byGameNumber[1]?.games).toBe(2);
    expect(p.byGameNumber[1]?.picks[0]).toMatchObject({ champion: 'Sejuani', count: 2, of: 2, rate: 1 });
    expect(p.byGameNumber[3]?.games).toBe(1);
    expect(p.byGameNumber[3]?.picks.map((x) => x.champion).sort()).toEqual(['Skarner', 'Taliyah']);
  });

  it('breaks picks down by side', () => {
    expect(p.bySide.blue.games).toBe(4);
    expect(p.bySide.red.games).toBe(1);
    expect(p.bySide.red.picks.map((x) => x.champion).sort()).toEqual(['Corki', 'Maokai']);
  });

  it('reports the first pick when the team is on blue side', () => {
    expect(p.blueFirstPick[0]).toMatchObject({ champion: 'Sejuani', count: 2, of: 4, rate: 0.5 });
  });

  it('ignores invalid series and series without the team', () => {
    const extra = [...data, series('S3', [g(1, A, '1', { bluePicks: ['Azir'] })], false)];
    expect(teamDraftProfile(extra, '1').games).toBe(5);
    expect(teamDraftProfile(data, '999').games).toBe(0);
  });

  it('can be limited to games against one opponent', () => {
    expect(teamDraftProfile(data, '1', { opponentId: '2' }).games).toBe(5);
    expect(teamDraftProfile(data, '1', { opponentId: '3' }).games).toBe(0);
  });
});
