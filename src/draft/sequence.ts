export type Side = 'blue' | 'red';
export type ActionType = 'ban' | 'pick';

export interface DraftStep {
  index: number;
  side: Side;
  type: ActionType;
  /** Pick slots read B1..B5 / R1..R5, ban slots B-ban1..B-ban5 / R-ban1..R-ban5. */
  slot: string;
}

// Tournament draft: bans 3-3, picks 1-2-2-1, bans 2-2 (red first), picks 1-2-1 (red first).
const ORDER = 'bb rb bb rb bb rb bp rp rp bp bp rp rb bb rb bb rp bp bp rp'.split(' ');

const buildSequence = (): DraftStep[] => {
  const counts = { blue: { ban: 0, pick: 0 }, red: { ban: 0, pick: 0 } };
  return ORDER.map((code, index) => {
    const side: Side = code[0] === 'b' ? 'blue' : 'red';
    const type: ActionType = code[1] === 'b' ? 'ban' : 'pick';
    const n = ++counts[side][type];
    const letter = side === 'blue' ? 'B' : 'R';
    return { index, side, type, slot: type === 'pick' ? `${letter}${n}` : `${letter}-ban${n}` };
  });
};

export const DRAFT_SEQUENCE: readonly DraftStep[] = buildSequence();
