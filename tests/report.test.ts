import { describe, expect, it } from 'vitest';
import { opponentReport } from '../src/board/report';
import { A, B, game, series } from './helpers/records';

describe('opponentReport', () => {
  it('reports no macro data for draft-only games', () => {
    const records = [series('1', [game(1, { won: true, picks: ['Ahri'] })])];
    expect(opponentReport(records, A.id).macro).toEqual({ games: 0, lines: [] });
  });

  it('filters macro games by opponent and applies the requested sample threshold', () => {
    // Against Beta: Alpha gets each first objective once in 2 games; its
    // 2 and 4 dragons average 3, and it wins the short game but loses the long one.
    const empty = { firstBlood: false, firstTower: false, firstVoidGrub: false, dragons: 0, voidGrubs: 0, heralds: 0, barons: 0, towers: 0 };
    const first = { ...game(1, { won: true }), macro: { durationSec: 1200, blue: { ...empty, firstBlood: true, firstTower: true, dragons: 2, towers: 4 }, red: empty } };
    const second = { ...game(2, { blue: B, won: false }), macro: { durationSec: 1800, blue: empty, red: { ...empty, firstVoidGrub: true, voidGrubs: 2, dragons: 4, towers: 2 } } };
    const C = { id: '3', name: 'Gamma' };
    const records = [series('valid', [first, second, game(3, { won: true })]), series('invalid', [first], false), series('other', [{ ...first, red: C }])];
    expect(opponentReport(records, A.id, { opponentId: B.id, minSample: 2 }).macro).toEqual({
      games: 2,
      lines: [
        'First blood: 50% (1 of 2, 9-91%); first tower: 50% (1 of 2, 9-91%); first void grub: 50% (1 of 2, 9-91%).',
        'Wins under 30 minutes: 1 of 1 (fewer than 2 games, no rate). Wins at 30 minutes or longer: 0 of 1 (fewer than 2 games, no rate).',
        'Averages over 2 games: 3 dragons, 1 void grubs, 0 heralds, 0 barons, 3 towers. Average game length: 25 minutes (2 games).',
      ],
    });
  });

  it('returns an empty report when the team has no games', () => {
    expect(opponentReport([], A.id)).toEqual({
      team: null,
      games: 0,
      picks: [],
      bansAgainst: [],
      firstPicks: [],
      lateShift: { enoughSample: false, caveat: 'No games in sets 3-5 on record.', lines: [] },
      banEffects: [],
      macro: { games: 0, lines: [] },
    });
  });

  it('shows the five most picked champions with counts, wins and rates', () => {
    // Five games: Corki 5 picks/3 wins, Ahri 4/2, Azir 3/2, Vi 2/1, Jinx 1/1, Zoe 1/0.
    const records = [
      series('1', [game(1, { won: true, picks: ['Azir', 'Ahri', 'Corki', 'Vi', 'Jinx'] })]),
      series('2', [game(1, { won: false, picks: ['Azir', 'Ahri', 'Corki', 'Vi', 'Zoe'] })]),
      series('3', [game(1, { won: true, picks: ['Azir', 'Ahri', 'Corki'] })]),
      series('4', [game(1, { won: false, picks: ['Ahri', 'Corki'] })]),
      series('5', [game(1, { won: true, picks: ['Corki'] })]),
    ];
    const report = opponentReport(records, A.id);
    expect(report.team).toEqual(A);
    expect(report.games).toBe(5);
    expect(report.picks).toEqual([
      { champion: 'Corki', count: 5, of: 5, text: 'Corki: picked in 5 of 5 games (100%), won 3 of them.' },
      { champion: 'Ahri', count: 4, of: 5, text: 'Ahri: picked in 4 of 5 games (80%), won 2 of them.' },
      { champion: 'Azir', count: 3, of: 5, text: 'Azir: picked in 3 of 5 games (60%), won 2 of them.' },
      { champion: 'Vi', count: 2, of: 5, text: 'Vi: picked in 2 of 5 games (40%), won 1 of them.' },
      { champion: 'Jinx', count: 1, of: 5, text: 'Jinx: picked in 1 of 5 games (20%), won 1 of them.' },
    ]);
  });

  it('shows opponent bans and blue first picks with their own denominators and limits', () => {
    // Six games, five on blue: Rumble is banned in 6, Yone in 5, Vi in 4, Ahri in 3, Corki in 2.
    // Blue first picks: Azir twice, Corki, Ahri and Vi once each; the red-side Jinx does not count.
    const records = [
      series('1', [game(1, { won: true, picks: ['Azir'], oppBans: ['Rumble', 'Yone', 'Vi', 'Ahri', 'Corki', 'Jinx'] })]),
      series('2', [game(1, { won: false, picks: ['Azir'], oppBans: ['Rumble', 'Yone', 'Vi', 'Ahri', 'Corki'] })]),
      series('3', [game(1, { won: true, picks: ['Corki'], oppBans: ['Rumble', 'Yone', 'Vi', 'Ahri'] })]),
      series('4', [game(1, { won: false, picks: ['Ahri'], oppBans: ['Rumble', 'Yone', 'Vi'] })]),
      series('5', [game(1, { won: true, picks: ['Vi'], oppBans: ['Rumble', 'Yone'] })]),
      series('6', [game(1, { blue: B, won: false, picks: ['Jinx'], oppBans: ['Rumble'] })]),
    ];
    const report = opponentReport(records, A.id);
    expect(report.bansAgainst).toEqual([
      { champion: 'Rumble', count: 6, of: 6, text: 'Rumble: banned against them in 6 of 6 games (100%).' },
      { champion: 'Yone', count: 5, of: 6, text: 'Yone: banned against them in 5 of 6 games (83%).' },
      { champion: 'Vi', count: 4, of: 6, text: 'Vi: banned against them in 4 of 6 games (67%).' },
      { champion: 'Ahri', count: 3, of: 6, text: 'Ahri: banned against them in 3 of 6 games (50%).' },
      { champion: 'Corki', count: 2, of: 6, text: 'Corki: banned against them in 2 of 6 games (33%).' },
    ]);
    expect(report.firstPicks).toEqual([
      { champion: 'Azir', count: 2, of: 5, text: 'Blue side first pick: Azir in 2 of 5 blue games (40%).' },
      { champion: 'Corki', count: 1, of: 5, text: 'Blue side first pick: Corki in 1 of 5 blue games (20%).' },
      { champion: 'Vi', count: 1, of: 5, text: 'Blue side first pick: Vi in 1 of 5 blue games (20%).' },
    ]);
  });

  it('omits champions with no ban or lock and keeps locked-only champions', () => {
    // Azir: 3 open games (2 wins), 1 banned (0 wins), 2 locked (1 win).
    // Corki: never banned; locked twice (2 wins), with 1 later open game (0 wins).
    // Vi: never banned; locked in three games (2 wins), with no later open games.
    const records = [
      series('1', [
        game(1, { won: true, picks: ['Azir', 'Vi'] }),
        game(2, { won: false, picks: ['Corki', 'Maokai'] }),
        game(3, { won: true, picks: ['Taliyah', 'Skarner'] }),
      ]),
      series('2', [
        game(1, { won: false, picks: ['Corki', 'Vi'], oppBans: ['Azir'] }),
        game(2, { won: true, picks: ['Azir', 'Sejuani'] }),
      ]),
      series('3', [game(1, { won: false, picks: ['Ahri', 'Sejuani'] })]),
    ];
    expect(opponentReport(records, A.id).banEffects).toEqual([
      {
        champion: 'Azir',
        text: 'With Azir banned: 0 wins in 1 game, against 2 wins in 3 with it open. Too few games to call it a trend.',
        lockText: 'With Azir locked by Fearless: 1 win in 2 games, against 1 win in 1 with it open from game 2 on. Too few games to call it a trend.',
      },
      {
        champion: 'Corki',
        text: 'Corki was never banned against this team, so there is no ban effect to show.',
        lockText: 'With Corki locked by Fearless: 2 wins in 2 games, against 0 wins in 1 with it open from game 2 on. Too few games to call it a trend.',
      },
      {
        champion: 'Vi',
        text: 'Vi was never banned against this team, so there is no ban effect to show.',
        lockText: 'With Vi locked by Fearless: 2 wins in 3 games, against 0 wins in 0 with it open from game 2 on. Too few games to call it a trend.',
      },
    ]);
  });

  it('filters before taking the top three ban effects in impact order', () => {
    // Ahri, Azir and Corki are picked in four single-game sets but never denied.
    // Jinx, Vi, Zeri and Zoe are each picked once, then locked for a win in game 2.
    const records = [1, 2, 3, 4].map((n) => series(`${n}`, [
      game(1, { won: true, picks: ['Ahri', 'Azir', 'Corki'] }),
    ]));
    records.push(series('5', [
      game(1, { won: false, picks: ['Jinx', 'Vi', 'Zeri', 'Zoe'] }),
      game(2, { won: true }),
    ]));
    expect(opponentReport(records, A.id).banEffects).toEqual([
      {
        champion: 'Jinx',
        text: 'Jinx was never banned against this team, so there is no ban effect to show.',
        lockText: 'With Jinx locked by Fearless: 1 win in 1 game, against 0 wins in 0 with it open from game 2 on. Too few games to call it a trend.',
      },
      {
        champion: 'Vi',
        text: 'Vi was never banned against this team, so there is no ban effect to show.',
        lockText: 'With Vi locked by Fearless: 1 win in 1 game, against 0 wins in 0 with it open from game 2 on. Too few games to call it a trend.',
      },
      {
        champion: 'Zeri',
        text: 'Zeri was never banned against this team, so there is no ban effect to show.',
        lockText: 'With Zeri locked by Fearless: 1 win in 1 game, against 0 wins in 0 with it open from game 2 on. Too few games to call it a trend.',
      },
    ]);
  });

  it('has no ban effects when picked champions were neither banned nor locked', () => {
    const records = [series('1', [game(1, { won: true, picks: ['Azir', 'Corki'] })])];
    expect(opponentReport(records, A.id).banEffects).toEqual([]);
  });

  it('uses the requested minimum separately for the overall and blue-side samples', () => {
    // Three games, two blue: Azir picked twice (one win), Rumble banned twice, Azir first-picked once.
    const records = [
      series('1', [game(1, { won: true, picks: ['Azir'], oppBans: ['Rumble'] })]),
      series('2', [game(1, { blue: B, won: false, picks: ['Azir'], oppBans: ['Rumble'] })]),
      series('3', [game(1, { won: true, picks: ['Corki'], oppBans: ['Yone'] })]),
    ];
    const few = opponentReport(records, A.id);
    expect(few.picks[0]).toEqual({ champion: 'Azir', count: 2, of: 3, text: 'Azir: picked in 2 of 3 games, won 1 of them. Too few games for a rate.' });
    expect(few.bansAgainst[0]).toEqual({ champion: 'Rumble', count: 2, of: 3, text: 'Rumble: banned against them in 2 of 3 games. Too few games for a rate.' });
    expect(few.firstPicks[0]).toEqual({ champion: 'Azir', count: 1, of: 2, text: 'Blue side first pick: Azir in 1 of 2 blue games. Too few games for a rate.' });

    const threshold = opponentReport(records, A.id, { minSample: 3 });
    expect(threshold.picks[0]?.text).toBe('Azir: picked in 2 of 3 games (67%), won 1 of them.');
    expect(threshold.bansAgainst[0]?.text).toBe('Rumble: banned against them in 2 of 3 games (67%).');
    expect(threshold.firstPicks[0]?.text).toBe('Blue side first pick: Azir in 1 of 2 blue games. Too few games for a rate.');
    expect(opponentReport(records, A.id, { minSample: 2 }).firstPicks[0]?.text).toBe('Blue side first pick: Azir in 1 of 2 blue games (50%).');
  });

  it('maps late shifts and preserves their sample caveat', () => {
    // Five sets: 10 early games (5 Azir, 5 Corki, 10 Rumble bans) and 5 late games (5 Ahri, 5 Yone bans).
    const records = [1, 2, 3, 4, 5].map((n) => series(`${n}`, [
      game(1, { won: true, picks: ['Azir'], bans: ['Rumble'] }),
      game(2, { won: false, picks: ['Corki'], bans: ['Rumble'] }),
      game(3, { won: true, picks: ['Ahri'], bans: ['Yone'] }),
    ]));
    expect(opponentReport(records, A.id).lateShift).toEqual({
      enoughSample: true,
      caveat: null,
      lines: [
        'Bans Rumble less late: 100% in games 1-2 (10 of 10) → 0% in games 3-5 (0 of 5).',
        'Bans Yone more late: 0% in games 1-2 (0 of 10) → 100% in games 3-5 (5 of 5).',
        'Picks Ahri more late: 0% in games 1-2 (0 of 10) → 100% in games 3-5 (5 of 5).',
        'Picks Azir less late: 50% in games 1-2 (5 of 10) → 0% in games 3-5 (0 of 5).',
        'Picks Corki less late: 50% in games 1-2 (5 of 10) → 0% in games 3-5 (0 of 5).',
      ],
    });
    expect(opponentReport(records.slice(0, 1), A.id, { minSample: 1 }).lateShift).toEqual({
      enoughSample: false,
      caveat: 'Only 1 game in sets 3-5 on record: read these as single examples, not a pattern.',
      lines: [
        'Rumble bans: 2 of 2 in games 1-2, 0 of 1 in games 3-5. Too few late games to call it a shift.',
        'Yone bans: 0 of 2 in games 1-2, 1 of 1 in games 3-5. Too few late games to call it a shift.',
        'Ahri picks: 0 of 2 in games 1-2, 1 of 1 in games 3-5. Too few late games to call it a shift.',
        'Azir picks: 1 of 2 in games 1-2, 0 of 1 in games 3-5. Too few late games to call it a shift.',
        'Corki picks: 1 of 2 in games 1-2, 0 of 1 in games 3-5. Too few late games to call it a shift.',
      ],
    });
  });

  it('filters every report section by opponent and ignores invalid or unrelated games', () => {
    // Against B: one Azir win with Azir open, one Corki loss with Azir banned.
    // The game against C, the invalid game, and the game without A must not contribute.
    const C = { id: 'C', name: 'Gamma' };
    const againstC = game(1, { won: true, picks: ['Zoe'], oppBans: ['Vi'] });
    const invalid = game(1, { won: true, picks: ['Jinx'] });
    const unrelated = game(1, { won: true, picks: ['Ahri'] });
    const records = [
      series('1', [game(1, { won: true, picks: ['Azir'] })]),
      series('2', [game(1, { won: false, picks: ['Corki'], oppBans: ['Azir'] })]),
      { ...series('3', [{ ...againstC, red: C, actions: againstC.actions.map((a) => ({ ...a, teamId: a.teamId === B.id ? C.id : a.teamId })) }]), teams: [A, C] },
      series('4', [invalid], false),
      { ...series('5', [{ ...unrelated, blue: C, winnerId: C.id, actions: unrelated.actions.map((a) => ({ ...a, teamId: a.teamId === A.id ? C.id : a.teamId })) }]), teams: [C, B] },
    ];
    expect(opponentReport(records, A.id, { opponentId: B.id, minSample: 1 })).toEqual({
      team: A,
      games: 2,
      picks: [
        { champion: 'Azir', count: 1, of: 2, text: 'Azir: picked in 1 of 2 games (50%), won 1 of them.' },
        { champion: 'Corki', count: 1, of: 2, text: 'Corki: picked in 1 of 2 games (50%), won 0 of them.' },
      ],
      bansAgainst: [{ champion: 'Azir', count: 1, of: 2, text: 'Azir: banned against them in 1 of 2 games (50%).' }],
      firstPicks: [
        { champion: 'Azir', count: 1, of: 2, text: 'Blue side first pick: Azir in 1 of 2 blue games (50%).' },
        { champion: 'Corki', count: 1, of: 2, text: 'Blue side first pick: Corki in 1 of 2 blue games (50%).' },
      ],
      lateShift: { enoughSample: false, caveat: 'No games in sets 3-5 on record.', lines: [] },
      banEffects: [
        { champion: 'Azir', text: 'With Azir banned: 0 wins in 1 game, against 1 win in 1 with it open. Too few games to call it a trend.', lockText: null },
      ],
      macro: { games: 0, lines: [] },
    });
  });
});