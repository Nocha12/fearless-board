import { describe, expect, it } from 'vitest';
import { applyAction, newGameDraft, type GameDraft } from '../src/draft/game';
import { lockedChampions, newSeries, recordGame, remainingPool, startNextGame } from '../src/draft/series';

// Fills a full draft: bans are throwaway names, picks come from the two lists in slot order.
const draftWith = (bluePicks: string[], redPicks: string[], tag: string, locked: string[] = []): GameDraft => {
  let d = newGameDraft(locked);
  const b = [...bluePicks];
  const r = [...redPicks];
  let ban = 0;
  while (d.actions.length < 20) {
    const step = d.actions.length;
    const isBan = step < 6 || (step >= 12 && step < 16);
    const side = [6, 9, 10, 17, 18].includes(step) ? 'blue' : 'red';
    const champ = isBan ? `${tag}-ban${ban++}` : side === 'blue' ? b.shift()! : r.shift()!;
    const res = applyAction(d, champ);
    if (!res.ok) throw new Error(`${res.reason} ${champ}`);
    d = res.draft;
  }
  return d;
};

const g1Blue = ['Rumble', 'Vi', 'Corki', 'Ezreal', 'Rell'];
const g1Red = ['Gnar', 'Sejuani', 'Azir', 'Varus', 'Rakan'];

describe('Fearless series', () => {
  it('locks nothing in game 1', () => {
    const s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    expect(lockedChampions(s, 'C9')).toEqual([]);
  });

  it('hard Fearless: every champion picked earlier is locked for both teams', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    const locked = lockedChampions(s, 'OPP');
    expect(locked).toHaveLength(10);
    expect(locked).toEqual(expect.arrayContaining([...g1Blue, ...g1Red]));
    expect(lockedChampions(s, 'C9')).toEqual(locked);
  });

  it('soft Fearless: a team is locked only out of its own earlier picks', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 3, mode: 'soft' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'OPP' });
    expect(lockedChampions(s, 'C9').sort()).toEqual([...g1Blue].sort());
    expect(lockedChampions(s, 'OPP').sort()).toEqual([...g1Red].sort());
  });

  it('standard draft locks nothing', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 3, mode: 'none' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'OPP' });
    expect(lockedChampions(s, 'C9')).toEqual([]);
  });

  it('bans do not carry over to later games', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    expect(lockedChampions(s, 'C9')).not.toContain('g1-ban0');
  });

  it('starts the next game with the locks already applied', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    const next = startNextGame(s);
    expect(next.gameNumber).toBe(2);
    expect(applyAction(next.draft, 'Azir')).toMatchObject({ ok: false, reason: 'fearless-locked' });
  });

  it('refuses to record an unfinished draft or a game after the series is decided', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 3, mode: 'hard' });
    expect(() => recordGame(s, { blueTeam: 'C9', draft: newGameDraft(), winner: 'C9' })).toThrow(/incomplete/);
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    const g2 = draftWith(['A1', 'A2', 'A3', 'A4', 'A5'], ['B1', 'B2', 'B3', 'B4', 'B5'], 'g2', lockedChampions(s, 'C9'));
    s = recordGame(s, { blueTeam: 'OPP', draft: g2, winner: 'C9' });
    expect(s.winner).toBe('C9');
    expect(() => startNextGame(s)).toThrow(/decided/);
  });

  it('refuses a recorded draft that uses a locked champion', () => {
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    const cheating = draftWith(g1Blue, ['B1', 'B2', 'B3', 'B4', 'B5'], 'g2');
    expect(() => recordGame(s, { blueTeam: 'C9', draft: cheating, winner: 'C9' })).toThrow(/locked/);
  });

  it('shows how each role pool shrinks as the series goes on', () => {
    const pool = {
      top: ['Rumble', 'Gnar', 'Ambessa'],
      jungle: ['Vi', 'Sejuani'],
      mid: ['Corki', 'Azir', 'Aurora'],
      bot: ['Ezreal', 'Varus'],
      support: ['Rell', 'Rakan', 'Alistar'],
    };
    let s = newSeries({ teamA: 'C9', teamB: 'OPP', bestOf: 5, mode: 'hard' });
    s = recordGame(s, { blueTeam: 'C9', draft: draftWith(g1Blue, g1Red, 'g1'), winner: 'C9' });
    expect(remainingPool(s, 'C9', pool)).toEqual({
      top: { left: ['Ambessa'], total: 3 },
      jungle: { left: [], total: 2 },
      mid: { left: ['Aurora'], total: 3 },
      bot: { left: [], total: 2 },
      support: { left: ['Alistar'], total: 3 },
    });
  });
});
