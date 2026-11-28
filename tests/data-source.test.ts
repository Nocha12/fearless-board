import { describe, expect, it } from 'vitest';
import { bestMatch, championList, parseRecordsFile, teamsByGames } from '../src/board/data-source';
import { A, B, game, series } from './helpers/records';

const C = { id: '3', name: 'Gamma' };

describe('data source', () => {
  it('lists teams with their number of valid games, most games first', () => {
    const records = [
      series('s1', [game(1, { won: true }), game(2, { won: false })]),
      { ...series('s2', [game(1, { won: true })]), teams: [A, C], games: [{ ...game(1, { won: true }), red: C }] },
      series('bad', [game(1, { won: true })], false),
    ];
    expect(teamsByGames(records)).toEqual([
      { team: A, games: 3 },
      { team: B, games: 2 },
      { team: C, games: 1 },
    ]);
  });

  it('lists every champion from the position table and the records once, sorted', () => {
    const list = championList([series('s', [game(1, { won: true, picks: ['Zzz New Champion', 'Azir'] })])]);
    expect(list).toContain('Zzz New Champion');
    expect(list.filter((c) => c === 'Azir')).toHaveLength(1);
    expect([...list].sort((a, b) => a.localeCompare(b))).toEqual(list);
  });

  it('rejects a file whose games lack sides or draft actions', () => {
    const g = game(1, { won: true });
    const noRed = JSON.stringify([{ ...series('s', [g]), games: [{ ...g, red: undefined }] }]);
    expect(parseRecordsFile(noRed)).toEqual({ ok: false, error: 'Series 1, game 1 is missing a side or its draft actions.' });
    const noActions = JSON.stringify([{ ...series('s', [g]), games: [{ ...g, actions: 'x' }] }]);
    expect(parseRecordsFile(noActions)).toEqual({ ok: false, error: 'Series 1, game 1 is missing a side or its draft actions.' });
  });

  it('reads a local extract and rejects files that are not series records', () => {
    const good = JSON.stringify([series('s', [game(1, { won: true, picks: ['Azir'] })])]);
    expect(parseRecordsFile(good)).toMatchObject({ ok: true, records: [{ seriesId: 's' }] });
    expect(parseRecordsFile('{"a":1}')).toEqual({ ok: false, error: 'Expected a list of series (lol-drafts.json from npm run ingest).' });
    expect(parseRecordsFile('[{"seriesId":"x"}]')).toEqual({ ok: false, error: 'Series 1 is missing teams or games.' });
    expect(parseRecordsFile('not json')).toEqual({ ok: false, error: 'The file is not JSON.' });
  });

  it('picks the champion Enter should lock in: exact, then prefix, then word start, then anywhere, open ones only', () => {
    const names = ['Anivia', 'Lee Sin', 'Sion', 'Vi', 'Viego', "Kai'Sa", 'Kassadin'];
    const all = () => true;
    expect(bestMatch(names, 'vi', all)).toBe('Vi');
    expect(bestMatch(names, 'vie', all)).toBe('Viego');
    expect(bestMatch(names, 'sin', all)).toBe('Lee Sin');
    expect(bestMatch(names, 'sa', all)).toBe("Kai'Sa");
    expect(bestMatch(names, 'ivi', all)).toBe('Anivia');
    expect(bestMatch(names, 'vi', (c) => c !== 'Vi')).toBe('Viego');
    expect(bestMatch(names, '  ', all)).toBeUndefined();
  });
});
