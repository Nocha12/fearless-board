import { mainRoleOf, playsRole, type Role } from '../data/champion-roles';
import type { FearlessMode } from '../draft/series';
import type { SeriesRecord } from '../ingest/parse-feed';
import { intervalsOverlap } from './stats';
import { countPicks, splitByChampion, teamGames, winRecord, type WinRecord } from './team-games';
import type { Tendency } from './tendencies';

export type { WinRecord } from './team-games';

/** What the team picks in the games where the champion was denied, next to the rate when it was open. */
export interface Replacement extends Tendency {
  rateWhenAvailable: number;
  availableGames: number;
}

export interface BanImpact {
  champion: string;
  /** Main position from the hand-written table; null when the champion is not in it. */
  role: Role | null;
  /** Games where the team picked the champion. */
  picked: WinRecord;
  /** Games where the team could have picked it (their own ban counts as a choice, so it stays here). */
  available: WinRecord;
  /**
   * Open games from game 2 on, the baseline for `locked`: a lock cannot exist in game 1. It is closer
   * than all open games but still not like for like, since locks pile up in games 3-5 of long series.
   */
  availableLate: WinRecord;
  /** Games where the opponent banned it while it was not locked. */
  banned: WinRecord;
  /** Games where Fearless had it locked. */
  locked: WinRecord;
  /** Banned and locked games together. */
  denied: WinRecord;
  deniedByBan: number;
  deniedByLock: number;
  /** banned win rate minus available win rate; null when either side has no games. */
  banChange: number | null;
  /** locked win rate minus availableLate win rate; null when either side has no games. */
  lockChange: number | null;
  /**
   * True when the 95% ranges of the banned and open win rates do not overlap, in either direction.
   * Strict for one comparison; nothing is corrected for looking at many champions at once.
   */
  banClear: boolean;
  lockClear: boolean;
  /**
   * Picks in the denied games, ordered by how much their share grew against the open games.
   * Same position only, unless the position is unknown or `anyRole` is set.
   */
  replacements: Replacement[];
  /** False when the banned or the open side has fewer games than `minSample`: show the counts, do not draw a conclusion. */
  enoughSample: boolean;
  /** Same check for the locked comparison. */
  enoughLockSample: boolean;
}

export interface BanImpactOptions {
  mode?: FearlessMode;
  minSample?: number;
  /** How many of the team's most picked champions to evaluate. */
  top?: number;
  opponentId?: string;
  /** List replacements from every position instead of only the champion's own. */
  anyRole?: boolean;
}

const change = (a: WinRecord, b: WinRecord): number | null =>
  a.winRate === null || b.winRate === null ? null : a.winRate - b.winRate;

/**
 * For each of the team's most picked champions: how the team does when it is banned or
 * Fearless-locked, and what it picks instead. Every rate comes with its sample size.
 */
export const banImpact = (records: readonly SeriesRecord[], teamId: string, options: BanImpactOptions = {}): BanImpact[] => {
  const minSample = options.minSample ?? 5;
  const games = teamGames(records, teamId, options);
  const candidates = [...countPicks(games).entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, options.top ?? 10)
    .map(([champion]) => champion);

  const impacts = candidates.map((champion): BanImpact => {
    const split = splitByChampion(games, champion);
    const deniedGames = [...split.locked, ...split.banned];
    const availableGames = split.available;
    const available = winRecord(availableGames);
    const availableLate = winRecord(availableGames.filter((g) => g.game.gameNumber >= 2));
    const banned = winRecord(split.banned);
    const locked = winRecord(split.locked);
    const role = mainRoleOf(champion);
    const whenAvailable = countPicks(availableGames);
    const replacements = [...countPicks(deniedGames).entries()]
      .filter(([c]) => c !== champion && (options.anyRole || role === null || playsRole(c, role)))
      .map(([c, t]): Replacement => ({
        champion: c,
        count: t.count,
        of: deniedGames.length,
        rate: t.count / deniedGames.length,
        wins: t.wins,
        rateWhenAvailable: availableGames.length ? (whenAvailable.get(c)?.count ?? 0) / availableGames.length : 0,
        availableGames: availableGames.length,
      }))
      .sort(
        (a, b) =>
          b.rate - b.rateWhenAvailable - (a.rate - a.rateWhenAvailable) ||
          b.count - a.count ||
          a.champion.localeCompare(b.champion),
      );
    return {
      champion,
      role,
      picked: winRecord(games.filter((g) => g.picks.includes(champion))),
      available,
      availableLate,
      banned,
      locked,
      denied: winRecord(deniedGames),
      deniedByBan: banned.games,
      deniedByLock: locked.games,
      banChange: change(banned, available),
      lockChange: change(locked, availableLate),
      banClear: !intervalsOverlap(banned.range, available.range),
      lockClear: !intervalsOverlap(locked.range, availableLate.range),
      replacements,
      enoughSample: available.games >= minSample && banned.games >= minSample,
      enoughLockSample: availableLate.games >= minSample && locked.games >= minSample,
    };
  });

  // Enough games first, then drops that are outside the error range, then the biggest drop.
  // A champion that was never banned has no drop to rank and goes last in its group.
  const clearDrop = (i: BanImpact): number => Number(i.banClear && (i.banChange ?? 0) < 0);
  return impacts.sort(
    (a, b) =>
      Number(b.enoughSample) - Number(a.enoughSample) ||
      clearDrop(b) - clearDrop(a) ||
      Number(a.banChange === null) - Number(b.banChange === null) ||
      (a.banChange ?? 0) - (b.banChange ?? 0) ||
      b.picked.games - a.picked.games ||
      a.champion.localeCompare(b.champion),
  );
};

const pct = (rate: number | null): string => `${Math.round((rate ?? 0) * 100)}%`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const withRange = (r: WinRecord): string =>
  `${r.wins} of ${r.games}, likely range ${Math.round((r.range?.low ?? 0) * 100)}-${pct(r.range?.high ?? 1)}`;
const verdict = (clear: boolean): string =>
  clear ? 'The ranges do not overlap.' : 'The ranges overlap, so the gap may be chance.';

/** One line for the board on opponent bans. On a small sample it gives the counts and says so, without a percentage. */
export const describeBanImpact = (i: BanImpact): string => {
  if (i.banned.games === 0) return `${i.champion} was never banned against this team, so there is no ban effect to show.`;
  if (!i.enoughSample) {
    return (
      `With ${i.champion} banned: ${plural(i.banned.wins, 'win')} in ${plural(i.banned.games, 'game')}, ` +
      `against ${plural(i.available.wins, 'win')} in ${i.available.games} with it open. Too few games to call it a trend.`
    );
  }
  const top = [...i.replacements].sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion))[0];
  return (
    `With ${i.champion} banned: ${pct(i.banned.winRate)} wins (${withRange(i.banned)}) ` +
    `vs ${pct(i.available.winRate)} with it open (${withRange(i.available)}). ${verdict(i.banClear)}` +
    (top ? ` Most common ${i.role ? `${i.role} ` : ''}replacement: ${top.champion} (${top.count} of ${plural(top.of, 'game')} without ${i.champion}).` : '')
  );
};

/**
 * One line on Fearless locks, kept apart from bans: locked games are all game 2 or later,
 * so they are compared with open games from game 2 on (game 1 left out). Null when the champion was never locked.
 */
export const describeLockImpact = (i: BanImpact): string | null => {
  if (i.locked.games === 0) return null;
  if (!i.enoughLockSample) {
    return (
      `With ${i.champion} locked by Fearless: ${plural(i.locked.wins, 'win')} in ${plural(i.locked.games, 'game')}, ` +
      `against ${plural(i.availableLate.wins, 'win')} in ${i.availableLate.games} with it open from game 2 on. Too few games to call it a trend.`
    );
  }
  return (
    `With ${i.champion} locked by Fearless: ${pct(i.locked.winRate)} wins (${withRange(i.locked)}) ` +
    `vs ${pct(i.availableLate.winRate)} with it open from game 2 on (${withRange(i.availableLate)}). ${verdict(i.lockClear)}`
  );
};
