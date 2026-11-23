import { describe, expect, it } from 'vitest';
import { intervalsOverlap, wilsonInterval, wilsonRange } from '../src/scouting/stats';

describe('wilsonInterval', () => {
  // Reference values: 95% Wilson score interval from standard tables.
  it('gives the 95% range for a win rate', () => {
    const half = wilsonInterval(5, 10)!;
    expect(half.low).toBeCloseTo(0.2366, 4);
    expect(half.high).toBeCloseTo(0.7634, 4);
    const most = wilsonInterval(8, 10)!;
    expect(most.low).toBeCloseTo(0.4902, 4);
    expect(most.high).toBeCloseTo(0.9433, 4);
  });

  it('stays inside 0..1 and is not a single point when every game was lost or won', () => {
    const none = wilsonInterval(0, 10)!;
    expect(none.low).toBe(0);
    expect(none.high).toBeCloseTo(0.2775, 4);
    const all = wilsonInterval(10, 10)!;
    expect(all.low).toBeCloseTo(0.7225, 4);
    expect(all.high).toBe(1);
  });

  it('narrows as the sample grows', () => {
    const small = wilsonInterval(3, 6)!;
    const large = wilsonInterval(50, 100)!;
    expect(large.high - large.low).toBeLessThan(small.high - small.low);
  });

  it('has no range without games and rejects impossible counts', () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    expect(() => wilsonInterval(4, 3)).toThrow();
    expect(() => wilsonInterval(-1, 3)).toThrow();
    expect(() => wilsonInterval(1.5, 3)).toThrow();
    expect(() => wilsonInterval(Number.NaN, 3)).toThrow();
  });
});

describe('intervalsOverlap', () => {
  it('tells apart ranges that share values from ranges that do not', () => {
    expect(intervalsOverlap({ low: 0.1, high: 0.4 }, { low: 0.3, high: 0.8 })).toBe(true);
    expect(intervalsOverlap({ low: 0.1, high: 0.3 }, { low: 0.5, high: 0.8 })).toBe(false);
    expect(intervalsOverlap(null, { low: 0.5, high: 0.8 })).toBe(true);
  });
});

describe('wilsonRange', () => {
  it('matches the whole-game interval when the sample size is a whole number', () => {
    expect(wilsonRange(0.8, 10)).toEqual(wilsonInterval(8, 10));
    expect(wilsonRange(0, 4)).toEqual(wilsonInterval(0, 4));
    expect(wilsonRange(1, 4)).toEqual(wilsonInterval(4, 4));
  });

  it('takes a weighted rate with a fractional effective sample size', () => {
    const r = wilsonRange(2 / 3, 7.2)!;
    const wider = wilsonRange(2 / 3, 72)!;
    expect(r.low).toBeLessThan(wider.low);
    expect(r.high).toBeGreaterThan(wider.high);
    expect(r.low).toBeGreaterThan(0.3);
    expect(r.low).toBeLessThan(2 / 3);
  });

  it('has no range without games and refuses impossible input', () => {
    expect(wilsonRange(0.5, 0)).toBeNull();
    expect(() => wilsonRange(1.2, 5)).toThrow();
    expect(() => wilsonRange(0.5, -1)).toThrow();
    expect(() => wilsonRange(Number.NaN, 5)).toThrow();
  });
});
