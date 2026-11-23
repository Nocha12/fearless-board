import { describe, expect, it } from 'vitest';
import { applyAction, newGameDraft, type GameDraft } from '../src/draft/game';
import { newSeries, recordGame } from '../src/draft/series';
import { describeBanCandidate, nextBanCandidates, nextBansForSeries } from '../src/scouting/next-bans';
import { A, B, game, series } from './helpers/records';

const many = (id: string, n: number, wins: number, spec: Omit<Parameters<typeof game>[1], 'won'>) =>
  Array.from({ length: n }, (_, i) => series(`${id}${i}`, [game(1, { ...spec, won: i < wins })]));

// Alpha over 20 single-game series:
//   10 games Azir + Vi (8 wins), 4 games with Azir banned -> Corki + Vi (1 win), 6 games Ahri + Sejuani (2 wins).
const history = [
  ...many('a', 10, 8, { picks: ['Azir', 'Vi'] }),
  ...many('b', 4, 1, { picks: ['Corki', 'Vi'], oppBans: ['Azir'] }),
  ...many('c', 6, 2, { picks: ['Ahri', 'Sejuani'] }),
];

describe('nextBanCandidates', () => {
  const ranked = nextBanCandidates(history, A.id, { locked: [] });
  const by = (name: string) => ranked.find((c) => c.champion === name)!;

  it('counts how often the team takes a champion when it is open, and how it does with it', () => {
    const azir = by('Azir');
    expect(azir.openGames).toBe(16);
    expect(azir.pickRate).toBeCloseTo(10 / 16);
    expect(azir.picked).toMatchObject({ games: 10, wins: 8, winRate: 0.8 });
    expect(azir.picked.range!.low).toBeCloseTo(0.4902, 4);
    expect(azir.banned).toMatchObject({ games: 4, wins: 1 });
    expect(azir.role).toBe('mid');
  });

  it('scores a candidate as pick rate when open times the low end of its win-rate range', () => {
    expect(by('Azir').score).toBeCloseTo((10 / 16) * 0.4902, 3);
    // Vi: picked in 14 of 20 open games, 9 wins; Wilson low end for 9 of 14 is 0.3876.
    expect(by('Vi').score).toBeCloseTo(0.7 * 0.3876, 3);
  });

  it('ranks by score among champions with enough games', () => {
    expect(ranked.map((c) => c.champion)).toEqual(['Azir', 'Vi', 'Ahri', 'Sejuani', 'Corki']);
  });

  it('keeps a champion with one lucky game below those with enough games', () => {
    const lucky = [...history, series('z', [game(1, { won: true, picks: ['Zed', 'Vi'] })])];
    const withZed = nextBanCandidates(lucky, A.id, { locked: [] });
    const zed = withZed.find((c) => c.champion === 'Zed')!;
    expect(zed.picked.winRate).toBe(1);
    expect(zed.enoughSample).toBe(false);
    const order = withZed.map((c) => c.champion);
    expect(order.indexOf('Zed')).toBeGreaterThan(order.indexOf('Sejuani'));
  });

  it('prefers a long solid record over a short perfect one at the same pick rate', () => {
    // Zed: open in 10 games, picked in 5, won 5 of 5. Vi: open in 80, picked in 40, won 30 of 40.
    // Both have enough games and a 50% pick rate; the plain win rate would put Zed first.
    const d = [
      ...many('v', 40, 30, { picks: ['Vi'], oppBans: ['Zed'] }),
      ...many('z', 5, 5, { picks: ['Zed'] }),
      ...many('x', 5, 0, { picks: ['Ahri'] }),
      ...many('y', 30, 0, { picks: ['Ahri'], oppBans: ['Zed'] }),
    ];
    const r = nextBanCandidates(d, A.id, { locked: [] });
    const zed = r.find((c) => c.champion === 'Zed')!;
    const vi = r.find((c) => c.champion === 'Vi')!;
    expect([zed.enoughSample, vi.enoughSample]).toEqual([true, true]);
    expect([zed.pickRate, vi.pickRate]).toEqual([0.5, 0.5]);
    expect(r.map((c) => c.champion).slice(0, 2)).toEqual(['Vi', 'Zed']);
  });

  it('leaves out champions that are already locked', () => {
    const afterAzir = nextBanCandidates(history, A.id, { locked: ['Azir', 'Sejuani'] });
    expect(afterAzir.map((c) => c.champion)).toEqual(['Vi', 'Ahri', 'Corki']);
  });

  it('shows how many champions the team has played in that position are still open', () => {
    expect(by('Ahri').roleOpen).toEqual({ role: 'mid', open: ['Ahri', 'Azir', 'Corki'], total: 3 });
    const afterAzir = nextBanCandidates(history, A.id, { locked: ['Azir'] });
    expect(afterAzir.find((c) => c.champion === 'Ahri')!.roleOpen).toEqual({ role: 'mid', open: ['Ahri', 'Corki'], total: 3 });
    expect(afterAzir.find((c) => c.champion === 'Vi')!.roleOpen).toEqual({ role: 'jungle', open: ['Sejuani', 'Vi'], total: 2 });
  });

  it('counts a flex champion in every position it can play', () => {
    const d = [...history, ...many('t', 6, 3, { picks: ['Taliyah'] })];
    const r = nextBanCandidates(d, A.id, { locked: [] });
    expect(r.find((c) => c.champion === 'Vi')!.roleOpen).toEqual({ role: 'jungle', open: ['Sejuani', 'Taliyah', 'Vi'], total: 3 });
    expect(r.find((c) => c.champion === 'Azir')!.roleOpen!.open).toContain('Taliyah');
  });

  it('has no position pool for a champion missing from the position table', () => {
    const d = [...history, ...many('m', 6, 3, { picks: ['Mystery'] })];
    const m = nextBanCandidates(d, A.id, { locked: [] }).find((c) => c.champion === 'Mystery')!;
    expect(m.role).toBeNull();
    expect(m.roleOpen).toBeNull();
  });

  it('can be limited to games against one opponent and to the top few', () => {
    expect(nextBanCandidates(history, A.id, { locked: [], opponentId: 'nobody' })).toEqual([]);
    expect(nextBanCandidates(history, A.id, { locked: [], opponentId: B.id, top: 2 }).map((c) => c.champion)).toEqual(['Azir', 'Vi']);
  });

  it('uses earlier games of a series to know what was open in later ones', () => {
    // Azir was picked in game 1, so in game 2 it was not open to Alpha under hard Fearless.
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] }), game(2, { won: true, picks: ['Corki'] })])];
    expect(nextBanCandidates(d, A.id, { locked: [] }).find((c) => c.champion === 'Azir')!.openGames).toBe(1);
    expect(nextBanCandidates(d, A.id, { locked: [], historyMode: 'none' }).find((c) => c.champion === 'Azir')!.openGames).toBe(2);
  });
});

describe('describeBanCandidate', () => {
  it('gives the pick rate, the record and the position pool in one line', () => {
    const azir = nextBanCandidates(history, A.id, { locked: [] })[0]!;
    expect(describeBanCandidate(azir)).toBe(
      'Azir: picked in 10 of 16 games where it was still there on their turn (63%), won 8 of 10 with it (likely range 49-94%). ' +
        '3 of 3 champions this team has picked that can play mid are still open.',
    );
  });

  it('gives only counts on a small sample', () => {
    const d = [series('S1', [game(1, { won: true, picks: ['Azir'] })])];
    expect(describeBanCandidate(nextBanCandidates(d, A.id, { locked: [] })[0]!)).toBe(
      'Azir: picked in 1 of 1 game where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. ' +
        '1 of 1 champion this team has picked that can play mid is still open.',
    );
  });
});

// Fills a full draft: bans are throwaway names, picks come from the two lists in slot order.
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

describe('nextBansForSeries', () => {
  it('takes the locks from the series in progress', () => {
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'hard' });
    expect(nextBansForSeries(history, live, { team: 'Alpha', teamId: A.id })[0]!.champion).toBe('Azir');
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Azir', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    // Azir (their pick) and Vi (our pick) are both gone in hard Fearless.
    expect(nextBansForSeries(history, live, { team: 'Alpha', teamId: A.id }).map((c) => c.champion)).toEqual(['Ahri', 'Sejuani', 'Corki']);
  });

  it('in soft Fearless only the scouted team own picks are locked for it', () => {
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'soft' });
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Azir', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    const names = nextBansForSeries(history, live, { team: 'Alpha', teamId: A.id }).map((c) => c.champion);
    expect(names).toContain('Vi');
    expect(names).not.toContain('Azir');
  });

  it('reads past series as hard Fearless whatever the mode of the series in progress', () => {
    // Past series: Azir picked in game 1, so it was not open to Alpha in game 2.
    const past = [series('S1', [game(1, { won: true, picks: ['Azir'] }), game(2, { won: true, picks: ['Corki'] })])];
    for (const mode of ['hard', 'soft', 'none'] as const) {
      const live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode });
      const azir = nextBansForSeries(past, live, { team: 'Alpha', teamId: A.id }).find((c) => c.champion === 'Azir')!;
      expect(azir.openGames, mode).toBe(1);
    }
    const live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'none' });
    const std = nextBansForSeries(past, live, { team: 'Alpha', teamId: A.id }, { historyMode: 'none' });
    expect(std.find((c) => c.champion === 'Azir')!.openGames).toBe(2);
  });

  it('locks nothing in a standard-draft series', () => {
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 5, mode: 'none' });
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Azir', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    expect(nextBansForSeries(history, live, { team: 'Alpha', teamId: A.id })[0]!.champion).toBe('Azir');
  });

  it('refuses a series that is already decided', () => {
    let live = newSeries({ teamA: 'Us', teamB: 'Alpha', bestOf: 1, mode: 'hard' });
    live = recordGame(live, {
      blueTeam: 'Us',
      draft: draftWith(['Gnar', 'Vi', 'Syndra', 'Jinx', 'Rell'], ['Ornn', 'Maokai', 'Azir', 'Varus', 'Rakan'], 'g1'),
      winner: 'Us',
    });
    expect(() => nextBansForSeries(history, live, { team: 'Alpha', teamId: A.id })).toThrow('series already decided');
  });
});
