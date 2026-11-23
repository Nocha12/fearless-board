import { describe, expect, it } from 'vitest';
import { parseSeriesFeed } from '../src/ingest/parse-feed';

// Hand-written envelopes in the GRID series-events shape. No licensed data in here.
const team = (id: string, name: string, side: string, won: boolean) => ({ id, name, side, won });
const act = (n: number, type: string, teamId: string, name: string) => ({
  id: `draft-action-${n}`,
  sequenceNumber: n,
  type,
  drafter: { id: teamId, type: 'team' },
  draftable: { id: `id-${name}`, type: 'character', name },
});
const fullState = (games: unknown[], valid = true) => ({
  id: 'S1',
  format: 'best-of-3',
  startedAt: '2026-01-10T10:00:00.000Z',
  finished: true,
  valid,
  teams: [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }],
  games,
});
const game = (n: number, blue: string, winner: string, actions: unknown[]) => ({
  id: `g${n}`,
  sequenceNumber: n,
  finished: true,
  teams: [
    team(blue, blue === '1' ? 'Alpha' : 'Beta', 'blue', winner === blue),
    team(blue === '1' ? '2' : '1', blue === '1' ? 'Beta' : 'Alpha', 'red', winner !== blue),
  ],
  draftActions: actions,
});
const envelope = (seq: number, event: object) =>
  JSON.stringify({ id: `e${seq}`, seriesId: 'S1', sequenceNumber: seq, occurredAt: '2026-01-10T10:00:00Z', events: [event] });

describe('parseSeriesFeed', () => {
  it('reads games, sides, winners and draft actions from the last full state', () => {
    const g1 = game(1, '1', '1', [act(1, 'ban', '1', 'Maokai'), act(2, 'ban', '2', 'Skarner'), act(7, 'pick', '1', 'Rumble')]);
    const g2 = game(2, '2', '1', [act(1, 'ban', '2', 'Vi')]);
    const lines = [
      envelope(1, { type: 'series-started-game', includesFullState: true, seriesState: fullState([{ ...g1, draftActions: [] }]) }),
      envelope(2, { type: 'team-banned-character', includesFullState: false, seriesState: { id: 'S1' } }),
      envelope(3, { type: 'series-ended-game', includesFullState: true, seriesState: fullState([g1, g2]) }),
    ];
    const rec = parseSeriesFeed(lines);
    expect(rec).toMatchObject({ seriesId: 'S1', bestOf: 3, startedAt: '2026-01-10T10:00:00.000Z', valid: true });
    expect(rec?.games).toHaveLength(2);
    expect(rec?.games[0]).toEqual({
      gameNumber: 1,
      blue: { id: '1', name: 'Alpha' },
      red: { id: '2', name: 'Beta' },
      winnerId: '1',
      actions: [
        { seq: 1, type: 'ban', teamId: '1', champion: 'Maokai' },
        { seq: 2, type: 'ban', teamId: '2', champion: 'Skarner' },
        { seq: 7, type: 'pick', teamId: '1', champion: 'Rumble' },
      ],
    });
    expect(rec?.games[1]).toMatchObject({ gameNumber: 2, blue: { id: '2' }, winnerId: '1' });
  });

  it('returns null when the feed has no full state', () => {
    expect(parseSeriesFeed([envelope(1, { type: 'x', includesFullState: false, seriesState: { id: 'S1' } })])).toBeNull();
  });

  it('keeps the valid flag so callers can skip invalid series', () => {
    const lines = [envelope(1, { type: 'x', includesFullState: true, seriesState: fullState([], false) })];
    expect(parseSeriesFeed(lines)?.valid).toBe(false);
  });

  it('skips blank lines and games that never finished', () => {
    const unfinished = { ...game(2, '1', '1', []), finished: false };
    const lines = ['', envelope(1, { type: 'x', includesFullState: true, seriesState: fullState([game(1, '1', '2', []), unfinished]) })];
    const rec = parseSeriesFeed(lines);
    expect(rec?.games.map((g) => g.gameNumber)).toEqual([1]);
    expect(rec?.games[0]?.winnerId).toBe('2');
  });
});
