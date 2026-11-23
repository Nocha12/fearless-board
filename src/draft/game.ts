import { DRAFT_SEQUENCE, type DraftStep, type Side } from './sequence';

export interface DraftAction {
  step: DraftStep;
  /** null is a missed ban. */
  champion: string | null;
}

export interface GameDraft {
  /** Champions nobody may take in this game because of Fearless. */
  locked: readonly string[];
  actions: readonly DraftAction[];
}

export type RejectReason = 'already-used-this-game' | 'fearless-locked' | 'pick-required' | 'draft-complete';

export type ApplyResult =
  | { ok: true; draft: GameDraft }
  | { ok: false; reason: RejectReason; champion: string | null };

export const newGameDraft = (locked: readonly string[] = []): GameDraft => ({ locked: [...locked], actions: [] });

export const currentStep = (draft: GameDraft): DraftStep | undefined => DRAFT_SEQUENCE[draft.actions.length];

export const isComplete = (draft: GameDraft): boolean => draft.actions.length >= DRAFT_SEQUENCE.length;

export const applyAction = (draft: GameDraft, champion: string | null): ApplyResult => {
  const step = currentStep(draft);
  if (!step) return { ok: false, reason: 'draft-complete', champion };
  if (champion === null) {
    if (step.type === 'pick') return { ok: false, reason: 'pick-required', champion };
  } else {
    if (draft.locked.includes(champion)) return { ok: false, reason: 'fearless-locked', champion };
    if (draft.actions.some((a) => a.champion === champion)) {
      return { ok: false, reason: 'already-used-this-game', champion };
    }
  }
  return { ok: true, draft: { ...draft, actions: [...draft.actions, { step, champion }] } };
};

const taken = (draft: GameDraft, side: Side, type: 'ban' | 'pick'): string[] =>
  draft.actions
    .filter((a) => a.step.side === side && a.step.type === type && a.champion !== null)
    .map((a) => a.champion as string);

export const picksOf = (draft: GameDraft, side: Side): string[] => taken(draft, side, 'pick');
export const bansOf = (draft: GameDraft, side: Side): string[] => taken(draft, side, 'ban');
