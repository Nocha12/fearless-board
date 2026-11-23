import { describe, expect, it } from 'vitest';
import { applyAction, newGameDraft, type GameDraft } from '../src/draft/game';
import { newSeries, recordGame } from '../src/draft/series';
import { describeBanCandidate, nextBanCandidates, nextBansForSeries } from '../src/scouting/next-bans';
import { A, B, game, series } from './helpers/records';

const azirOf = (records: Parameters<typeof nextBanCandidates>[0], options: Partial<Parameters<typeof nextBanCandidates>[2]> = {}) =>
  nextBanCandidates(records, A.id, { locked: [], ...options }).find((c) => c.champion === 'Azir')!;

const many = (id: string, n: number, wins: number, make: (won: boolean) => ReturnType<typeof game>) =>
  Array.from({ length: n }, (_, i) => series(`${id}${i}`, [make(i < wins)]));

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

describe('gameMatch option', () => {
  it('"phase" with only the side known does not claim a game range', () => {
    const d = many('b1', 4, 4, (won) => game(1, { won, picks: ['Azir'] }));
    const azir = azirOf(d, { next: { side: 'blue' }, gameMatch: 'phase' });
    expect(azir.fit).toMatchObject({ gameNumber: null, side: 'blue', games: 'exact' });
    expect(describeBanCandidate(azir)).not.toMatch(/in games? \d/i);
    expect(describeBanCandidate(azir)).toContain('On blue side');
  });

  it('defaults to "exact" — same behavior as before', () => {
    // Game 3 record should get otherGameWeight when next is game 4 (default exact mode).
    const d = [
      ...many('g3', 4, 4, (won) => game(3, { won, picks: ['Azir'] })),
      ...many('g4', 4, 0, (won) => game(4, { won, picks: ['Ahri'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4 } });
    // Game 3 records get weight 0.5 (otherGameWeight default), game 4 records get weight 1.
    // Weighted open games: 4 * 0.5 + 4 * 1 = 6
    // Weighted picked games (Azir picked in game 3 only): 4 * 0.5 = 2
    expect(azir.weightedPickRate).toBeCloseTo(2 / 6);
    expect(azir.fit).toEqual({ gameNumber: 4, side: null, openGames: 4, pickedGames: 0, games: 'exact' });
  });

  it('"phase" gives a game-3 record full weight when next is game 4', () => {
    // Games 3-5 are the late phase. A game-3 record should get weight 1 when next is game 4.
    const d = [
      ...many('g3', 4, 4, (won) => game(3, { won, picks: ['Azir'] })),
      ...many('g4', 4, 0, (won) => game(4, { won, picks: ['Ahri'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4 }, gameMatch: 'phase' });
    // Both game 3 and game 4 are late phase → weight 1 each.
    // Weighted open games: 4 * 1 + 4 * 1 = 8
    // Weighted picked games (Azir in game 3): 4 * 1 = 4
    expect(azir.weightedPickRate).toBeCloseTo(4 / 8);
    // fit should count game 3 as matching since both are late phase
    expect(azir.fit).toEqual({ gameNumber: 4, side: null, openGames: 8, pickedGames: 4, games: 'late' });
  });

  it('"phase" still gives otherGameWeight for an early game when next is game 4', () => {
    // Games 1-2 are early phase; game 4 is late phase.
    const d = [
      ...many('g1', 4, 4, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('g4', 4, 0, (won) => game(4, { won, picks: ['Ahri'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4 }, gameMatch: 'phase' });
    // Game 1 is early phase, game 4 is late phase → game 1 gets otherGameWeight (0.5).
    // Weighted open games: 4 * 0.5 + 4 * 1 = 6
    // Weighted picked games (Azir in game 1): 4 * 0.5 = 2
    expect(azir.weightedPickRate).toBeCloseTo(2 / 6);
    // fit should only count game 4 (same phase) as matching
    expect(azir.fit).toEqual({ gameNumber: 4, side: null, openGames: 4, pickedGames: 0, games: 'late' });
  });

  it('"phase" side weight still multiplies', () => {
    // Alpha on blue, game 3 (late phase): 4 games, Azir picked, all wins.
    // Alpha on red, game 4 (late phase): 4 games, Azir open, Ahri taken, 0 wins.
    const d = [
      ...many('b3', 4, 4, (won) => game(3, { won, picks: ['Azir'] })),
      ...many('r4', 4, 0, (won) => game(4, { blue: B, won, picks: ['Ahri'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4, side: 'blue' }, gameMatch: 'phase' });
    // Game 3 on blue: same phase (weight 1), same side (weight 1) → total weight 1.
    // Game 4 on red: same phase (weight 1), other side (weight 0.5) → total weight 0.5.
    // Weighted open games: 4 * 1 + 4 * 0.5 = 6
    // Weighted picked games (Azir in game 3 on blue): 4 * 1 = 4
    expect(azir.weightedPickRate).toBeCloseTo(4 / 6);
  });

  it('nextBansForSeries passes gameMatch through', () => {
    // Past: game 3 records with Azir picked, game 4 records with Azir open but not picked.
    const past = [
      ...many('g3', 4, 4, (won) => game(3, { won, picks: ['Azir'] })),
      ...many('g4', 4, 0, (won) => game(4, { won, picks: ['Ahri'] })),
    ];
    // Live series: games 1-2 already played, next is game 3 (late phase).
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'hard' });
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Orianna', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    live = recordGame(live, {
      blueTeam: 'Alpha',
      draft: draftWith(['Aatrox', 'Leona', 'Viktor', 'KaiSa', 'Bard'], ['Nasus', 'Taric', 'Annie', 'Ashe', 'Morgana'], 'g2'),
      winner: 'Alpha',
    });
    // Next game is game 3 (late phase).
    // With 'phase': game 3 and game 4 are both late phase → weight 1 each.
    // Weighted open: 4*1 + 4*1 = 8, weighted picked (Azir in g3): 4*1 = 4 → rate 4/8 = 0.5
    const azirPhase = nextBansForSeries(past, live, { team: 'Alpha', teamId: A.id }, { gameMatch: 'phase' }).find(
      (c) => c.champion === 'Azir',
    )!;
    expect(azirPhase.weightedPickRate).toBeCloseTo(4 / 8);
    expect(azirPhase.fit).toMatchObject({ gameNumber: 3, openGames: 8, pickedGames: 4 });

    // With 'exact' (default): game 3 matches exactly (weight 1), game 4 doesn't (weight 0.5).
    // Weighted open: 4*1 + 4*0.5 = 6, weighted picked: 4*1 = 4 → rate 4/6
    const azirExact = nextBansForSeries(past, live, { team: 'Alpha', teamId: A.id }).find(
      (c) => c.champion === 'Azir',
    )!;
    expect(azirExact.weightedPickRate).toBeCloseTo(4 / 6);
    expect(azirExact.fit).toMatchObject({ gameNumber: 3, openGames: 4, pickedGames: 4 });
  });
});

describe('describeBanCandidate sentences', () => {
  it('says "in game N" for exact mode', () => {
    const d = [
      ...many('g4', 8, 6, (won) => game(4, { won, picks: ['Azir'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4 } });
    expect(azir.fit?.games).toBe('exact');
    const line = describeBanCandidate(azir);
    expect(line).toContain('In game 4');
    expect(line).not.toContain('In games');
  });

  it('says "in games 3-5" for phase mode when next is a late game', () => {
    const d = [
      ...many('g3', 4, 4, (won) => game(3, { won, picks: ['Azir'] })),
      ...many('g4', 4, 4, (won) => game(4, { won, picks: ['Azir'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 4 }, gameMatch: 'phase' });
    expect(azir.fit?.games).toBe('late');
    const line = describeBanCandidate(azir);
    expect(line).toContain('In games 3-5');
  });

  it('says "in games 1-2" for phase mode when next is an early game', () => {
    const d = [
      ...many('g1', 4, 4, (won) => game(1, { won, picks: ['Azir'] })),
      ...many('g2', 4, 4, (won) => game(2, { won, picks: ['Azir'] })),
    ];
    const azir = azirOf(d, { next: { gameNumber: 1 }, gameMatch: 'phase' });
    expect(azir.fit?.games).toBe('early');
    const line = describeBanCandidate(azir);
    expect(line).toContain('In games 1-2');
  });
});

describe('gameMatch validation', () => {
  it('throws on unknown gameMatch value', () => {
    const d = [series('s1', [game(1, { won: true, picks: ['Azir'] })])];
    expect(() =>
      nextBanCandidates(d, A.id, {
        locked: [],
        gameMatch: 'unknown' as any,
      }),
    ).toThrow();
  });
});
