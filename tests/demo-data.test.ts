import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_TEAMS, generateDemoSeries } from '../src/demo/generate';
import { DRAFT_SEQUENCE } from '../src/draft/sequence';
import { banImpact } from '../src/scouting/ban-impact';
import { setShiftSummary } from '../src/scouting/set-shifts';
import { teamDraftProfile } from '../src/scouting/tendencies';

describe('generateDemoSeries', () => {
  const data = generateDemoSeries();
  const games = data.flatMap((s) => s.games);

  it('is deterministic for a seed', () => {
    expect(generateDemoSeries()).toEqual(data);
    expect(generateDemoSeries(7)).toEqual(generateDemoSeries(7));
    expect(generateDemoSeries(7)).not.toEqual(data);
    expect(generateDemoSeries(7)[0]!.games[0]!.macro).not.toEqual(data[0]!.games[0]!.macro);
  });

  it('provides synthetic macro stats for every game', () => {
    for (const game of games) {
      expect(game).toHaveProperty('macro', expect.objectContaining({
        durationSec: expect.any(Number),
        blue: expect.objectContaining({ firstBlood: expect.any(Boolean), dragons: expect.any(Number) }),
        red: expect.objectContaining({ firstBlood: expect.any(Boolean), dragons: expect.any(Number) }),
      }));
    }
  });

  it('does not award first objectives to both teams and gives first Void Grub to a team with grubs', () => {
    for (const game of [0, 7, 2026, 99].flatMap((seed) => generateDemoSeries(seed).flatMap((s) => s.games))) {
      const { blue, red } = game.macro;
      for (const first of ['firstBlood', 'firstTower', 'firstVoidGrub'] as const) {
        const blueFirst = blue[first];
        const redFirst = red[first];
        expect(typeof blueFirst).toBe('boolean');
        expect(typeof redFirst).toBe('boolean');
        expect(blueFirst && redFirst).toBe(false);
        if (first === 'firstVoidGrub') {
          if (blueFirst) expect(blue.voidGrubs).toBeGreaterThan(0);
          if (redFirst) expect(red.voidGrubs).toBeGreaterThan(0);
        }
      }
    }
  });

  it('keeps macro stats internally consistent and within game limits', () => {
    for (const game of [0, 7, 2026, 99].flatMap((seed) => generateDemoSeries(seed).flatMap((s) => s.games))) {
      const { durationSec, blue, red } = game.macro;
      expect(Number.isInteger(durationSec)).toBe(true);
      expect(durationSec).toBeGreaterThanOrEqual(1500);
      expect(durationSec).toBeLessThanOrEqual(2400);
      for (const first of ['firstBlood', 'firstTower', 'firstVoidGrub'] as const) {
        expect(typeof blue[first]).toBe('boolean');
        expect(typeof red[first]).toBe('boolean');
        expect(blue[first]).not.toBe(red[first]);
      }
      for (const team of [blue, red]) {
        for (const stat of ['dragons', 'voidGrubs', 'heralds', 'barons', 'towers'] as const) {
          expect(Number.isInteger(team[stat])).toBe(true);
          expect(team[stat]).toBeGreaterThanOrEqual(0);
        }
        expect(team.dragons).toBeLessThanOrEqual(4);
        expect(team.towers).toBeLessThanOrEqual(11);
        if (team.firstTower) expect(team.towers).toBeGreaterThan(0);
        if (team.firstVoidGrub) expect(team.voidGrubs).toBeGreaterThan(0);
      }
      expect(blue.dragons + red.dragons).toBeLessThanOrEqual(durationSec < 1860 ? 4 : 5);
      expect(blue.voidGrubs + red.voidGrubs).toBeGreaterThanOrEqual(1);
      expect(blue.voidGrubs + red.voidGrubs).toBeLessThanOrEqual(6);
      expect(blue.heralds + red.heralds).toBe(1);
      expect(blue.barons + red.barons).toBeLessThanOrEqual(durationSec < 1620 ? 1 : 2);
      expect((game.winnerId === game.blue.id ? blue : red).towers).toBeGreaterThanOrEqual(5);
    }
  });

  it('gives each team its own macro style over many games on either side', () => {
    const allGames = [0, 7, 2026, 99].flatMap((seed) => generateDemoSeries(seed).flatMap((s) => s.games));
    const average = (id: string, stat: 'dragons' | 'voidGrubs' | 'towers'): number => {
      const played = allGames.filter((g) => g.blue.id === id || g.red.id === id);
      expect(played.some((g) => g.blue.id === id)).toBe(true);
      expect(played.some((g) => g.red.id === id)).toBe(true);
      return played.reduce((sum, g) => sum + (g.blue.id === id ? g.macro.blue : g.macro.red)[stat], 0) / played.length;
    };
    // The four invented styles should stand out by at least these per-game margins.
    for (const [leader, stat, margin] of [
      ['demo-1', 'dragons', 0.8],
      ['demo-2', 'voidGrubs', 0.7],
      ['demo-4', 'towers', 1],
    ] as const) {
      for (const other of DEMO_TEAMS.filter((team) => team.id !== leader)) {
        expect(average(leader, stat)).toBeGreaterThan(average(other.id, stat) + margin);
      }
    }
    const firstRate = (id: string, stat: 'firstBlood' | 'firstTower' | 'firstVoidGrub'): number => {
      const played = allGames.filter((g) => g.blue.id === id || g.red.id === id);
      return played.filter((g) => (g.blue.id === id ? g.macro.blue : g.macro.red)[stat]).length / played.length;
    };
    for (const [leader, stat] of [
      ['demo-2', 'firstVoidGrub'],
      ['demo-3', 'firstBlood'],
      ['demo-4', 'firstTower'],
    ] as const) {
      for (const other of DEMO_TEAMS.filter((team) => team.id !== leader)) {
        expect(firstRate(leader, stat)).toBeGreaterThan(firstRate(other.id, stat) + 0.1);
      }
    }
  });

  it('uses only the made-up teams and marks every series as demo', () => {
    const ids = DEMO_TEAMS.map((t) => t.id);
    expect(DEMO_TEAMS.every((t) => t.id.startsWith('demo-'))).toBe(true);
    for (const s of data) {
      expect(s.seriesId).toMatch(/^demo-\d{3}$/);
      expect(s.valid).toBe(true);
      expect(s.teams.every((t) => ids.includes(t.id))).toBe(true);
    }
  });

  it('gives every game a full tournament draft with no repeated champion', () => {
    for (const g of games) {
      expect(g.actions).toHaveLength(20);
      expect(g.actions.map((a) => a.type)).toEqual(DRAFT_SEQUENCE.map((s) => s.type));
      expect(g.actions.map((a) => (a.teamId === g.blue.id ? 'blue' : 'red'))).toEqual(DRAFT_SEQUENCE.map((s) => s.side));
      expect(new Set(g.actions.map((a) => a.champion)).size).toBe(20);
    }
  });

  it('follows hard Fearless: no champion is picked twice in a series, and locked champions are not banned', () => {
    for (const s of data) {
      const locked = new Set<string>();
      for (const g of s.games) {
        for (const a of g.actions) expect(locked.has(a.champion)).toBe(false);
        for (const a of g.actions) if (a.type === 'pick') locked.add(a.champion);
      }
    }
  });

  it('ends each series when one team has enough wins', () => {
    for (const s of data) {
      const needed = Math.ceil(s.bestOf / 2);
      const wins = s.teams.map((t) => s.games.filter((g) => g.winnerId === t.id).length);
      expect(Math.max(...wins)).toBe(needed);
      expect(Math.min(...wins)).toBeLessThan(needed);
      expect(s.games.map((g) => g.gameNumber)).toEqual(s.games.map((_, i) => i + 1));
      const last = s.games.at(-1)!;
      expect(s.games.filter((g) => g.winnerId === last.winnerId)).toHaveLength(needed);
    }
  });

  it('has enough games for every team to show ban impact and late-series shifts without the small-sample caveat', () => {
    for (const team of DEMO_TEAMS) {
      expect(banImpact(data, team.id).some((i) => i.enoughSample)).toBe(true);
      expect(setShiftSummary(teamDraftProfile(data, team.id)).enoughSample).toBe(true);
    }
  });

  it('matches the committed example file', () => {
    const file = JSON.parse(readFileSync(new URL('../data/demo/demo-series.json', import.meta.url), 'utf8'));
    expect(file).toEqual(data);
  });
});
