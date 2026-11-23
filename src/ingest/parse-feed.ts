// Reads one GRID series-events feed (JSON Lines, one envelope per line) into a small draft record.

export interface TeamRef {
  id: string;
  name: string;
}

export interface DraftActionRecord {
  seq: number;
  type: 'ban' | 'pick';
  teamId: string;
  champion: string;
}

export interface GameRecord {
  gameNumber: number;
  blue: TeamRef;
  red: TeamRef;
  winnerId: string | null;
  actions: DraftActionRecord[];
}

export interface SeriesRecord {
  seriesId: string;
  bestOf: number;
  startedAt: string | null;
  valid: boolean;
  teams: TeamRef[];
  games: GameRecord[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

const ref = (t: Raw): TeamRef => ({ id: String(t.id), name: String(t.name ?? '') });

const toGame = (g: Raw): GameRecord | null => {
  const blue = g.teams?.find((t: Raw) => t.side === 'blue');
  const red = g.teams?.find((t: Raw) => t.side === 'red');
  if (!g.finished || !blue || !red) return null;
  const winner = g.teams.find((t: Raw) => t.won === true);
  const actions: DraftActionRecord[] = (g.draftActions ?? [])
    .filter((a: Raw) => (a.type === 'ban' || a.type === 'pick') && a.draftable?.name)
    .map((a: Raw) => ({
      seq: Number(a.sequenceNumber),
      type: a.type,
      teamId: String(a.drafter?.id),
      champion: String(a.draftable.name),
    }))
    .sort((x: DraftActionRecord, y: DraftActionRecord) => x.seq - y.seq);
  return {
    gameNumber: Number(g.sequenceNumber),
    blue: ref(blue),
    red: ref(red),
    winnerId: winner ? String(winner.id) : null,
    actions,
  };
};

/** Uses the last full series state in the feed, which holds the final result of every game. */
export const parseSeriesFeed = (lines: Iterable<string>): SeriesRecord | null => {
  let state: Raw = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const envelope = JSON.parse(line);
    for (const event of envelope.events ?? []) {
      if (event.includesFullState && event.seriesState) state = event.seriesState;
    }
  }
  if (!state) return null;
  const bestOf = Number(/(\d+)/.exec(String(state.format ?? ''))?.[1] ?? 1);
  const games = (state.games ?? [])
    .map(toGame)
    .filter((g: GameRecord | null): g is GameRecord => g !== null)
    .sort((a: GameRecord, b: GameRecord) => a.gameNumber - b.gameNumber);
  return {
    seriesId: String(state.id),
    bestOf,
    startedAt: state.startedAt ?? null,
    valid: state.valid !== false,
    teams: (state.teams ?? []).map(ref),
    games,
  };
};
