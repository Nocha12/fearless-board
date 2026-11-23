import { describe, expect, it } from 'vitest';
import { applyAction, newGameDraft, type GameDraft } from '../src/draft/game';
import { newSeries, recordGame } from '../src/draft/series';
import { describeBanCandidate, nextBanCandidates, nextBansForSeries } from '../src/scouting/next-bans';
import { wilsonRange } from '../src/scouting/stats';
import { A, B, game, orderedGame, series } from './helpers/records';

const azirOf = (records: Parameters<typeof nextBanCandidates>[0], options: Partial<Parameters<typeof nextBanCandidates>[2]> = {}) =>
  nextBanCandidates(records, A.id, { locked: [], ...options }).find((c) => c.champion === 'Azir')!;

// One game where Alpha did take Azir, so Azir is always a candidate.
const tookAzir = series('took', [game(1, { won: true, picks: ['Azir'] })]);

describe('pick rate counts only games where the champion was still there on the team turn', () => {
  it('leaves out a game where the opponent took it before the team first pick', () => {
    const redSide = orderedGame(1, {
      blue: B,
      won: false,
      order: [
        ['pick', B, 'Azir'],
        ['pick', A, 'Corki'],
      ],
    });
    const azir = azirOf([tookAzir, series('r', [redSide])]);
    expect(azir.openGames).toBe(1);
    expect(azir.pickRate).toBe(1);
    // The ban-impact split still sees it as not banned and not locked.
    expect(azir.available.games).toBe(2);
  });

  it('leaves out a game where the team banned it itself', () => {
    const ownBan = orderedGame(1, {
      won: true,
      order: [
        ['ban', A, 'Azir'],
        ['pick', A, 'Corki'],
      ],
    });
    expect(azirOf([tookAzir, series('o', [ownBan])]).openGames).toBe(1);
  });

  it('counts a game where it was banned or taken only after the team had a pick', () => {
    const lateBan = orderedGame(1, {
      won: true,
      order: [
        ['pick', A, 'Corki'],
        ['ban', B, 'Azir'],
        ['pick', A, 'Vi'],
      ],
    });
    const lateTake = orderedGame(1, {
      won: true,
      order: [
        ['pick', A, 'Corki'],
        ['pick', B, 'Azir'],
      ],
    });
    const azir = azirOf([tookAzir, series('lb', [lateBan]), series('lt', [lateTake])]);
    expect(azir.openGames).toBe(3);
    expect(azir.pickRate).toBeCloseTo(1 / 3);
    // Banned by the opponent at some point in the draft: the ban split keeps counting it as banned.
    expect(azir.banned.games).toBe(1);
  });

  it('leaves out a game where the team has no recorded pick', () => {
    const noPicks = orderedGame(1, { won: false, order: [['pick', B, 'Corki']] });
    expect(azirOf([tookAzir, series('n', [noPicks])]).openGames).toBe(1);
  });

  it('still leaves out Fearless-locked games', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] }), game(2, { won: true, picks: ['Corki'] })])];
    expect(azirOf(d).openGames).toBe(1);
  });
});

const many = (id: string, n: number, wins: number, make: (won: boolean) => ReturnType<typeof game>) =>
  Array.from({ length: n }, (_, i) => series(`${id}${i}`, [make(i < wins)]));

describe('weighting toward the next game', () => {
  // Alpha on blue: 6 games, Azir every time, 6 wins. Alpha on red: 6 games, Azir open but Ahri taken, 0 wins.
  const bySide = [
    ...many('b', 6, 6, (won) => game(1, { won, picks: ['Azir'] })),
    ...many('r', 6, 0, (won) => game(1, { blue: B, won, picks: ['Ahri'] })),
  ];

  it('is the plain rate when nothing is known about the next game', () => {
    const azir = azirOf(bySide);
    expect(azir.pickRate).toBe(0.5);
    expect(azir.weightedPickRate).toBe(0.5);
    expect(azir.weightedWinRange).toEqual(azir.picked.range);
    expect(azir.fit).toBeNull();
    expect(azir.score).toBeCloseTo(0.5 * azir.picked.range!.low);
  });

  it('counts games on the other side at half weight', () => {
    expect(azirOf(bySide, { next: { side: 'blue' } }).weightedPickRate).toBeCloseTo(6 / 9);
    expect(azirOf(bySide, { next: { side: 'red' } }).weightedPickRate).toBeCloseTo(3 / 9);
    expect(azirOf(bySide, { next: { side: 'red' }, otherSideWeight: 0.25 }).weightedPickRate).toBeCloseTo(1.5 / 7.5);
    // Raw counts stay as they are.
    expect(azirOf(bySide, { next: { side: 'red' } })).toMatchObject({ openGames: 12, pickRate: 0.5 });
  });

  it('counts games from another game number at half weight', () => {
    const bySet = [
      ...many('g1', 6, 6, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('g3', 6, 0, (won) => game(3, { won, picks: ['Ahri'] })),
    ];
    expect(azirOf(bySet, { next: { gameNumber: 1 } }).weightedPickRate).toBeCloseTo(6 / 9);
    expect(azirOf(bySet, { next: { gameNumber: 3 } }).weightedPickRate).toBeCloseTo(3 / 9);
    expect(azirOf(bySet, { next: { gameNumber: 3 }, otherGameWeight: 1 }).weightedPickRate).toBe(0.5);
  });

  it('multiplies the two weights and reports how many games match the next one exactly', () => {
    const mixed = [
      ...many('a', 4, 4, (won) => game(2, { won, picks: ['Azir'] })), // blue, game 2: weight 1
      ...many('b', 4, 0, (won) => game(1, { blue: B, won, picks: ['Ahri'] })), // red, game 1: weight 0.25
    ];
    const azir = azirOf(mixed, { next: { gameNumber: 2, side: 'blue' } });
    expect(azir.weightedPickRate).toBeCloseTo(4 / 5);
    expect(azir.fit).toEqual({ gameNumber: 2, side: 'blue', openGames: 4, pickedGames: 4, games: 'exact' });
  });

  it('weights the win rate the same way and counts a half-weight game as half a game', () => {
    // Azir on blue 4 of 4, on red 0 of 4. Next game on blue: weights 1 and 0.5.
    const d = [
      ...many('b', 4, 4, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('r', 4, 0, (won) => game(1, { blue: B, won, picks: ['Azir'] })),
    ];
    const azir = azirOf(d, { next: { side: 'blue' } });
    // Rate 4 / (4 + 2) over 4 + 2 games: a half-weight game counts as half a game.
    expect(azir.weightedWinRate).toBeCloseTo(4 / 6);
    expect(azir.weightedPickedGames).toBe(6);
    expect(azir.weightedOpenGames).toBe(6);
    expect(azir.weightedWinRange).toEqual(wilsonRange(4 / 6, 6));
    expect(azir.score).toBeCloseTo(1 * wilsonRange(4 / 6, 6)!.low);
    expect(azir.picked).toMatchObject({ games: 8, wins: 4 });
  });

  it('can change the order of two candidates', () => {
    // Azir: taken on blue only. Ahri: taken on red only. Same counts and wins.
    const d = [
      ...many('b', 8, 6, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('r', 8, 6, (won) => game(1, { blue: B, won, picks: ['Ahri'] })),
    ];
    const top = (side: 'blue' | 'red') => nextBanCandidates(d, A.id, { locked: [], next: { side } })[0]!.champion;
    expect(top('blue')).toBe('Azir');
    expect(top('red')).toBe('Ahri');
  });

  it('refuses weights outside 0 to 1 and a game number that is not a positive whole number', () => {
    expect(() => azirOf(bySide, { next: { side: 'blue' }, otherSideWeight: 1.5 })).toThrow();
    expect(() => azirOf(bySide, { next: { side: 'blue' }, otherGameWeight: -0.1 })).toThrow();
    expect(() => azirOf(bySide, { next: { gameNumber: 0 } })).toThrow();
  });

  it('with weight 0 uses only matching games, and scores 0 when there are none', () => {
    const blueOnly = azirOf(bySide, { next: { side: 'blue' }, otherSideWeight: 0 });
    expect(blueOnly.weightedPickRate).toBe(1);
    const noMatch = azirOf(bySide, { next: { gameNumber: 4 }, otherGameWeight: 0 });
    expect(noMatch.weightedPickRate).toBe(0);
    expect(noMatch.weightedWinRange).toBeNull();
    expect(noMatch.score).toBe(0);
    expect(noMatch.enoughSample).toBe(false);
    expect(describeBanCandidate(noMatch)).toContain(' No past games in game 4 where it was still there.');
  });

  it('needs enough weighted games, not just enough games', () => {
    // 6 picks, all on blue. For a red-side game they count as 3.
    expect(azirOf(bySide).enoughSample).toBe(true);
    expect(azirOf(bySide, { next: { side: 'blue' } }).enoughSample).toBe(true);
    const red = azirOf(bySide, { next: { side: 'red' } });
    expect(red.weightedPickedGames).toBe(3);
    expect(red.enoughSample).toBe(false);
    expect(azirOf(bySide, { next: { side: 'red' }, minSample: 3 }).enoughSample).toBe(true);
  });

  it('does not let a few matching games outrank a long record through the sample check', () => {
    // Azir: 2 of 2 on blue, 2 of 8 on red. With red games dropped the win range would rest on 2 games.
    const d = [
      ...many('b', 2, 2, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('r', 8, 2, (won) => game(1, { blue: B, won, picks: ['Azir'] })),
    ];
    expect(azirOf(d).enoughSample).toBe(true);
    expect(azirOf(d, { next: { side: 'blue' }, otherSideWeight: 0 }).enoughSample).toBe(false);
  });

  it('reads the draft in sequence order even when the actions are stored out of order', () => {
    const g = orderedGame(1, {
      won: true,
      order: [
        ['pick', A, 'Corki'],
        ['pick', B, 'Azir'],
        ['pick', A, 'Vi'],
      ],
    });
    const shuffled = { ...g, actions: [...g.actions].reverse() };
    expect(azirOf([tookAzir, series('s', [shuffled])]).openGames).toBe(2);
  });

  it('counts a champion the team banned in the second ban phase as passed on, not closed', () => {
    const g = orderedGame(1, {
      won: true,
      order: [
        ['pick', A, 'Corki'],
        ['ban', A, 'Azir'],
        ['pick', A, 'Vi'],
      ],
    });
    expect(azirOf([tookAzir, series('s', [g])]).openGames).toBe(2);
  });

  it('says how the team did in games like the next one and what the order is based on', () => {
    const twice = [...bySide, ...bySide.map((r) => ({ ...r, seriesId: `${r.seriesId}x` }))];
    const azir = azirOf(twice, { next: { gameNumber: 1, side: 'red' } });
    expect(describeBanCandidate(azir)).toBe(
      'Azir: picked in 12 of 24 games where it was still there on their turn (50%), won 12 of 12 with it (likely range 76-100%). ' +
        'In game 1 on red side: picked in 0 of 12. ' +
        'Weighted toward those games: pick rate 33%, win range 61-100%. ' +
        '2 of 2 champions this team has picked that can play mid are still open.',
    );
    expect(describeBanCandidate(azirOf(twice, { next: { side: 'blue' } }))).toContain(' On blue side: picked in 12 of 12. ');
    expect(describeBanCandidate(azirOf(twice, { next: { gameNumber: 1 } }))).toContain(' In game 1: picked in 12 of 24. ');
    expect(describeBanCandidate(azirOf(twice))).not.toContain('Weighted');
  });

  it('keeps the small-sample line free of percentages', () => {
    const line = describeBanCandidate(azirOf(bySide, { next: { side: 'red' } }));
    expect(line).toContain('Too few games to rank with confidence. On red side: picked in 0 of 6.');
    expect(line).not.toContain('%');
  });
});

const draftWith = (bluePicks: string[], redPicks: string[], tag: string): GameDraft => {
  let d = newGameDraft();
  const b = [...bluePicks];
  const r = [...redPicks];
  let ban = 0;
  while (d.actions.length < 20) {
    const step = d.actions.length;
    const isBan = step < 6 || (step >= 12 && step < 16);
    const side = [6, 9, 10, 17, 18].includes(step) ? 'blue' : 'red';
    const res = applyAction(d, isBan ? `${tag}-ban${ban++}` : side === 'blue' ? b.shift()! : r.shift()!);
    if (!res.ok) throw new Error(res.reason);
    d = res.draft;
  }
  return d;
};

describe('nextBansForSeries weighting', () => {
  // Game 1: Azir always. Game 2: Azir open (other series), Ahri taken.
  const past = [
    ...many('g1', 6, 6, (won) => game(1, { won, picks: ['Azir'] })),
    ...many('g2', 6, 0, (won) => game(2, { won, picks: ['Ahri'] })),
  ];

  it('weights toward the number of the game about to be played, and the side when given', () => {
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'hard' });
    const azir = (s: typeof live, o = {}) => nextBansForSeries(past, s, { team: 'Alpha', teamId: A.id }, o).find((c) => c.champion === 'Azir')!;
    expect(azir(live).weightedPickRate).toBeCloseTo(6 / 9);
    expect(azir(live).fit).toMatchObject({ gameNumber: 1, side: null });
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Orianna', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    expect(azir(live).weightedPickRate).toBeCloseTo(3 / 9);
    expect(azir(live, { next: { side: 'blue' } }).fit).toMatchObject({ gameNumber: 2, side: 'blue', openGames: 6, pickedGames: 0 });
    expect(azir(live, { next: { gameNumber: 1 } }).weightedPickRate).toBeCloseTo(6 / 9);
    // A side given without a game number keeps the default game number.
    expect(azir(live, { next: { gameNumber: undefined, side: 'red' } }).fit).toMatchObject({ gameNumber: 2, side: 'red' });
  });
});
