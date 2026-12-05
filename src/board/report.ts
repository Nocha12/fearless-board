import type { SeriesRecord, TeamRef } from '../ingest/parse-feed';
import { banImpact, describeBanImpact, describeLockImpact } from '../scouting/ban-impact';
import { describeMacroProfile, teamMacroProfile } from '../scouting/macro';
import { setShiftSummary } from '../scouting/set-shifts';
import { teamDraftProfile, type Tendency } from '../scouting/tendencies';

export interface ReportLine {
  champion: string;
  count: number;
  of: number;
  text: string;
}

export interface OpponentReport {
  team: TeamRef | null;
  games: number;
  picks: ReportLine[];
  bansAgainst: ReportLine[];
  firstPicks: ReportLine[];
  lateShift: { enoughSample: boolean; caveat: string | null; lines: string[] };
  banEffects: { champion: string; text: string; lockText: string | null }[];
  macro: { games: number; lines: string[] };
}

const line = (t: Tendency, text: string): ReportLine => ({ champion: t.champion, count: t.count, of: t.of, text });
const rate = (t: Tendency, minSample: number): string =>
  t.of >= minSample ? ` (${Math.round(t.rate * 100)}%)` : '';
const caveat = (t: Tendency, minSample: number): string =>
  t.of < minSample ? ' Too few games for a rate.' : '';

export const opponentReport = (
  records: readonly SeriesRecord[],
  teamId: string,
  options: { opponentId?: string; minSample?: number } = {},
): OpponentReport => {
  const profile = teamDraftProfile(records, teamId, { opponentId: options.opponentId });
  const macro = teamMacroProfile(records, teamId, { opponentId: options.opponentId, minSample: options.minSample });
  const shift = setShiftSummary(profile);
  const minSample = options.minSample ?? 5;
  return {
    team: profile.team,
    games: profile.games,
    picks: profile.picks.slice(0, 5).map((p) =>
      line(p, `${p.champion}: picked in ${p.count} of ${p.of} games${rate(p, minSample)}, won ${p.wins} of them.${caveat(p, minSample)}`),
    ),
    bansAgainst: profile.bansAgainst.slice(0, 5).map((b) =>
      line(b, `${b.champion}: banned against them in ${b.count} of ${b.of} games${rate(b, minSample)}.${caveat(b, minSample)}`),
    ),
    firstPicks: profile.blueFirstPick.slice(0, 3).map((p) =>
      line(p, `Blue side first pick: ${p.champion} in ${p.count} of ${p.of} blue games${rate(p, minSample)}.${caveat(p, minSample)}`),
    ),
    lateShift: { enoughSample: shift.enoughSample, caveat: shift.caveat, lines: shift.shifts.map((s) => s.text) },
    banEffects: banImpact(records, teamId, { opponentId: options.opponentId })
      .filter((i) => i.banned.games > 0 || i.locked.games > 0)
      .slice(0, 3)
      .map((i) => ({
        champion: i.champion,
        text: describeBanImpact(i),
        lockText: describeLockImpact(i),
      })),
    macro: { games: macro.games, lines: describeMacroProfile(macro) },
  };
};