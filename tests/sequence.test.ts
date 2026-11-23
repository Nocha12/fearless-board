import { describe, expect, it } from 'vitest';
import { DRAFT_SEQUENCE } from '../src/draft/sequence';

describe('tournament draft sequence', () => {
  it('has 20 steps: 10 bans and 10 picks, five of each per side', () => {
    expect(DRAFT_SEQUENCE).toHaveLength(20);
    for (const side of ['blue', 'red'] as const) {
      expect(DRAFT_SEQUENCE.filter((s) => s.side === side && s.type === 'ban')).toHaveLength(5);
      expect(DRAFT_SEQUENCE.filter((s) => s.side === side && s.type === 'pick')).toHaveLength(5);
    }
  });

  it('follows the ban 3-3, pick 1-2-2-1, ban 2-2, pick 1-2-1 order', () => {
    const compact = DRAFT_SEQUENCE.map((s) => `${s.side[0]}${s.type[0]}`).join(' ');
    expect(compact).toBe(
      'bb rb bb rb bb rb ' + 'bp rp rp bp bp rp ' + 'rb bb rb bb ' + 'rp bp bp rp',
    );
  });

  it('labels each step with its slot, like B1 or R5', () => {
    const picks = DRAFT_SEQUENCE.filter((s) => s.type === 'pick').map((s) => s.slot);
    expect(picks).toEqual(['B1', 'R1', 'R2', 'B2', 'B3', 'R3', 'R4', 'B4', 'B5', 'R5']);
    expect(DRAFT_SEQUENCE[0]?.slot).toBe('B-ban1');
    expect(DRAFT_SEQUENCE[15]?.slot).toBe('B-ban5');
  });
});
