import { describe, expect, it } from 'vitest';
import { banImpact, describeBanImpact } from '../src/scouting/ban-impact';
import { A, game, series } from './helpers/records';

// Azir for Alpha: free in 3 games (2 wins), denied in 3 games (1 win: 2 Fearless locks, 1 ban).
const data = [
  series('S1', [
    game(1, { won: true, picks: ['Azir', 'Vi'] }),
    game(2, { won: false, picks: ['Corki', 'Maokai'] }),
    game(3, { won: true, picks: ['Taliyah', 'Skarner'] }),
  ]),
  series('S2', [
    game(1, { won: false, picks: ['Corki', 'Vi'], oppBans: ['Azir'] }),
    game(2, { won: true, picks: ['Azir', 'Sejuani'] }),
  ]),
  series('S3', [game(1, { won: false, picks: ['Ahri', 'Sejuani'] })]),
];

describe('banImpact', () => {
  const azir = banImpact(data, A.id).find((x) => x.champion === 'Azir')!;

  it('splits the team games by whether the champion was open to them', () => {
    expect(azir.available).toEqual({ games: 3, wins: 2, winRate: 2 / 3 });
    expect(azir.denied).toEqual({ games: 3, wins: 1, winRate: 1 / 3 });
    expect(azir.picked).toEqual({ games: 2, wins: 2, winRate: 1 });
  });

  it('says how the champion was denied: opponent ban or Fearless lock', () => {
    expect(azir.deniedByBan).toBe(1);
    expect(azir.deniedByLock).toBe(2);
  });

  it('reports the win rate change when denied', () => {
    expect(azir.winRateChange).toBeCloseTo(-1 / 3);
  });

  it('lists what the team picks instead, with both samples', () => {
    expect(azir.replacements[0]).toEqual({
      champion: 'Corki',
      count: 2,
      of: 3,
      rate: 2 / 3,
      wins: 0,
      rateWhenAvailable: 0,
      availableGames: 3,
    });
    expect(azir.replacements.map((r) => r.champion)).not.toContain('Azir');
  });

  it('flags small samples instead of trusting them', () => {
    expect(azir.enoughSample).toBe(false);
    expect(banImpact(data, A.id, { minSample: 3 }).find((x) => x.champion === 'Azir')!.enoughSample).toBe(true);
  });

  it('ignores Fearless locks in standard draft', () => {
    const std = banImpact(data, A.id, { mode: 'none' }).find((x) => x.champion === 'Azir')!;
    expect(std.denied.games).toBe(1);
    expect(std.available.games).toBe(5);
    expect(std.deniedByLock).toBe(0);
  });

  it('in soft Fearless only the team own earlier picks lock a champion', () => {
    const d = [
      series('S1', [
        game(1, { won: true, picks: ['Vi'], oppPicks: ['Azir'] }),
        game(2, { won: true, picks: ['Azir'] }),
        game(3, { won: false, picks: ['Corki'] }),
      ]),
    ];
    const soft = banImpact(d, A.id, { mode: 'soft' }).find((x) => x.champion === 'Azir')!;
    expect(soft.available.games).toBe(2);
    expect(soft.deniedByLock).toBe(1);
    const hard = banImpact(d, A.id).find((x) => x.champion === 'Azir')!;
    expect(hard.deniedByLock).toBe(2);
  });

  it('skips invalid series and leaves the win rate empty when a side has no games', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] })]), series('S2', [game(1, { won: false, picks: ['Azir'] })], false)];
    const only = banImpact(d, A.id)[0]!;
    expect(only.available.games).toBe(1);
    expect(only.denied).toEqual({ games: 0, wins: 0, winRate: null });
    expect(only.winRateChange).toBeNull();
  });

  it('puts reliable results first, biggest win rate drop on top', () => {
    const ranked = banImpact(data, A.id, { minSample: 3 });
    expect(ranked[0]!.champion).toBe('Azir');
    expect(ranked.findIndex((x) => !x.enoughSample)).toBeGreaterThan(0);
  });
});

describe('describeBanImpact', () => {
  it('states the change with both samples when there are enough games', () => {
    const azir = banImpact(data, A.id, { minSample: 3 }).find((x) => x.champion === 'Azir')!;
    expect(describeBanImpact(azir)).toBe(
      'Without Azir: 33% wins (1 of 3) vs 67% with it open (2 of 3). Most common replacement: Corki (2 of 3).',
    );
  });

  it('does not state a trend on a small sample', () => {
    const azir = banImpact(data, A.id).find((x) => x.champion === 'Azir')!;
    expect(describeBanImpact(azir)).toBe(
      'Without Azir: 1 win in 3 games, against 2 wins in 3 with it open. Too few games to call it a trend.',
    );
  });
});
