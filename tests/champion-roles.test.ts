import { describe, expect, it } from 'vitest';
import { CHAMPION_ROLES, ROLE_NAMES, mainRoleOf, playsRole, rolesOf } from '../src/data/champion-roles';
import { generateDemoSeries } from '../src/demo/generate';

describe('champion roles', () => {
  it('gives the main position first and other positions after it', () => {
    expect(mainRoleOf('Azir')).toBe('mid');
    expect(mainRoleOf('Jinx')).toBe('bot');
    expect(rolesOf('Taliyah')).toEqual(['mid', 'jungle']);
    expect(playsRole('Taliyah', 'jungle')).toBe(true);
    expect(playsRole('Azir', 'jungle')).toBe(false);
    expect(mainRoleOf('Zyra')).toBe('jungle');
    expect(mainRoleOf("Vel'Koz")).toBe('support');
    expect(mainRoleOf('Heimerdinger')).not.toBeNull();
  });

  it('answers "unknown" for a champion that is not in the table instead of guessing', () => {
    expect(rolesOf('Not A Champion')).toEqual([]);
    expect(mainRoleOf('Not A Champion')).toBeNull();
    expect(playsRole('Not A Champion', 'mid')).toBe(false);
  });

  it('lists only real positions, at least one per champion, with no position repeated', () => {
    for (const [champion, roles] of Object.entries(CHAMPION_ROLES)) {
      expect(roles.length, champion).toBeGreaterThan(0);
      expect(new Set(roles).size, champion).toBe(roles.length);
      for (const r of roles) expect(ROLE_NAMES, champion).toContain(r);
    }
  });

  it('covers every champion in the example data', () => {
    const champions = new Set(generateDemoSeries().flatMap((s) => s.games.flatMap((g) => g.actions.map((a) => a.champion))));
    expect([...champions].filter((c) => mainRoleOf(c) === null)).toEqual([]);
  });
});
