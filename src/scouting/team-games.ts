import type { FearlessMode } from '../draft/series';
import type { GameRecord, SeriesRecord } from '../ingest/parse-feed';
import { wilsonInterval, type Interval } from './stats';

/** `winRate` and `range` (95% Wilson interval) are null when there are no games to divide by. */
export interface WinRecord {
  games: number;
  wins: number;
  winRate: number | null;
  range: Interval | null;
}

/** One game seen from the scouted team, with what was closed to it before its first pick. */
export interface TeamGame {
  game: GameRecord;
  won: boolean;
  picks: string[];
  oppBans: Set<string>;
  /** Champions Fearless had locked for this team when the game started. */
  locked: Set<string>;
}

export interface TeamGameOptions {
  mode?: FearlessMode;
  opponentId?: string;
}

export const winRecord = (games: readonly TeamGame[]): WinRecord => {
  const wins = games.filter((g) => g.won).length;
  return { games: games.length, wins, winRate: games.length ? wins / games.length : null, range: wilsonInterval(wins, games.length) };
};

export const teamGames = (records: readonly SeriesRecord[], teamId: string, o: TeamGameOptions = {}): TeamGame[] => {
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

export const countPicks = (games: readonly TeamGame[]): Map<string, { count: number; wins: number }> => {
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

/** Splits the team's games by how one champion stood at the start of each game. */
export const splitByChampion = (games: readonly TeamGame[], champion: string) => {
  const locked = games.filter((g) => g.locked.has(champion));
  const banned = games.filter((g) => !g.locked.has(champion) && g.oppBans.has(champion));
  const available = games.filter((g) => !g.locked.has(champion) && !g.oppBans.has(champion));
  return { locked, banned, available };
};
