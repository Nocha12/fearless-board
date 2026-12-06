import { describe, expect, it } from 'vitest';
import {
  availability,
  createBoard,
  filledRoles,
  finishGame,
  nextBanView,
  pick,
  rolePools,
  stepLabel,
  undo,
  undoGame,
  type Board,
} from '../src/board/board';
import { A, B, game, series } from './helpers/records';

// Fills a whole game from a list of 20 champions (null = missed ban), failing loudly on a rejection.
const draftAll = (board: Board, champions: (string | null)[]): Board =>
  champions.reduce<Board>((b, c) => {
    const r = pick(b, c);
    if (!r.ok) throw new Error(`rejected ${c}: ${r.reason}`);
    return r.board;
  }, board);

// 6 bans, 6 picks, 4 bans, 4 picks in tournament order: indexes 6-11 and 16-19 are picks.
const GAME_ONE = [
  'Ashe', 'Vi', 'Azir', 'Yone', 'Rell', 'Lulu',
  'Ahri', 'Gnar', 'Sejuani', 'Jinx', 'Nami', 'Corki',
  'Kalista', 'Maokai', 'Poppy', 'Ornn',
  'Rakan', 'Xayah', 'Varus', 'Viego',
];
const GAME_TWO_BANS = ['Skarner', 'Lee Sin', 'Taliyah', 'Orianna', 'Hwei', 'Galio'];

const setup = { teamA: A, teamB: B, bestOf: 3 as const, mode: 'hard' as const };

describe('board', () => {
  it('names the side, the team and the slot of the step to fill', () => {
    const board = createBoard(setup, { blueTeamId: A.id });
    expect(stepLabel(board)).toBe('Game 1 · Alpha (blue) ban 1');
    const after = draftAll(board, GAME_ONE.slice(0, 7));
    expect(stepLabel(after)).toBe('Game 1 · Beta (red) pick R1');
  });

  it('rejects a champion picked in an earlier game of a hard Fearless series and says which game', () => {
    let board = draftAll(createBoard(setup, { blueTeamId: A.id }), GAME_ONE);
    board = finishGame(board, { winnerId: A.id, nextBlueTeamId: B.id });
    board = draftAll(board, GAME_TWO_BANS);
    expect(availability(board, 'Ahri')).toEqual({ ok: false, reason: 'fearless-locked', game: 1 });
    expect(pick(board, 'Ahri')).toMatchObject({ ok: false, reason: 'fearless-locked' });
    // A champion only banned in game 1 is free again.
    expect(availability(board, 'Ashe')).toEqual({ ok: true });
  });

  it('in soft Fearless locks a champion only for the team that picked it', () => {
    let board = draftAll(createBoard({ ...setup, mode: 'soft' }, { blueTeamId: A.id }), GAME_ONE);
    board = finishGame(board, { winnerId: B.id, nextBlueTeamId: A.id });
    board = draftAll(board, GAME_TWO_BANS);
    // Blue (Alpha) picks first in game 2. Alpha took Ahri in game 1, Beta took Gnar.
    expect(availability(board, 'Ahri')).toEqual({ ok: false, reason: 'fearless-locked', game: 1 });
    expect(availability(board, 'Gnar')).toEqual({ ok: true });
  });

  it('rejects a champion already used in this game', () => {
    const board = draftAll(createBoard(setup, { blueTeamId: A.id }), ['Ashe']);
    expect(availability(board, 'Ashe')).toEqual({ ok: false, reason: 'already-used-this-game' });
  });

  it('undoes the last step and does nothing on an empty draft', () => {
    const board = createBoard(setup, { blueTeamId: A.id });
    const two = draftAll(board, ['Ashe', 'Vi']);
    expect(undo(two).draft.actions.map((a) => a.champion)).toEqual(['Ashe']);
    expect(undo(board)).toBe(board);
  });

  it('refuses to finish a game before the draft is complete', () => {
    const board = draftAll(createBoard(setup, { blueTeamId: A.id }), GAME_ONE.slice(0, 10));
    expect(() => finishGame(board, { winnerId: A.id, nextBlueTeamId: B.id })).toThrow(/incomplete/);
  });

  it('ends the series once a team has won enough games', () => {
    let board = draftAll(createBoard(setup, { blueTeamId: A.id }), GAME_ONE);
    board = finishGame(board, { winnerId: A.id, nextBlueTeamId: B.id });
    const game2 = [...GAME_TWO_BANS, 'Aatrox', 'Camille', 'Jax', 'Syndra', 'Zeri', 'Braum', 'Draven', 'Bard', 'Leona', 'Thresh', 'Sylas', 'Ezreal', 'Kennen', 'Rumble'];
    board = finishGame(draftAll(board, game2), { winnerId: A.id, nextBlueTeamId: A.id });
    expect(board.series.winner).toBe(A.id);
    expect(stepLabel(board)).toBe('Series over · Alpha won 2-0');
    expect(availability(board, 'Hwei')).toEqual({ ok: false, reason: 'series-over' });
  });

  it('takes back a recorded game, reopening it at the winner step, even after the series ended', () => {
    let board = draftAll(createBoard(setup, { blueTeamId: A.id }), GAME_ONE);
    const done = board;
    board = finishGame(board, { winnerId: B.id, nextBlueTeamId: A.id });
    const back = undoGame(board);
    expect(back.series.games).toHaveLength(0);
    expect(back.blueTeamId).toBe(A.id);
    expect(back.draft).toEqual(done.draft);
    expect(stepLabel(back)).toBe('Game 1 · draft complete, record the winner');
    const game2 = [...GAME_TWO_BANS, 'Aatrox', 'Camille', 'Jax', 'Syndra', 'Zeri', 'Braum', 'Draven', 'Bard', 'Leona', 'Thresh', 'Sylas', 'Ezreal', 'Kennen', 'Rumble'];
    let over = finishGame(done, { winnerId: A.id, nextBlueTeamId: B.id });
    over = finishGame(draftAll(over, game2), { winnerId: A.id, nextBlueTeamId: A.id });
    const reopened = undoGame(over);
    expect(reopened.series.winner).toBeUndefined();
    expect(reopened.series.games).toHaveLength(1);
    expect(reopened.blueTeamId).toBe(B.id);
    expect(stepLabel(reopened)).toBe('Game 2 · draft complete, record the winner');
    const fresh = createBoard(setup, { blueTeamId: A.id });
    expect(undoGame(fresh)).toBe(fresh);
  });

  it('does not undo draft steps once the series is over', () => {
    let board = draftAll(createBoard({ ...setup, bestOf: 1 }, { blueTeamId: A.id }), GAME_ONE);
    board = finishGame(board, { winnerId: A.id, nextBlueTeamId: A.id });
    expect(undo(board)).toBe(board);
  });

  it('shows how each position pool of a team shrinks as champions get locked', () => {
    const records = [
      series('p1', [game(1, { won: true, picks: ['Ahri', 'Azir', 'Sejuani'] })]),
      series('p2', [game(1, { won: false, picks: ['Orianna', 'Vi'] })]),
    ];
    let board = draftAll(createBoard(setup, { blueTeamId: A.id }), GAME_ONE);
    board = finishGame(board, { winnerId: A.id, nextBlueTeamId: B.id });
    const pools = rolePools(records, board, A.id);
    // Ahri was picked in game 1 and Azir banned only: 2 of the 3 mid champions Alpha has played are left.
    expect(pools.mid).toEqual({ left: ['Azir', 'Orianna'], total: 3 });
    // Sejuani was picked in game 1, Vi only banned.
    expect(pools.jungle).toEqual({ left: ['Vi'], total: 2 });
  });

  it('tracks filled main roles for each team in the current draft only', () => {
    // 6 bans, then B1 (A picks Rumble -> top), R1 (B picks Ahri -> mid), R2 (B picks Sejuani -> jungle).
    const steps = ['Ashe', 'Vi', 'Azir', 'Orianna', 'Nautilus', 'Jinx', 'Rumble', 'Ahri', 'Sejuani'];
    const board = draftAll(createBoard(setup, { blueTeamId: A.id }), steps);
    expect(filledRoles(board, A.id)).toEqual(['top']);
    expect(filledRoles(board, B.id)).toEqual(['mid', 'jungle']);
    expect(filledRoles(board, 'unknown-team')).toEqual([]);
    const view = nextBanView([], board, { scoutedTeamId: B.id });
    expect(view.filledRoles).toEqual(['mid', 'jungle']);
  });

  it('ranks next-game bans against the opponent without champions it can no longer pick', () => {
    const records = Array.from({ length: 8 }, (_, i) =>
      series(`h${i}`, [game(1, { picks: i < 6 ? ['Azir', 'Vi'] : ['Corki', 'Vi'], won: i < 5 })]),
    );
    // Beta scouts Alpha. In game 1 Beta (red) bans Vi before Alpha picks.
    const board = draftAll(createBoard(setup, { blueTeamId: A.id }), ['Ashe', 'Vi']);
    const view = nextBanView(records, board, { scoutedTeamId: A.id });
    expect(view.gameNumber).toBe(1);
    expect(view.side).toBe('blue');
    expect(view.candidates.map((c) => c.champion)).not.toContain('Vi');
    expect(view.candidates[0]!.champion).toBe('Azir');
    expect(view.candidates[0]!.text).toMatch(/^Azir: picked in 6 of 8 games/);
  });
});
