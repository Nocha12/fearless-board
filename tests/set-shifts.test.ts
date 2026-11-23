import { describe, expect, it } from 'vitest';
import { setShiftSummary } from '../src/scouting/set-shifts';
import { teamDraftProfile } from '../src/scouting/tendencies';
import { A, game, series } from './helpers/records';

// Five 3-game series: 10 early games (1-2) and 5 late games (3+).
// Azir: picked in every game 1. Rumble: banned by Alpha in 2 early games and 4 late games.
const five = [1, 2, 3, 4, 5].map((n) =>
  series(`S${n}`, [
    game(1, { won: true, picks: ['Azir'], bans: n <= 2 ? ['Rumble'] : ['Yone'] }),
    game(2, { won: false, picks: ['Corki'], bans: ['Yone'] }),
    game(3, { won: true, picks: [`Late${n}`], bans: n <= 4 ? ['Rumble'] : ['Yone'] }),
  ]),
);

describe('setShiftSummary', () => {
  const s = setShiftSummary(teamDraftProfile(five, A.id));

  it('counts early and late games', () => {
    expect(s.earlyGames).toBe(10);
    expect(s.lateGames).toBe(5);
    expect(s.enoughSample).toBe(true);
    expect(s.caveat).toBeNull();
  });

  it('finds the biggest pick and ban changes between games 1-2 and games 3+', () => {
    expect(s.shifts.map((x) => `${x.kind}:${x.champion}`)).toEqual(['ban:Rumble', 'ban:Yone', 'pick:Azir', 'pick:Corki', 'pick:Late1']);
    expect(s.shifts[0]).toMatchObject({
      early: { count: 2, of: 10, rate: 0.2 },
      late: { count: 4, of: 5, rate: 0.8 },
    });
    expect(s.shifts[0]!.change).toBeCloseTo(0.6);
  });

  it('writes each change as a sentence with both samples', () => {
    expect(s.shifts[0]!.text).toBe('Bans Rumble more late: 20% in games 1-2 (2 of 10) → 80% in games 3-5 (4 of 5).');
    expect(s.shifts[2]!.text).toBe('Picks Azir less late: 50% in games 1-2 (5 of 10) → 0% in games 3-5 (0 of 5).');
  });

  it('leaves out changes smaller than the threshold', () => {
    // Rumble and Yone bans both move 60 points; Azir and Corki picks move 50.
    expect(setShiftSummary(teamDraftProfile(five, A.id), { minChange: 0.55 }).shifts.map((x) => x.champion)).toEqual([
      'Rumble',
      'Yone',
    ]);
  });

  it('caps the list', () => {
    expect(setShiftSummary(teamDraftProfile(five, A.id), { limit: 1 }).shifts).toHaveLength(1);
  });

  it('with few late games gives counts only and says it is not a trend', () => {
    const few = setShiftSummary(teamDraftProfile(five.slice(0, 2), A.id));
    expect(few.lateGames).toBe(2);
    expect(few.enoughSample).toBe(false);
    expect(few.caveat).toBe('Only 2 games in sets 3-5 on record: read these as single examples, not a pattern.');
    const rumble = few.shifts.find((x) => x.champion === 'Rumble')!;
    expect(rumble.text).toBe('Rumble bans: 2 of 4 in games 1-2, 2 of 2 in games 3-5. Too few late games to call it a shift.');
    expect(few.shifts.every((x) => !x.text.includes('%'))).toBe(true);
  });

  it('says so when the team has no games 3-5', () => {
    const none = setShiftSummary(teamDraftProfile([series('S1', [game(1, { won: true, picks: ['Azir'] })])], A.id));
    expect(none.shifts).toEqual([]);
    expect(none.caveat).toBe('No games in sets 3-5 on record.');
  });
});
