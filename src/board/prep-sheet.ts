import { ROLE_NAMES } from '../data/champion-roles';
import type { SeriesRecord } from '../ingest/parse-feed';
import { gameNumber, nextBanView, rolePools, stepLabel, type Board } from './board';
import { opponentReport } from './report';

const MODE_LABEL = { hard: 'Hard Fearless', soft: 'Soft Fearless', none: 'Standard draft' } as const;

export const prepSheet = (records: readonly SeriesRecord[], board: Board, scoutedTeamId: string): string => {
  const { setup, series } = board;
  const team = scoutedTeamId === setup.teamA.id ? setup.teamA : setup.teamB;
  const view = nextBanView(records, board, { scoutedTeamId });
  const locked = [...view.locked].sort((a, b) => a.localeCompare(b));
  const pools = rolePools(records, board, scoutedTeamId);
  const report = opponentReport(records, scoutedTeamId);
  const aWins = series.games.filter((game) => game.winner === setup.teamA.id).length;
  const bWins = series.games.filter((game) => game.winner === setup.teamB.id).length;
  const lines = [
    'FEARLESS BOARD PREP SHEET',
    `${setup.teamA.name} vs ${setup.teamB.name} · Best of ${setup.bestOf} · ${MODE_LABEL[setup.mode]}`,
    series.winner ? stepLabel(board) : `Score: ${aWins}-${bWins} · Next: game ${gameNumber(board)}, ${team.name} on ${view.side} side`,
    locked.length ? `Locked for ${team.name} (${locked.length}): ${locked.join(', ')}` : `Locked for ${team.name}: none`,
  ];
  if (!series.winner) {
    lines.push(`Ban candidates against ${team.name}:`, ...view.candidates.slice(0, 5).map((candidate, i) => `${i + 1}. ${candidate.text}`));
  }
  lines.push(
    `Positions left for ${team.name}: ${ROLE_NAMES.map((role) => `${role} ${pools[role].left.length}/${pools[role].total}`).join(', ')}`,
    'Their habits:',
    ...report.picks.slice(0, 3).map((line) => line.text),
    ...(report.macro.lines.length ? ['Macro & objectives:', ...report.macro.lines.slice(0, 3)] : []),
    'Every rate is out of the games shown next to it; ranges are 95% Wilson intervals.',
  );
  return lines.join('\n');
};