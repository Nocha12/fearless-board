import type { FearlessMode } from '../draft/series';
import type { GameRecord, SeriesRecord } from '../ingest/parse-feed';
import type { Tendency } from './tendencies';

/** `winRate` is null when there are no games to divide by. */
export interface WinRecord {
  games: number;
  wins: number;
  winRate: number | null;
}

/** What the team picks in the games where the champion was denied, next to the rate when it was open. */
export interface Replacement extends Tendency {
  rateWhenAvailable: number;
  availableGames: number;
}

export interface BanImpact {
  champion: string;
  /** Games where the team picked the champion. */
  picked: WinRecord;
  /** Games where the team could have picked it (their own ban counts as a choice, so it stays here). */
  available: WinRecord;
  /** Games where the opponent banned it or Fearless had it locked. */
  denied: WinRecord;
  deniedByBan: number;
  deniedByLock: number;
  /** denied win rate minus available win rate; null when either side has no games. */
  winRateChange: number | null;
  replacements: Replacement[];
  /** False when either side has fewer games than `minSample`: show the counts, do not draw a conclusion. */
  enoughSample: boolean;
}

export interface BanImpactOptions {
  mode?: FearlessMode;
  minSample?: number;
  /** How many of the team's most picked champions to evaluate. */
  top?: number;
  opponentId?: string;
}

interface TeamGame {
  game: GameRecord;
  won: boolean;
  picks: string[];
  oppBans: Set<string>;
  locked: Set<string>;
}

const winRecord = (games: readonly TeamGame[]): WinRecord => {
  const wins = games.filter((g) => g.won).length;
  return { games: games.length, wins, winRate: games.length ? wins / games.length : null };
};

const teamGames = (records: readonly SeriesRecord[], teamId: string, o: BanImpactOptions): TeamGame[] => {
  const mode = o.mode ?? 'hard';
  const out: TeamGame[] = [];
  for (const series of records) {
    if (!series.valid) continue;
    const locked = new Set<string>();
    for (const game of [...series.games].sort((a, b) => a.gameNumber - b.gameNumber)) {
      const picks = game.actions.filter((a) => a.type === 'pick');
      const mine = picks.filter((a) => a.teamId === teamId).map((a) => a.champion);
      const inGame = game.blue.id === teamId || game.red.id === teamId;
      const opponent = game.blue.id === teamId ? game.red : game.blue;
      if (inGame && (!o.opponentId || opponent.id === o.opponentId)) {
        out.push({
          game,
          won: game.winnerId === teamId,
          picks: mine,
          oppBans: new Set(game.actions.filter((a) => a.type === 'ban' && a.teamId !== teamId).map((a) => a.champion)),
          locked: new Set(locked),
        });
      }
      if (mode === 'hard') for (const p of picks) locked.add(p.champion);
      if (mode === 'soft') for (const c of mine) locked.add(c);
    }
  }
  return out;
};

const countPicks = (games: readonly TeamGame[]): Map<string, { count: number; wins: number }> => {
  const tally = new Map<string, { count: number; wins: number }>();
  for (const g of games) {
    for (const champion of new Set(g.picks)) {
      const t = tally.get(champion) ?? { count: 0, wins: 0 };
      t.count += 1;
      if (g.won) t.wins += 1;
      tally.set(champion, t);
    }
  }
  return tally;
};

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
    const lockedGames = games.filter((g) => g.locked.has(champion));
    const bannedGames = games.filter((g) => !g.locked.has(champion) && g.oppBans.has(champion));
    const deniedGames = [...lockedGames, ...bannedGames];
    const availableGames = games.filter((g) => !deniedGames.includes(g));
    const available = winRecord(availableGames);
    const denied = winRecord(deniedGames);
    const whenAvailable = countPicks(availableGames);
    const replacements = [...countPicks(deniedGames).entries()]
      .filter(([c]) => c !== champion)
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
      picked: winRecord(games.filter((g) => g.picks.includes(champion))),
      available,
      denied,
      deniedByBan: bannedGames.length,
      deniedByLock: lockedGames.length,
      winRateChange: available.winRate === null || denied.winRate === null ? null : denied.winRate - available.winRate,
      replacements,
      enoughSample: available.games >= minSample && denied.games >= minSample,
    };
  });

  return impacts.sort(
    (a, b) =>
      Number(b.enoughSample) - Number(a.enoughSample) ||
      (a.winRateChange ?? 0) - (b.winRateChange ?? 0) ||
      b.picked.games - a.picked.games ||
      a.champion.localeCompare(b.champion),
  );
};

const pct = (rate: number | null): string => `${Math.round((rate ?? 0) * 100)}%`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line for the board. On a small sample it gives the counts and says so, without a percentage. */
export const describeBanImpact = (i: BanImpact): string => {
  if (!i.enoughSample) {
    if (i.denied.games === 0) return `${i.champion} was never banned or locked against this team, so there is nothing to compare.`;
    return (
      `Without ${i.champion}: ${plural(i.denied.wins, 'win')} in ${plural(i.denied.games, 'game')}, ` +
      `against ${plural(i.available.wins, 'win')} in ${i.available.games} with it open. Too few games to call it a trend.`
    );
  }
  const top = i.replacements[0];
  return (
    `Without ${i.champion}: ${pct(i.denied.winRate)} wins (${i.denied.wins} of ${i.denied.games}) ` +
    `vs ${pct(i.available.winRate)} with it open (${i.available.wins} of ${i.available.games}).` +
    (top ? ` Most common replacement: ${top.champion} (${top.count} of ${top.of}).` : '')
  );
};
