import { mainRoleOf, playsRole, type Role } from '../data/champion-roles';
import { lockedChampions, type FearlessMode, type Series } from '../draft/series';
import type { SeriesRecord } from '../ingest/parse-feed';
import { intervalsOverlap } from './stats';
import { countPicks, splitByChampion, teamGames, winRecord, type WinRecord } from './team-games';

/** One champion worth considering as a ban against the scouted team in the next game. */
export interface BanCandidate {
  champion: string;
  /** Main position from the hand-written table; null when the champion is not in it. */
  role: Role | null;
  /** Past games where the champion was open to the team (not banned by the opponent, not Fearless-locked). */
  openGames: number;
  /** Share of those open games in which the team picked it. */
  pickRate: number;
  /** The team's record in the games where it picked the champion. */
  picked: WinRecord;
  /** The team's record with the champion open, and with it banned by the opponent. */
  available: WinRecord;
  banned: WinRecord;
  /** banned win rate minus available win rate; null when either side has no games. */
  banChange: number | null;
  /** True when the 95% ranges of the banned and open win rates do not overlap. */
  banClear: boolean;
  /**
   * Champions the team has picked that can play this position according to the position table
   * (flex picks count in each of their positions), and which of them are still open right now.
   */
  roleOpen: { role: Role; open: string[]; total: number } | null;
  /**
   * pickRate times the low end of the 95% range of the win rate when picked. A champion the team
   * takes often and wins with scores high; a few lucky games do not, because the low end stays low.
   * It is an ordering aid, not a probability.
   */
  score: number;
  /** False when the champion was open or picked in fewer than `minSample` games. */
  enoughSample: boolean;
}

export interface NextBanOptions {
  /** Champions the team cannot pick in the next game: Fearless locks, plus bans already made in this draft. */
  locked: readonly string[];
  /**
   * Fearless mode the past series were played under, used to work out what was open in each past
   * game. Match records do not carry it; the default is hard, which is what the hackathon data follows.
   */
  historyMode?: FearlessMode;
  minSample?: number;
  top?: number;
  opponentId?: string;
}

/**
 * Ranks the champions still open to a team by how much the team leans on them, from its past games.
 * Champions in `locked` are left out: banning them would waste a ban.
 */
export const nextBanCandidates = (records: readonly SeriesRecord[], teamId: string, options: NextBanOptions): BanCandidate[] => {
  const minSample = options.minSample ?? 5;
  const locked = new Set(options.locked);
  const games = teamGames(records, teamId, { mode: options.historyMode ?? 'hard', opponentId: options.opponentId });
  const played = [...countPicks(games).keys()].sort((a, b) => a.localeCompare(b));

  const candidates = played
    .filter((champion) => !locked.has(champion))
    .map((champion): BanCandidate => {
      const split = splitByChampion(games, champion);
      const picked = winRecord(games.filter((g) => g.picks.includes(champion)));
      const available = winRecord(split.available);
      const banned = winRecord(split.banned);
      const pickRate = available.games ? picked.games / available.games : 0;
      const role = mainRoleOf(champion);
      const pool = role ? played.filter((c) => playsRole(c, role)) : [];
      return {
        champion,
        role,
        openGames: available.games,
        pickRate,
        picked,
        available,
        banned,
        banChange: available.winRate === null || banned.winRate === null ? null : banned.winRate - available.winRate,
        banClear: !intervalsOverlap(banned.range, available.range),
        roleOpen: role ? { role, open: pool.filter((c) => !locked.has(c)), total: pool.length } : null,
        score: pickRate * (picked.range?.low ?? 0),
        enoughSample: available.games >= minSample && picked.games >= minSample,
      };
    })
    .sort(
      (a, b) =>
        Number(b.enoughSample) - Number(a.enoughSample) ||
        b.score - a.score ||
        b.picked.games - a.picked.games ||
        a.champion.localeCompare(b.champion),
    );
  return options.top === undefined ? candidates : candidates.slice(0, options.top);
};

/**
 * Same ranking for a series being played on the board: the locks come from the series and its
 * Fearless mode. Past series are still read with `historyMode`, whatever the mode of this series.
 * `team` is the scouted team's name in the series, `teamId` its id in the match records.
 */
export const nextBansForSeries = (
  records: readonly SeriesRecord[],
  series: Series,
  scouted: { team: string; teamId: string },
  options: Omit<NextBanOptions, 'locked'> = {},
): BanCandidate[] => {
  if (series.winner) throw new Error('series already decided');
  return nextBanCandidates(records, scouted.teamId, {
    ...options,
    locked: lockedChampions(series, scouted.team),
  });
};

const pct = (rate: number): string => `${Math.round(rate * 100)}%`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line for the board. On a small sample it gives the counts and says so, without a percentage. */
export const describeBanCandidate = (c: BanCandidate): string => {
  const pool = c.roleOpen
    ? ` ${c.roleOpen.open.length} of ${c.roleOpen.total} ${c.roleOpen.total === 1 ? 'champion' : 'champions'} this team has picked ` +
      `that can play ${c.roleOpen.role} ${c.roleOpen.open.length === 1 ? 'is' : 'are'} still open.`
    : '';
  const head = `${c.champion}: picked in ${c.picked.games} of ${plural(c.openGames, 'game')} where it was open`;
  const record = `won ${c.picked.wins} of ${c.picked.games} with it`;
  if (!c.enoughSample) return `${head}, ${record}. Too few games to rank with confidence.${pool}`;
  return (
    `${head} (${pct(c.pickRate)}), ${record} ` +
    `(likely range ${Math.round((c.picked.range?.low ?? 0) * 100)}-${pct(c.picked.range?.high ?? 1)}).${pool}`
  );
};
