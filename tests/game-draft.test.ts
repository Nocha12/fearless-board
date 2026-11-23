import { describe, expect, it } from 'vitest';
import { applyAction, currentStep, isComplete, newGameDraft, picksOf, bansOf } from '../src/draft/game';

const play = (champions: (string | null)[], locked: string[] = []) =>
  champions.reduce((d, c) => {
    const r = applyAction(d, c);
    if (!r.ok) throw new Error(r.reason);
    return r.draft;
  }, newGameDraft(locked));

describe('single game draft', () => {
  it('starts with a blue ban', () => {
    expect(currentStep(newGameDraft())).toMatchObject({ side: 'blue', type: 'ban' });
  });

  it('advances through the sequence and records who took what', () => {
    const d = play(['Maokai', 'Skarner', 'Ivern', 'Ambessa', 'Aurora', 'Kalista', 'Rumble', 'Vi', 'Corki']);
    expect(bansOf(d, 'blue')).toEqual(['Maokai', 'Ivern', 'Aurora']);
    expect(bansOf(d, 'red')).toEqual(['Skarner', 'Ambessa', 'Kalista']);
    expect(picksOf(d, 'blue')).toEqual(['Rumble']);
    expect(picksOf(d, 'red')).toEqual(['Vi', 'Corki']);
    expect(currentStep(d)).toMatchObject({ side: 'blue', type: 'pick', slot: 'B2' });
  });

  it('rejects a champion already banned or picked in this game', () => {
    const d = play(['Maokai']);
    expect(applyAction(d, 'Maokai')).toEqual({ ok: false, reason: 'already-used-this-game', champion: 'Maokai' });
  });

  it('rejects a champion locked by Fearless', () => {
    const d = newGameDraft(['Rumble']);
    expect(applyAction(d, 'Rumble')).toEqual({ ok: false, reason: 'fearless-locked', champion: 'Rumble' });
  });

  it('allows a missed ban but not a missed pick', () => {
    const d = play([null, null, null, null, null, null]);
    expect(bansOf(d, 'blue')).toEqual([]);
    expect(applyAction(d, null)).toEqual({ ok: false, reason: 'pick-required', champion: null });
  });

  it('is complete after 20 actions and then refuses more', () => {
    const names = Array.from({ length: 20 }, (_, i) => `Champ${i}`);
    const d = play(names);
    expect(isComplete(d)).toBe(true);
    expect(currentStep(d)).toBeUndefined();
    expect(applyAction(d, 'Extra')).toEqual({ ok: false, reason: 'draft-complete', champion: 'Extra' });
  });

  it('does not mutate the draft it was given', () => {
    const d = newGameDraft();
    applyAction(d, 'Maokai');
    expect(d.actions).toHaveLength(0);
  });
});
