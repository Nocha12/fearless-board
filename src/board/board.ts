// State of the draft board: one series between two teams, the game being drafted, and what the
// coach can still do. Pure functions over plain data so the UI only renders and dispatches.
import { mainRoleOf, playsRole, ROLE_NAMES, type Role } from '../data/champion-roles';
import { applyAction, currentStep, isComplete, newGameDraft, picksOf, type GameDraft } from '../draft/game';
import type { Side } from '../draft/sequence';
import { lockedChampions, newSeries, recordGame, remainingPool, type FearlessMode, type Series } from '../draft/series';
import type { SeriesRecord, TeamRef } from '../ingest/parse-feed';
import { describeBanCandidate, nextBanCandidates, type BanCandidate, type NextBanOptions } from '../scouting/next-bans';

export interface BoardSetup {
  teamA: TeamRef;
  teamB: TeamRef;
  bestOf: 1 | 3 | 5;
  mode: FearlessMode;
}

export interface Board {
  setup: BoardSetup;
  /** Teams are stored by id in the series. */
  series: Series;
  blueTeamId: string;
  draft: GameDraft;
}

export type Availability =
  | { ok: true }
  | { ok: false; reason: 'fearless-locked'; game: number }
  | { ok: false; reason: 'already-used-this-game' | 'series-over' | 'draft-complete' };

export type PickResult = { ok: true; board: Board } | { ok: false; reason: string };

const teamById = (setup: BoardSetup, id: string): TeamRef => {
  if (id === setup.teamA.id) return setup.teamA;
  if (id === setup.teamB.id) return setup.teamB;
  throw new Error(`${id} is not in this series`);
};

const otherId = (setup: BoardSetup, id: string): string => (id === setup.teamA.id ? setup.teamB.id : setup.teamA.id);

const sideTeamId = (board: Board, side: Side): string => (side === 'blue' ? board.blueTeamId : otherId(board.setup, board.blueTeamId));

const freshDraft = (series: Series): GameDraft =>
  newGameDraft(series.mode === 'hard' ? lockedChampions(series, series.teamA) : []);

export const createBoard = (setup: BoardSetup, first: { blueTeamId: string }): Board => {
  teamById(setup, first.blueTeamId);
  const series = newSeries({ teamA: setup.teamA.id, teamB: setup.teamB.id, bestOf: setup.bestOf, mode: setup.mode });
  return { setup, series, blueTeamId: first.blueTeamId, draft: freshDraft(series) };
};

export const gameNumber = (board: Board): number => board.series.games.length + 1;

/** The game in which `team` lost access to `champion`, or null when it is still free for that team. */
const lockedIn = (series: Series, team: string, champion: string): number | null => {
  if (!lockedChampions(series, team).includes(champion)) return null;
  const game = series.games.find((g) =>
    series.mode === 'hard'
      ? [...picksOf(g.draft, 'blue'), ...picksOf(g.draft, 'red')].includes(champion)
      : picksOf(g.draft, g.blueTeam === team ? 'blue' : 'red').includes(champion),
  );
  return game?.gameNumber ?? null;
};

/** Whether `champion` can fill the current step, and why not. */
export const availability = (board: Board, champion: string): Availability => {
  if (board.series.winner) return { ok: false, reason: 'series-over' };
  const step = currentStep(board.draft);
  if (!step) return { ok: false, reason: 'draft-complete' };
  if (board.draft.actions.some((a) => a.champion === champion)) return { ok: false, reason: 'already-used-this-game' };
  // Bans are always allowed on a locked champion in soft mode (it is still open to the other team);
  // in hard mode a locked champion is gone for everyone, so it cannot be banned or picked.
  const team = sideTeamId(board, step.side);
  if (board.series.mode === 'hard' || step.type === 'pick') {
    const game = lockedIn(board.series, team, champion);
    if (game !== null) return { ok: false, reason: 'fearless-locked', game };
  }
  return { ok: true };
};

/** Fills the current step. `null` is a missed ban. */
export const pick = (board: Board, champion: string | null): PickResult => {
  if (board.series.winner) return { ok: false, reason: 'series-over' };
  if (champion !== null) {
    const a = availability(board, champion);
    if (!a.ok) return { ok: false, reason: a.reason };
  }
  const r = applyAction(board.draft, champion);
  return r.ok ? { ok: true, board: { ...board, draft: r.draft } } : { ok: false, reason: r.reason };
};

export const undo = (board: Board): Board =>
  board.series.winner || board.draft.actions.length === 0
    ? board
    : { ...board, draft: { ...board.draft, actions: board.draft.actions.slice(0, -1) } };

/** Takes back the last recorded game (a wrong winner, say): its draft reopens at the "record the winner" step. */
export const undoGame = (board: Board): Board => {
  const last = board.series.games.at(-1);
  if (!last) return board;
  const { winner: _decided, ...rest } = board.series;
  const series: Series = { ...rest, games: board.series.games.slice(0, -1) };
  return { ...board, series, blueTeamId: last.blueTeam, draft: last.draft };
};

/** Records the finished game and opens the next one (unless the series is decided). */
export const finishGame = (board: Board, result: { winnerId: string; nextBlueTeamId: string }): Board => {
  if (!isComplete(board.draft)) throw new Error('draft incomplete');
  teamById(board.setup, result.nextBlueTeamId);
  const series = recordGame(board.series, { blueTeam: board.blueTeamId, draft: board.draft, winner: result.winnerId });
  return { ...board, series, blueTeamId: result.nextBlueTeamId, draft: series.winner ? board.draft : freshDraft(series) };
};

const SLOT_WORD = { ban: 'ban', pick: 'pick' } as const;

/** One line for the top of the board: which team fills which slot now, or how the series ended. */
export const stepLabel = (board: Board): string => {
  const { series, setup } = board;
  if (series.winner) {
    const w = series.games.filter((g) => g.winner === series.winner).length;
    return `Series over · ${teamById(setup, series.winner).name} won ${w}-${series.games.length - w}`;
  }
  const step = currentStep(board.draft);
  const prefix = `Game ${gameNumber(board)}`;
  if (!step) return `${prefix} · draft complete, record the winner`;
  const team = teamById(setup, sideTeamId(board, step.side)).name;
  const slot = step.type === 'ban' ? step.slot.replace(/^[BR]-ban/, '') : step.slot;
  return `${prefix} · ${team} (${step.side}) ${SLOT_WORD[step.type]} ${slot}`;
};

/**
 * For each position, the champions `teamId` has picked in the records that can play it, and which of
 * them are still open to the team in this series.
 */
export const rolePools = (
  records: readonly SeriesRecord[],
  board: Board,
  teamId: string,
): Record<Role, { left: string[]; total: number }> => {
  const played = new Set<string>();
  for (const s of records) {
    if (!s.valid) continue;
    for (const g of s.games) for (const a of g.actions) if (a.type === 'pick' && a.teamId === teamId) played.add(a.champion);
  }
  const sorted = [...played].sort((a, b) => a.localeCompare(b));
  const pool = Object.fromEntries(ROLE_NAMES.map((r) => [r, sorted.filter((c) => playsRole(c, r))]));
  return remainingPool(board.series, teamId, pool) as Record<Role, { left: string[]; total: number }>;
};

/** Main positions already picked by `teamId` in the current game's draft (in pick order, deduplicated). */
export const filledRoles = (board: Board, teamId: string): Role[] => {
  const { teamA, teamB } = board.setup;
  if (teamId !== teamA.id && teamId !== teamB.id) return [];
  const side: Side = board.blueTeamId === teamId ? 'blue' : 'red';
  const seen = new Set<Role>();
  for (const a of board.draft.actions) {
    if (a.step.side !== side || a.step.type !== 'pick' || !a.champion) continue;
    const role = mainRoleOf(a.champion);
    if (role) seen.add(role);
  }
  return [...seen];
};

export interface NextBanView {
  gameNumber: number;
  /** The scouted team's side in the game on the board. */
  side: Side;
  /** Champions locked for the scouted team by earlier games. */
  locked: string[];
  /** Main positions the scouted team has already picked in the current game's draft. */
  filledRoles: Role[];
  candidates: (BanCandidate & { text: string })[];
}

/**
 * Ban candidates against `scoutedTeamId` for the game on the board: Fearless locks and the bans
 * already made in this draft are left out, past games are weighted toward this game number and side.
 */
export const nextBanView = (
  records: readonly SeriesRecord[],
  board: Board,
  opts: { scoutedTeamId: string } & Omit<NextBanOptions, 'locked' | 'next'>,
): NextBanView => {
  const { scoutedTeamId, ...rest } = opts;
  const side: Side = board.blueTeamId === scoutedTeamId ? 'blue' : 'red';
  const n = gameNumber(board);
  const gone = board.draft.actions.flatMap((a) => (a.champion ? [a.champion] : []));
  const locked = lockedChampions(board.series, scoutedTeamId);
  const candidates = nextBanCandidates(records, scoutedTeamId, {
    top: 8,
    ...rest,
    next: { gameNumber: Math.min(n, 5), side },
    locked: [...locked, ...gone],
  });
  return { gameNumber: n, side, locked, filledRoles: filledRoles(board, scoutedTeamId), candidates: candidates.map((c) => ({ ...c, text: describeBanCandidate(c) })) };
};
