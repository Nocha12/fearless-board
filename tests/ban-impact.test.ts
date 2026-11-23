import { describe, expect, it } from 'vitest';
import { banImpact, describeBanImpact, describeLockImpact } from '../src/scouting/ban-impact';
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
    expect(azir.available).toMatchObject({ games: 3, wins: 2, winRate: 2 / 3 });
    expect(azir.denied).toMatchObject({ games: 3, wins: 1, winRate: 1 / 3 });
    expect(azir.picked).toMatchObject({ games: 2, wins: 2, winRate: 1 });
  });

  it('says how the champion was denied: opponent ban or Fearless lock', () => {
    expect(azir.deniedByBan).toBe(1);
    expect(azir.deniedByLock).toBe(2);
  });

  it('keeps the win rate when banned apart from the win rate when Fearless-locked', () => {
    expect(azir.banned).toMatchObject({ games: 1, wins: 0, winRate: 0 });
    expect(azir.locked).toMatchObject({ games: 2, wins: 1, winRate: 0.5 });
    expect(azir.banChange).toBeCloseTo(0 - 2 / 3);
  });

  it('compares locked games only with open games from game 2 on, where a lock is possible', () => {
    // Open to Alpha after game 1 only in S2 game 2 (a win).
    expect(azir.availableLate).toMatchObject({ games: 1, wins: 1, winRate: 1 });
    expect(azir.lockChange).toBeCloseTo(0.5 - 1);
  });

  it('puts a 95% range next to every win rate', () => {
    // Wilson interval for 2 of 3 and 1 of 2.
    expect(azir.available.range!.low).toBeCloseTo(0.2077, 3);
    expect(azir.available.range!.high).toBeCloseTo(0.9385, 3);
    expect(azir.locked.range!.low).toBeCloseTo(0.0945, 3);
    expect(azir.locked.range!.high).toBeCloseTo(0.9055, 3);
  });

  it('calls a ban effect clear only when the banned and open ranges do not overlap', () => {
    expect(azir.banClear).toBe(false);
    const wins = Array.from({ length: 20 }, (_, i) => series(`W${i}`, [game(1, { won: true, picks: ['Azir'] })]));
    const losses = Array.from({ length: 20 }, (_, i) => series(`L${i}`, [game(1, { won: false, picks: ['Corki'], oppBans: ['Azir'] })]));
    const clear = banImpact([...wins, ...losses], A.id).find((x) => x.champion === 'Azir')!;
    expect(clear.banClear).toBe(true);
    expect(describeBanImpact(clear)).toContain('The ranges do not overlap.');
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

  it('shows only replacements that play the same position', () => {
    // Vi, Maokai and Skarner were also picked in the games without Azir, but they are junglers.
    expect(azir.role).toBe('mid');
    expect(azir.replacements.map((r) => r.champion)).toEqual(['Corki', 'Taliyah']);
    const all = banImpact(data, A.id, { anyRole: true }).find((x) => x.champion === 'Azir')!;
    expect(all.replacements.map((r) => r.champion)).toEqual(expect.arrayContaining(['Corki', 'Maokai', 'Skarner', 'Vi']));
  });

  it('counts a flex pick as a replacement when it can play the position', () => {
    const d = [
      series('S1', [game(1, { won: true, picks: ['Vi'] })]),
      series('S2', [game(1, { won: true, picks: ['Taliyah', 'Azir'], oppBans: ['Vi'] })]),
    ];
    const vi = banImpact(d, A.id).find((x) => x.champion === 'Vi')!;
    expect(vi.replacements.map((r) => r.champion)).toEqual(['Taliyah']);
  });

  it('falls back to every pick when the position of the champion is not in the table', () => {
    const d = [
      series('S1', [game(1, { won: true, picks: ['Mystery'] })]),
      series('S2', [game(1, { won: true, picks: ['Azir', 'Vi'], oppBans: ['Mystery'] })]),
    ];
    const m = banImpact(d, A.id).find((x) => x.champion === 'Mystery')!;
    expect(m.role).toBeNull();
    expect(m.replacements.map((r) => r.champion)).toEqual(['Azir', 'Vi']);
  });

  it('flags small samples instead of trusting them', () => {
    expect(azir.enoughSample).toBe(false);
    expect(banImpact(data, A.id, { minSample: 1 }).find((x) => x.champion === 'Azir')!.enoughSample).toBe(true);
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
    expect(only.denied).toEqual({ games: 0, wins: 0, winRate: null, range: null });
    expect(only.banChange).toBeNull();
    expect(only.lockChange).toBeNull();
  });

  it('judges the sample on banned games, not on locked ones', () => {
    // Azir: 3 open games, 2 locked, 1 banned.
    expect(banImpact(data, A.id, { minSample: 2 }).find((x) => x.champion === 'Azir')!.enoughSample).toBe(false);
    expect(banImpact(data, A.id, { minSample: 1 }).find((x) => x.champion === 'Azir')!.enoughSample).toBe(true);
    expect(banImpact(data, A.id, { minSample: 2 }).find((x) => x.champion === 'Azir')!.enoughLockSample).toBe(false);
  });

  it('ranks a clear ban effect above a bigger drop that may be chance', () => {
    const many = (id: string, n: number, spec: Parameters<typeof game>[1]) =>
      Array.from({ length: n }, (_, i) => series(`${id}${i}`, [game(1, spec)]));
    const d = [
      // Azir: 71 of 105 open, 40 of 100 banned. A smaller drop, but the ranges do not overlap.
      ...many('a', 70, { won: true, picks: ['Azir', 'Jinx'] }),
      ...many('b', 30, { won: false, picks: ['Azir', 'Jinx'] }),
      ...many('c', 40, { won: true, picks: ['Corki', 'Jinx'], oppBans: ['Azir'] }),
      ...many('d', 60, { won: false, picks: ['Corki', 'Jinx'], oppBans: ['Azir'] }),
      // Jinx: 110 of 200 open, 1 of 5 banned. A bigger drop, but 5 games leave a wide range.
      ...many('e', 1, { won: true, picks: ['Azir', 'Ashe'], oppBans: ['Jinx'] }),
      ...many('f', 4, { won: false, picks: ['Azir', 'Ashe'], oppBans: ['Jinx'] }),
    ];
    const ranked = banImpact(d, A.id);
    const azir = ranked.find((x) => x.champion === 'Azir')!;
    const jinx = ranked.find((x) => x.champion === 'Jinx')!;
    expect(jinx.enoughSample).toBe(true);
    expect(jinx.banChange!).toBeLessThan(azir.banChange!);
    expect([azir.banClear, jinx.banClear]).toEqual([true, false]);
    expect(ranked.map((x) => x.champion).slice(0, 2)).toEqual(['Azir', 'Jinx']);
  });

  it('does not rank a champion on top because the team clearly wins more when it is banned', () => {
    const many = (id: string, n: number, spec: Parameters<typeof game>[1]) =>
      Array.from({ length: n }, (_, i) => series(`${id}${i}`, [game(1, spec)]));
    const d = [
      // Azir: 0 of 36 open, 30 of 30 banned. Clear, but in the wrong direction for a ban.
      ...many('a', 36, { won: false, picks: ['Azir', 'Jinx'] }),
      ...many('b', 30, { won: true, picks: ['Corki', 'Jinx'], oppBans: ['Azir'] }),
      // Jinx: 30 of 60 open, 0 of 6 banned.
      ...many('c', 6, { won: false, picks: ['Azir', 'Ashe'], oppBans: ['Jinx'] }),
    ];
    const ranked = banImpact(d, A.id);
    expect(ranked.find((x) => x.champion === 'Azir')!.banClear).toBe(true);
    expect(ranked.find((x) => x.champion === 'Azir')!.banChange!).toBeGreaterThan(0);
    expect(ranked[0]!.champion).toBe('Jinx');
  });

  it('ranks a champion that was never banned after the ones with a measured drop', () => {
    const d = [
      series('S1', [game(1, { won: true, picks: ['Azir', 'Vi'] })]),
      series('S2', [game(1, { won: true, picks: ['Azir', 'Vi'] })]),
      series('S3', [game(1, { won: false, picks: ['Azir', 'Sejuani'], oppBans: ['Vi'] })]),
    ];
    // Both below the sample bar. Vi has a measured drop; Azir (picked more) has no banned game at all.
    expect(banImpact(d, A.id).map((x) => x.champion).slice(0, 2)).toEqual(['Vi', 'Azir']);
    expect(banImpact(d, A.id).find((x) => x.champion === 'Azir')!.banChange).toBeNull();
  });

  it('keeps a game where the team banned the champion itself among the open games', () => {
    const d = [
      series('S1', [game(1, { won: true, picks: ['Azir'] })]),
      series('S2', [game(1, { won: false, picks: ['Corki'], bans: ['Azir'] })]),
    ];
    const azir = banImpact(d, A.id).find((x) => x.champion === 'Azir')!;
    expect(azir.available.games).toBe(2);
    expect(azir.banned.games).toBe(0);
  });

  it('counts a game as locked, not banned, when the opponent bans a champion Fearless already locked', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] }), game(2, { won: false, picks: ['Corki'], oppBans: ['Azir'] })])];
    for (const mode of ['hard', 'soft'] as const) {
      const azir = banImpact(d, A.id, { mode }).find((x) => x.champion === 'Azir')!;
      expect([azir.locked.games, azir.banned.games, azir.available.games]).toEqual([1, 0, 1]);
    }
  });

  it('calls a lock effect clear when the locked and later-open ranges do not overlap', () => {
    const d = [
      // 20 series: Azir taken in game 1, so locked in game 2, which is lost.
      ...Array.from({ length: 20 }, (_, i) =>
        series(`k${i}`, [game(1, { won: true, picks: ['Azir'] }), game(2, { won: false, picks: ['Corki'] })]),
      ),
      // 20 series: Azir still open in game 2, which is won.
      ...Array.from({ length: 20 }, (_, i) =>
        series(`o${i}`, [game(1, { won: false, picks: ['Corki'] }), game(2, { won: true, picks: ['Azir'] })]),
      ),
    ];
    const azir = banImpact(d, A.id).find((x) => x.champion === 'Azir')!;
    expect(azir.locked).toMatchObject({ games: 20, wins: 0 });
    expect(azir.availableLate).toMatchObject({ games: 20, wins: 20 });
    expect(azir.lockClear).toBe(true);
    expect(describeLockImpact(azir)).toContain('The ranges do not overlap.');
  });

  it('puts reliable results first, biggest win rate drop when banned on top', () => {
    const ranked = banImpact(data, A.id, { minSample: 1 });
    expect(ranked[0]!.champion).toBe('Azir');
    expect(ranked.findIndex((x) => !x.enoughSample)).toBeGreaterThan(0);
  });
});

describe('describeBanImpact', () => {
  it('states the banned and open win rates with samples and ranges when there are enough games', () => {
    const azir = banImpact(data, A.id, { minSample: 1 }).find((x) => x.champion === 'Azir')!;
    expect(describeBanImpact(azir)).toBe(
      'With Azir banned: 0% wins (0 of 1, likely range 0-79%) vs 67% with it open (2 of 3, likely range 21-94%). ' +
        'The ranges overlap, so the gap may be chance. Most common mid replacement: Corki (2 of 3 games without Azir).',
    );
  });

  it('names the replacement picked most often, not the one whose share grew most', () => {
    const many = (id: string, n: number, spec: Parameters<typeof game>[1]) =>
      Array.from({ length: n }, (_, i) => series(`${id}${i}`, [game(1, spec)]));
    const d = [
      // Azir open in 8 games: Azir twice, Corki six times. Banned in 4: Corki three times, Ahri once.
      ...many('a', 2, { won: true, picks: ['Azir'] }),
      ...many('b', 6, { won: true, picks: ['Corki'] }),
      ...many('c', 3, { won: false, picks: ['Corki'], oppBans: ['Azir'] }),
      ...many('e', 1, { won: false, picks: ['Ahri'], oppBans: ['Azir'] }),
    ];
    const azir = banImpact(d, A.id, { minSample: 1 }).find((x) => x.champion === 'Azir')!;
    // Ahri's share grew most (0% to 25%), so it leads the list; Corki is still the most common.
    expect(azir.replacements[0]!.champion).toBe('Ahri');
    expect(describeBanImpact(azir)).toContain('Most common mid replacement: Corki (3 of 4 games without Azir).');
  });

  it('does not state a trend on a small sample', () => {
    const azir = banImpact(data, A.id).find((x) => x.champion === 'Azir')!;
    expect(describeBanImpact(azir)).toBe(
      'With Azir banned: 0 wins in 1 game, against 2 wins in 3 with it open. Too few games to call it a trend.',
    );
  });

  it('says so when the champion was never banned against the team', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] }), game(2, { won: false, picks: ['Corki'] })])];
    const azir = banImpact(d, A.id).find((x) => x.champion === 'Azir')!;
    expect(describeBanImpact(azir)).toBe('Azir was never banned against this team, so there is no ban effect to show.');
  });
});

describe('describeLockImpact', () => {
  it('compares locked games with open games from game 2 on and gives counts on a small sample', () => {
    const azir = banImpact(data, A.id).find((x) => x.champion === 'Azir')!;
    expect(describeLockImpact(azir)).toBe(
      'With Azir locked by Fearless: 1 win in 2 games, against 1 win in 1 with it open from game 2 on. Too few games to call it a trend.',
    );
  });

  it('gives rates and ranges when both samples are large enough', () => {
    const azir = banImpact(data, A.id, { minSample: 1 }).find((x) => x.champion === 'Azir')!;
    expect(describeLockImpact(azir)).toBe(
      'With Azir locked by Fearless: 50% wins (1 of 2, likely range 9-91%) vs 100% with it open from game 2 on (1 of 1, likely range 21-100%). ' +
        'The ranges overlap, so the gap may be chance.',
    );
  });

  it('returns nothing when the champion was never locked', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] })])];
    expect(describeLockImpact(banImpact(d, A.id)[0]!)).toBeNull();
  });
});
