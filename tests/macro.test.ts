import { describe, expect, it } from 'vitest';
import { parseSeriesFeed } from '../src/ingest/parse-feed';
import type { GameMacro, TeamMacro } from '../src/ingest/parse-feed';
import { compareMacroProfiles, describeMacroProfile, teamMacroProfile } from '../src/scouting/macro';
import { A, B, game, series } from './helpers/records';

// Invented GRID-shaped records, not match data.
const feed = (games: unknown[]) => [JSON.stringify({ events: [{ includesFullState: true, seriesState: {
  id: 'S', format: 'best-of-3', valid: true, teams: [], games,
} }] })];
const rawGame = (duration: unknown) => ({
  sequenceNumber: 1, finished: true, duration,
  teams: [
    { id: '1', name: 'Alpha', side: 'blue', won: true },
    { id: '2', name: 'Beta', side: 'red', won: false },
  ],
});

describe('macro feed parsing', () => {
  it('converts an ISO game duration to whole seconds', () => {
    // 39 minutes and 41.968 seconds is 2381 whole seconds.
    const base = rawGame('PT39M41.968S');
    const game = parseSeriesFeed(feed([{ ...base, teams: [{ ...base.teams[0], firstKill: false }, base.teams[1]] }]))?.games[0];
    expect(game?.macro?.durationSec).toBe(2381);
  });

  it('handles hours, days, zero, invalid and missing durations', () => {
    // 1 hour, 2 minutes and 3 seconds is 3723; a day plus one hour is 90000.
    for (const [value, expected] of [
      ['PT1H2M3S', 3723], ['P1DT1H', 90000], ['PT0S', 0],
      ['PT1.5H', 5400], ['PT1,5M', 90], ['PT2.3M', 138], ['P1W', 604800],
      ['PT1.5H30M', null], ['P1Dt', null],
      ['PT', null], ['P', null], ['PT1Hjunk', null], ['-PT5M', null], [null, null],
    ] as const) {
      const base = rawGame(value);
      const blue = { ...base.teams[0], firstKill: false };
      const parsed = parseSeriesFeed(feed([{ ...base, teams: [blue, base.teams[1]] }]))?.games[0];
      expect(parsed?.macro?.durationSec, String(value)).toBe(expected);
    }
    expect(parseSeriesFeed(feed([rawGame(undefined)]))?.games[0]?.macro).toBeUndefined();
    expect(parseSeriesFeed(feed([rawGame('PT20M')]))?.games[0]?.macro).toBeUndefined();
    const base = rawGame('PT20M');
    expect(parseSeriesFeed(feed([{ ...base, teams: [{ ...base.teams[0], firstKill: null }, base.teams[1]] }]))?.games[0]?.macro).toBeUndefined();
    expect(parseSeriesFeed(feed([{ ...base, teams: [base.teams[0], { ...base.teams[1], objectives: [] }] }]))?.games[0]?.macro?.durationSec).toBe(1200);
  });

  it('extracts first objectives and sums only the specified objective types', () => {
    const base = rawGame(undefined);
    const blue = {
      ...base.teams[0], firstKill: true, kills: '12', structuresDestroyed: 10, objectives: [
        { type: 'destroyTower', completedFirst: true, completionCount: 7 },
        { type: 'destroyFortifier', completionCount: 2 }, { type: 'destroyNexus', completionCount: 1 },
        { type: 'slayDragon', completedFirst: false, completionCount: 2 },
        { type: 'slayInfernalDrake', completedFirst: true, completionCount: 1 },
        { type: 'slayOceanDRAKE', completionCount: 2 },
        { type: 'slayElderDragon', completedFirst: true, completionCount: 4 },
        { type: 'slayElderDrake', completedFirst: true, completionCount: 6 },
        { type: 'slayVoidGrub', completedFirst: true, completionCount: 3 }, { type: 'slayVoidGrub', completionCount: '2' },
        { type: 'slayRiftHerald', completionCount: 1 }, { type: 'slayBaron', completionCount: 2 },
        { type: 'slayBaron', completionCount: 'invalid' }, { type: 'slayBaron', completionCount: 'Infinity' }, null, 2, 'invalid',
      ],
    };
    const red = { ...base.teams[1], firstKill: false, objectives: [{ type: 'destroyTower', completedFirst: false }, { type: 'slayCloudDrake', completedFirst: true }] };
    // 2 generic dragons + 1 infernal + 2 ocean = 5, not including the 4 elders.
    expect(parseSeriesFeed(feed([{ ...base, teams: [red, blue] }]))?.games[0]?.macro).toEqual({
      durationSec: null,
      blue: { firstBlood: true, firstTower: true, firstVoidGrub: true, dragons: 5, voidGrubs: 5, heralds: 1, barons: 2, towers: 7 },
      red: { firstBlood: false, firstTower: false, firstVoidGrub: false, dragons: 0, voidGrubs: 0, heralds: 0, barons: 0, towers: 0 },
    });
  });
});

const macroTeam = (overrides: Partial<TeamMacro> = {}): TeamMacro => ({
  firstBlood: false, firstTower: false, firstVoidGrub: false,
  dragons: 0, voidGrubs: 0, heralds: 0, barons: 0, towers: 0, ...overrides,
});

const macroGame = (n: number, won: boolean, blue: typeof A, durationSec: number | null, mine: TeamMacro) => {
  const macro: GameMacro = { durationSec, blue: blue.id === A.id ? mine : macroTeam(), red: blue.id === A.id ? macroTeam() : mine };
  return { ...game(n, { blue, won }), macro };
};

describe('teamMacroProfile', () => {
  it('counts objectives and pace from the selected team and only valid macro games', () => {
    // Alpha: first blood 2/3, first tower 1/3, first void grub 2/3.
    // Duration: (1200 + 1800) / 2 = 1500; objectives total 3 dragons, 6 grubs,
    // 2 heralds, 1 baron and 9 towers across the 3 games. Short 1/1; long 0/1.
    const g1 = macroGame(1, true, A, 1200, macroTeam({ firstBlood: true, firstTower: true, dragons: 2, voidGrubs: 3, heralds: 1, towers: 5 }));
    const g2 = macroGame(2, false, B, 1800, macroTeam({ firstBlood: true, firstVoidGrub: true, dragons: 1, heralds: 1, barons: 1, towers: 3 }));
    const g3 = { ...macroGame(3, false, A, null, macroTeam({ firstVoidGrub: true, voidGrubs: 3, towers: 1 })), winnerId: null };
    const records = [series('valid', [g1, g2, g3, game(4, { won: true })]), series('invalid', [g1], false)];
    const profile = teamMacroProfile(records, A.id);
    expect(profile.games).toBe(3);
    expect(profile.firstBlood).toMatchObject({ count: 2, of: 3, rate: 2 / 3 });
    expect(profile.firstBlood.range?.low).toBeCloseTo(0.20765, 4);
    expect(profile.firstBlood.range?.high).toBeCloseTo(0.93851, 4);
    expect(profile.firstTower).toMatchObject({ count: 1, of: 3, rate: 1 / 3 });
    expect(profile.firstVoidGrub).toMatchObject({ count: 2, of: 3, rate: 2 / 3 });
    expect(profile.averages).toEqual({ durationSec: 1500, dragons: 1, voidGrubs: 2, heralds: 2 / 3, barons: 1 / 3, towers: 3 });
    expect(profile.shortGames).toMatchObject({ games: 1, wins: 1, winRate: 1 });
    expect(profile.longGames).toMatchObject({ games: 1, wins: 0, winRate: 0 });
    expect(profile.longGames.range?.high).toBeCloseTo(0.79346, 4);
    expect(profile.durationGames).toBe(2);
  });

  it('filters opponents and handles no games, missing durations, and unknown winners', () => {
    const other = { id: '3', name: 'Gamma' };
    const g1 = macroGame(1, true, A, 1799, macroTeam({ firstTower: true }));
    const g2 = { ...macroGame(2, false, A, 1800, macroTeam()), red: other, winnerId: other.id };
    const g3 = { ...macroGame(3, false, A, 1800, macroTeam()), winnerId: null };
    const records = [series('s', [g1, g2, g3])];
    const againstB = teamMacroProfile(records, A.id, { opponentId: B.id });
    expect(againstB.games).toBe(2);
    expect(againstB.shortGames).toMatchObject({ games: 1, wins: 1 });
    expect(againstB.longGames).toEqual({ games: 0, wins: 0, winRate: null, range: null });
    expect(teamMacroProfile(records, A.id, { opponentId: other.id }).longGames).toMatchObject({ games: 1, wins: 0 });
    const empty = teamMacroProfile([series('s', [game(1, { won: true })])], A.id);
    expect(empty.games).toBe(0);
    expect(empty.firstBlood).toEqual({ count: 0, of: 0, rate: null, range: null });
    expect(empty.averages).toEqual({ durationSec: null, dragons: null, voidGrubs: null, heralds: null, barons: null, towers: null });
    expect(describeMacroProfile(empty)).toEqual([]);
    expect(teamMacroProfile(records, 'absent').games).toBe(0);
  });

  it('excludes nonpositive and nonfinite durations from pace and rounds average length', () => {
    // Only 1799 and 1800 seconds count: their average is 1799.5, or 30 minutes rounded.
    const records = [series('s', [
      macroGame(1, true, A, 0, macroTeam()), macroGame(2, true, A, -10, macroTeam()),
      macroGame(3, true, A, Infinity, macroTeam()), macroGame(4, true, A, 1799, macroTeam()),
      macroGame(5, false, A, 1800, macroTeam()),
    ])];
    const profile = teamMacroProfile(records, A.id);
    expect(profile.durationGames).toBe(2);
    expect(profile.averages.durationSec).toBe(1799.5);
    expect(profile.shortGames).toMatchObject({ games: 1, wins: 1 });
    expect(profile.longGames).toMatchObject({ games: 1, wins: 0 });
    expect(describeMacroProfile(profile)[2]).toContain('Average game length: 30 minutes (2 games).');
  });
});

describe('describeMacroProfile', () => {
  it('gives rates with counts and Wilson ranges, and says when a pace bucket is empty', () => {
    // Five games: Alpha takes first blood in three, first tower in two, first void grub in one.
    // 95% Wilson ranges round to 23-88%, 12-77% and 4-62%, respectively.
    // All five last 25 minutes and Alpha wins three; no games reach 30 minutes.
    const records = [series('five', [
      macroGame(1, true, A, 1500, macroTeam({ firstBlood: true, firstTower: true, firstVoidGrub: true })),
      macroGame(2, true, A, 1500, macroTeam({ firstBlood: true, firstTower: true })),
      macroGame(3, true, A, 1500, macroTeam({ firstBlood: true })),
      macroGame(4, false, A, 1500, macroTeam()),
      macroGame(5, false, A, 1500, macroTeam()),
    ])];
    expect(describeMacroProfile(teamMacroProfile(records, A.id))).toEqual([
      'First blood: 60% (3 of 5, 23-88%); first tower: 40% (2 of 5, 12-77%); first void grub: 20% (1 of 5, 4-62%).',
      'Wins under 30 minutes: 60% (3 of 5, 23-88%). Wins at 30 minutes or longer: no games.',
      'Averages over 5 games: 0 dragons, 0 void grubs, 0 heralds, 0 barons, 0 towers. Average game length: 25 minutes (5 games).',
    ]);
  });

  it('uses the profile threshold and allows an explicit description override', () => {
    const records = [series('s', [macroGame(1, true, A, 1799, macroTeam({ firstBlood: true }))])];
    const profile = teamMacroProfile(records, A.id);
    const small = describeMacroProfile(profile);
    expect(small[0]).toBe('First blood: 1 of 1; first tower: 0 of 1; first void grub: 0 of 1 (fewer than 5 games, no rate).');
    expect(small[1]).toBe('Wins under 30 minutes: 1 of 1 (fewer than 5 games, no rate). Wins at 30 minutes or longer: no games.');
    expect(small[2]).toContain('Averages over 1 game:');
    expect(small[2]).toContain('Average game length: 29 minutes 59 seconds (1 game).');
    expect(small.join(' ')).not.toContain('%');
    // 1 of 1 has a 95% Wilson range of 21-100%.
    expect(describeMacroProfile(profile, { minSample: 1 })[0]).toContain('First blood: 100% (1 of 1, 21-100%)');
    expect(describeMacroProfile(teamMacroProfile(records, A.id, { minSample: 1 }))[1]).toContain('Wins under 30 minutes: 100% (1 of 1, 21-100%).');
    expect(describeMacroProfile(profile, { minSample: 2 })[0]).toContain('(fewer than 2 games, no rate).');
  });
});
describe('compareMacroProfiles', () => {
  const pairGame = (n: number, aWon: boolean, durationSec: number, aMacro: TeamMacro, bMacro: TeamMacro) => ({
    ...game(n, { blue: A, won: aWon }),
    macro: { durationSec, blue: aMacro, red: bMacro },
  });

  it('computes head-to-head rate and objective deltas when both teams meet minSample', () => {
    const recordsA = Array.from({ length: 5 }, (_, i) =>
      series(`a${i}`, [
        pairGame(
          1,
          i < 4,
          1600,
          macroTeam({ firstBlood: i < 4, firstTower: i < 3, firstVoidGrub: i < 3, dragons: 3, barons: 1, towers: 8 }),
          macroTeam({ firstBlood: i >= 4, firstTower: i >= 3, firstVoidGrub: i >= 3, dragons: 1, barons: 0, towers: 4 }),
        ),
      ]),
    );
    const recordsB = Array.from({ length: 5 }, (_, i) =>
      series(`b${i}`, [
        pairGame(
          1,
          i >= 2,
          2000,
          macroTeam(),
          macroTeam({ firstBlood: i < 2, firstTower: i < 2, firstVoidGrub: i < 1, dragons: 1, barons: 0, towers: 4 }),
        ),
      ]),
    );
    const cmp = compareMacroProfiles(teamMacroProfile(recordsA, A.id), teamMacroProfile(recordsB, B.id));
    expect(cmp.gamesA).toBe(5);
    expect(cmp.gamesB).toBe(5);
    expect(cmp.firstBlood.delta).toBeCloseTo(0.4, 5);
    expect(cmp.firstTower.delta).toBeCloseTo(0.2, 5);
    expect(cmp.firstVoidGrub.delta).toBeCloseTo(0.4, 5);
    expect(cmp.dragons.delta).toBeCloseTo(2, 5);
    expect(cmp.barons.delta).toBeCloseTo(1, 5);
    expect(cmp.towers.delta).toBeCloseTo(4, 5);
    expect(cmp.durationSec.delta).toBeCloseTo(-400, 5);
  });

  it('withholds rate, objective, and duration deltas when either side is below minSample or has zero games', () => {
    const records = [
      series('s1', [pairGame(1, true, 1700, macroTeam({ firstBlood: true, dragons: 2 }), macroTeam({ firstBlood: false, dragons: 1 }))]),
    ];
    const cmp = compareMacroProfiles(teamMacroProfile(records, A.id), teamMacroProfile(records, B.id));
    expect(cmp.firstBlood.delta).toBeNull();
    expect(cmp.shortGames.delta).toBeNull();
    expect(cmp.dragons.a).toBeCloseTo(2, 5);
    expect(cmp.dragons.b).toBeCloseTo(1, 5);
    expect(cmp.dragons.delta).toBeNull();
    expect(cmp.durationSec.delta).toBeNull();

    // 0-game opponent yields null averages and null deltas
    const empty = teamMacroProfile([], B.id);
    const cmpEmpty = compareMacroProfiles(teamMacroProfile(records, A.id), empty);
    expect(cmpEmpty.dragons.b).toBeNull();
    expect(cmpEmpty.dragons.delta).toBeNull();
  });
});
