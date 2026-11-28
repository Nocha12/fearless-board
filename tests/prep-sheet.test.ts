import { describe, expect, it } from 'vitest';
import { createBoard, finishGame, pick, type Board } from '../src/board/board';
import { prepSheet } from '../src/board/prep-sheet';
import { A, B, game, series } from './helpers/records';

const draftAll = (board: Board, champions: (string | null)[]): Board =>
  champions.reduce<Board>((b, champion) => {
    const result = pick(b, champion);
    if (!result.ok) throw new Error(`rejected ${champion}: ${result.reason}`);
    return result.board;
  }, board);

const GAME_ONE = [
  'Ashe', 'Vi', 'Azir', 'Yone', 'Rell', 'Lulu',
  'Ahri', 'Gnar', 'Sejuani', 'Jinx', 'Nami', 'Corki',
  'Kalista', 'Maokai', 'Poppy', 'Ornn',
  'Rakan', 'Xayah', 'Varus', 'Viego',
];

describe('prepSheet', () => {
  it('combines the next game, locks, ban candidates, pools and habits', () => {
    // One Alpha win: Ahri, Azir, Orianna and Vi were each picked once.
    // Game 1 locks all ten picks in hard Fearless; only Ahri overlaps the history.
    const records = [series('history', [game(1, { won: true, picks: ['Ahri', 'Azir', 'Orianna', 'Vi'] })])];
    const first = draftAll(createBoard({ teamA: A, teamB: B, bestOf: 3, mode: 'hard' }, { blueTeamId: A.id }), GAME_ONE);
    const board = finishGame(first, { winnerId: A.id, nextBlueTeamId: B.id });

    expect(prepSheet(records, board, A.id)).toBe([
      'FEARLESS BOARD PREP SHEET',
      'Alpha vs Beta · Best of 3 · Hard Fearless',
      'Score: 1-0 · Next: game 2, Alpha on red side',
      'Locked for Alpha (10): Ahri, Corki, Gnar, Jinx, Nami, Rakan, Sejuani, Varus, Viego, Xayah',
      'Ban candidates against Alpha:',
      '1. Azir: picked in 1 of 1 game where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. No past games in game 2 on red side where it was still there. 2 of 3 champions this team has picked that can play mid are still open.',
      '2. Orianna: picked in 1 of 1 game where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. No past games in game 2 on red side where it was still there. 2 of 3 champions this team has picked that can play mid are still open.',
      '3. Vi: picked in 1 of 1 game where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. No past games in game 2 on red side where it was still there. 1 of 1 champion this team has picked that can play jungle is still open.',
      'Positions left for Alpha: top 0/0, jungle 1/1, mid 2/3, bot 0/0, support 0/0',
      'Their habits:',
      'Ahri: picked in 1 of 1 games, won 1 of them. Too few games for a rate.',
      'Azir: picked in 1 of 1 games, won 1 of them. Too few games for a rate.',
      'Orianna: picked in 1 of 1 games, won 1 of them. Too few games for a rate.',
      'Every rate is out of the games shown next to it; ranges are 95% Wilson intervals.',
    ].join('\n'));
  });

  it('shows the series result and final soft locks without a ban section', () => {
    // Beta won and picked Gnar, Sejuani, Corki, Rakan and Viego in the final game.
    // Its one past game had Gnar and Vi, so only Vi remains in its position pool.
    const records = [series('history', [game(1, { won: false, oppPicks: ['Gnar', 'Vi'] })])];
    const first = draftAll(createBoard({ teamA: A, teamB: B, bestOf: 1, mode: 'soft' }, { blueTeamId: A.id }), GAME_ONE);
    const board = finishGame(first, { winnerId: B.id, nextBlueTeamId: A.id });

    expect(prepSheet(records, board, B.id)).toBe([
      'FEARLESS BOARD PREP SHEET',
      'Alpha vs Beta · Best of 1 · Soft Fearless',
      'Series over · Beta won 1-0',
      'Locked for Beta (5): Corki, Gnar, Rakan, Sejuani, Viego',
      'Positions left for Beta: top 0/1, jungle 1/1, mid 0/0, bot 0/0, support 0/0',
      'Their habits:',
      'Gnar: picked in 1 of 1 games, won 1 of them. Too few games for a rate.',
      'Vi: picked in 1 of 1 games, won 1 of them. Too few games for a rate.',
      'Every rate is out of the games shown next to it; ranges are 95% Wilson intervals.',
    ].join('\n'));
  });

  it('limits candidates and habits and excludes a ban already made in a standard draft', () => {
    // Two blue-side Alpha wins: each of the seven picks appears once. Vi is banned now,
    // leaving six candidates; ties rank alphabetically and only five are shown.
    const records = [
      series('1', [game(1, { won: true, picks: ['Aatrox', 'Ahri', 'Azir', 'Camille'] })]),
      series('2', [game(1, { won: true, picks: ['Gnar', 'Jinx', 'Vi'] })]),
    ];
    const board = draftAll(createBoard({ teamA: A, teamB: B, bestOf: 5, mode: 'none' }, { blueTeamId: A.id }), ['Vi']);

    expect(prepSheet(records, board, A.id)).toBe([
      'FEARLESS BOARD PREP SHEET',
      'Alpha vs Beta · Best of 5 · Standard draft',
      'Score: 0-0 · Next: game 1, Alpha on blue side',
      'Locked for Alpha: none',
      'Ban candidates against Alpha:',
      '1. Aatrox: picked in 1 of 2 games where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. In game 1 on blue side: picked in 1 of 2. 3 of 3 champions this team has picked that can play top are still open.',
      '2. Ahri: picked in 1 of 2 games where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. In game 1 on blue side: picked in 1 of 2. 2 of 2 champions this team has picked that can play mid are still open.',
      '3. Azir: picked in 1 of 2 games where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. In game 1 on blue side: picked in 1 of 2. 2 of 2 champions this team has picked that can play mid are still open.',
      '4. Camille: picked in 1 of 2 games where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. In game 1 on blue side: picked in 1 of 2. 3 of 3 champions this team has picked that can play top are still open.',
      '5. Gnar: picked in 1 of 2 games where it was still there on their turn, won 1 of 1 with it. Too few games to rank with confidence. In game 1 on blue side: picked in 1 of 2. 3 of 3 champions this team has picked that can play top are still open.',
      'Positions left for Alpha: top 3/3, jungle 1/1, mid 2/2, bot 1/1, support 0/0',
      'Their habits:',
      'Aatrox: picked in 1 of 2 games, won 1 of them. Too few games for a rate.',
      'Ahri: picked in 1 of 2 games, won 1 of them. Too few games for a rate.',
      'Azir: picked in 1 of 2 games, won 1 of them. Too few games for a rate.',
      'Every rate is out of the games shown next to it; ranges are 95% Wilson intervals.',
    ].join('\n'));
  });

  it('handles no history and keeps picks unlocked in a standard series', () => {
    // Beta won game 1, but standard draft has no Fearless locks.
    const first = draftAll(createBoard({ teamA: A, teamB: B, bestOf: 3, mode: 'none' }, { blueTeamId: A.id }), GAME_ONE);
    const board = finishGame(first, { winnerId: B.id, nextBlueTeamId: A.id });

    expect(prepSheet([], board, A.id)).toBe([
      'FEARLESS BOARD PREP SHEET',
      'Alpha vs Beta · Best of 3 · Standard draft',
      'Score: 0-1 · Next: game 2, Alpha on blue side',
      'Locked for Alpha: none',
      'Ban candidates against Alpha:',
      'Positions left for Alpha: top 0/0, jungle 0/0, mid 0/0, bot 0/0, support 0/0',
      'Their habits:',
      'Every rate is out of the games shown next to it; ranges are 95% Wilson intervals.',
    ].join('\n'));
  });
});