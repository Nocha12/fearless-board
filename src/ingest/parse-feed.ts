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

export interface TeamMacro {
  firstBlood: boolean;
  firstTower: boolean;
  firstVoidGrub: boolean;
  dragons: number;
  voidGrubs: number;
  heralds: number;
  barons: number;
  towers: number;
}

export interface GameMacro {
  durationSec: number | null;
  blue: TeamMacro;
  red: TeamMacro;
}

export interface GameRecord {
  gameNumber: number;
  blue: TeamRef;
  red: TeamRef;
  winnerId: string | null;
  actions: DraftActionRecord[];
  macro?: GameMacro;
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

const durationSeconds = (duration: unknown): number | null => {
  if (typeof duration !== 'string') return null;
  const match = /^P(?:(\d+(?:[.,]\d+)?)W|(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?)$/i.exec(duration);
  if (!match || /T$/i.test(duration)) return null;
  const parts = match.slice(1).filter((part): part is string => part !== undefined);
  if (!parts.length || parts.slice(0, -1).some((part) => /[.,]/.test(part))) return null;
  const value = (part: string | undefined) => Number((part ?? '0').replace(',', '.'));
  const seconds = value(match[1]) * 604800 + value(match[2]) * 86400 + value(match[3]) * 3600 +
    value(match[4]) * 60 + value(match[5]);
  return Number.isFinite(seconds) ? Math.floor(seconds + 1e-9) : null;
};

const finiteNumber = (value: unknown): number => {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : 0;
  return Number.isFinite(number) ? number : 0;
};

const teamMacro = (team: Raw): TeamMacro => {
  const objectives: Raw[] = Array.isArray(team.objectives)
    ? team.objectives.filter((o: unknown) => o !== null && typeof o === 'object')
    : [];
  // Elder dragon is not included: only elemental drakes and slayDragon count.
  const isDragon = (objective: Raw) => typeof objective.type === 'string' && !/elder/i.test(objective.type) &&
    (/Drake$/i.test(objective.type) || objective.type === 'slayDragon');
  const total = (matches: (objective: Raw) => boolean) =>
    objectives.filter(matches).reduce((sum, objective) => sum + finiteNumber(objective.completionCount), 0);
  return {
    firstBlood: Boolean(team.firstKill),
    firstTower: objectives.some((o) => o.type === 'destroyTower' && o.completedFirst === true),
    firstVoidGrub: objectives.some((o) => o.type === 'slayVoidGrub' && o.completedFirst === true),
    dragons: total(isDragon),
    voidGrubs: total((o) => o.type === 'slayVoidGrub'),
    heralds: total((o) => o.type === 'slayRiftHerald'),
    barons: total((o) => o.type === 'slayBaron'),
    towers: total((o) => o.type === 'destroyTower'),
  };
};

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
    ...([blue, red].some((t) => t.firstKill != null || Array.isArray(t.objectives))
      ? { macro: { durationSec: durationSeconds(g.duration), blue: teamMacro(blue), red: teamMacro(red) } }
      : {}),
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
