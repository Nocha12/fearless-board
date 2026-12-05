import type { SeriesRecord, TeamMacro } from '../ingest/parse-feed';
import { wilsonInterval, type Interval } from './stats';
import type { WinRecord } from './team-games';

export interface MacroRate {
  count: number;
  of: number;
  rate: number | null;
  range: Interval | null;
}

export interface MacroProfile {
  games: number;
  minSample: number;
  firstBlood: MacroRate;
  firstTower: MacroRate;
  firstVoidGrub: MacroRate;
  durationGames: number;
  averages: {
    durationSec: number | null;
    dragons: number | null;
    voidGrubs: number | null;
    heralds: number | null;
    barons: number | null;
    towers: number | null;
  };
  shortGames: WinRecord;
  longGames: WinRecord;
}

export interface MacroOptions {
  opponentId?: string;
  minSample?: number;
}

const rate = (count: number, of: number): MacroRate => ({
  count, of, rate: of ? count / of : null, range: wilsonInterval(count, of),
});

const wins = (results: readonly boolean[]): WinRecord => {
  const count = results.filter(Boolean).length;
  return { games: results.length, wins: count, winRate: results.length ? count / results.length : null, range: wilsonInterval(count, results.length) };
};

export const teamMacroProfile = (records: readonly SeriesRecord[], teamId: string, options: MacroOptions = {}): MacroProfile => {
  const teams: TeamMacro[] = [];
  const durations: number[] = [];
  const short: boolean[] = [];
  const long: boolean[] = [];
  for (const series of records) {
    if (!series.valid) continue;
    for (const game of series.games) {
      const side = game.blue.id === teamId ? 'blue' : game.red.id === teamId ? 'red' : null;
      if (!side || !game.macro) continue;
      const opponent = side === 'blue' ? game.red : game.blue;
      if (options.opponentId && opponent.id !== options.opponentId) continue;
      teams.push(game.macro[side]);
      const duration = game.macro.durationSec;
      if (duration !== null && Number.isFinite(duration) && duration > 0) {
        durations.push(duration);
        if (game.winnerId === teamId || game.winnerId === opponent.id) {
          (duration < 1800 ? short : long).push(game.winnerId === teamId);
        }
      }
    }
  }
  const average = (values: readonly number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const avg = (key: 'dragons' | 'voidGrubs' | 'heralds' | 'barons' | 'towers') => average(teams.map((team) => team[key]));
  return {
    games: teams.length,
    minSample: options.minSample ?? 5,
    firstBlood: rate(teams.filter((team) => team.firstBlood).length, teams.length),
    firstTower: rate(teams.filter((team) => team.firstTower).length, teams.length),
    firstVoidGrub: rate(teams.filter((team) => team.firstVoidGrub).length, teams.length),
    durationGames: durations.length,
    averages: {
      durationSec: average(durations), dragons: avg('dragons'), voidGrubs: avg('voidGrubs'),
      heralds: avg('heralds'), barons: avg('barons'), towers: avg('towers'),
    },
    shortGames: wins(short),
    longGames: wins(long),
  };
};

export const describeMacroProfile = (profile: MacroProfile, options: { minSample?: number } = {}): string[] => {
  if (!profile.games) return [];
  const minSample = options.minSample ?? profile.minSample;
  const showRate = (count: number, games: number, range: Interval | null): string => {
    if (!games) return 'no games';
    if (games < minSample) return `${count} of ${games} (fewer than ${minSample} games, no rate)`;
    return `${Math.round(count / games * 100)}% (${count} of ${games}, ${Math.round(range!.low * 100)}-${Math.round(range!.high * 100)}%)`;
  };
  const firstRate = (value: MacroRate): string => profile.games < minSample
    ? `${value.count} of ${value.of}`
    : showRate(value.count, value.of, value.range);
  const number = (value: number | null): string => (value ?? 0).toFixed(1).replace(/\.0$/, '');
  const gameCount = (count: number): string => `${count} game${count === 1 ? '' : 's'}`;
  const { averages: a } = profile;
  const seconds = a.durationSec === null ? null : Math.round(a.durationSec);
  const duration = seconds === null ? '' : ` Average game length: ${Math.floor(seconds / 60)} minutes` +
    `${seconds % 60 ? ` ${seconds % 60} seconds` : ''} (${gameCount(profile.durationGames)}).`;
  return [
    `First blood: ${firstRate(profile.firstBlood)}; first tower: ${firstRate(profile.firstTower)}; ` +
      `first void grub: ${firstRate(profile.firstVoidGrub)}` +
      `${profile.games < minSample ? ` (fewer than ${minSample} games, no rate)` : ''}.`,
    `Wins under 30 minutes: ${showRate(profile.shortGames.wins, profile.shortGames.games, profile.shortGames.range)}. ` +
      `Wins at 30 minutes or longer: ${showRate(profile.longGames.wins, profile.longGames.games, profile.longGames.range)}.`,
    `Averages over ${gameCount(profile.games)}: ${number(a.dragons)} dragons, ${number(a.voidGrubs)} void grubs, ` +
      `${number(a.heralds)} heralds, ${number(a.barons)} barons, ${number(a.towers)} towers.${duration}`,
  ];
};