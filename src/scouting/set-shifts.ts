import type { Breakdown, TeamDraftProfile, Tendency } from './tendencies';

export interface Share {
  count: number;
  of: number;
  rate: number;
}

export interface SetShift {
  kind: 'pick' | 'ban';
  champion: string;
  /** Games 1-2. */
  early: Share;
  /** Games 3-5. */
  late: Share;
  /** late rate minus early rate. */
  change: number;
  text: string;
}

export interface SetShiftSummary {
  earlyGames: number;
  lateGames: number;
  /** False when either group has fewer games than `minSample`: sentences then give counts, not percentages. */
  enoughSample: boolean;
  caveat: string | null;
  shifts: SetShift[];
}

export interface SetShiftOptions {
  minSample?: number;
  /** Smallest rate change worth a sentence. */
  minChange?: number;
  limit?: number;
}

const FIRST_LATE_GAME = 3;

const tally = (parts: readonly Breakdown[], list: (b: Breakdown) => Tendency[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const part of parts) for (const t of list(part)) counts.set(t.champion, (counts.get(t.champion) ?? 0) + t.count);
  return counts;
};

const share = (count: number, of: number): Share => ({ count, of, rate: of ? count / of : 0 });
const pct = (rate: number): string => `${Math.round(rate * 100)}%`;

const sentence = (kind: SetShift['kind'], champion: string, early: Share, late: Share, enough: boolean): string => {
  if (!enough) {
    return (
      `${champion} ${kind}s: ${early.count} of ${early.of} in games 1-2, ${late.count} of ${late.of} in games 3-5. ` +
      'Too few late games to call it a shift.'
    );
  }
  const verb = kind === 'pick' ? 'Picks' : 'Bans';
  return (
    `${verb} ${champion} ${late.rate > early.rate ? 'more' : 'less'} late: ` +
    `${pct(early.rate)} in games 1-2 (${early.count} of ${early.of}) → ${pct(late.rate)} in games 3-5 (${late.count} of ${late.of}).`
  );
};

/**
 * How a team's picks and bans change from games 1-2 to games 3-5 of a series, as short sentences.
 * Rule based. With few late games it reports the counts and does not claim a trend.
 */
export const setShiftSummary = (profile: TeamDraftProfile, options: SetShiftOptions = {}): SetShiftSummary => {
  const minSample = options.minSample ?? 5;
  const minChange = options.minChange ?? 0.2;
  const numbered = Object.entries(profile.byGameNumber).map(([n, b]) => ({ n: Number(n), b }));
  const early = numbered.filter((x) => x.n < FIRST_LATE_GAME).map((x) => x.b);
  const late = numbered.filter((x) => x.n >= FIRST_LATE_GAME).map((x) => x.b);
  const earlyGames = early.reduce((sum, b) => sum + b.games, 0);
  const lateGames = late.reduce((sum, b) => sum + b.games, 0);
  const enoughSample = earlyGames >= minSample && lateGames >= minSample;

  if (lateGames === 0 || earlyGames === 0) {
    const caveat = lateGames === 0 ? 'No games in sets 3-5 on record.' : 'No games in sets 1-2 on record.';
    return { earlyGames, lateGames, enoughSample: false, caveat, shifts: [] };
  }

  const shifts: SetShift[] = [];
  const kinds = [
    { kind: 'ban', list: (b: Breakdown) => b.bansBy },
    { kind: 'pick', list: (b: Breakdown) => b.picks },
  ] as const;
  for (const { kind, list } of kinds) {
    const e = tally(early, list);
    const l = tally(late, list);
    for (const champion of new Set([...e.keys(), ...l.keys()])) {
      const earlyShare = share(e.get(champion) ?? 0, earlyGames);
      const lateShare = share(l.get(champion) ?? 0, lateGames);
      const change = lateShare.rate - earlyShare.rate;
      if (Math.abs(change) + 1e-9 < minChange) continue;
      shifts.push({
        kind,
        champion,
        early: earlyShare,
        late: lateShare,
        change,
        text: sentence(kind, champion, earlyShare, lateShare, enoughSample),
      });
    }
  }
  shifts.sort(
    (a, b) =>
      Math.round((Math.abs(b.change) - Math.abs(a.change)) * 1e9) ||
      a.kind.localeCompare(b.kind) ||
      a.champion.localeCompare(b.champion),
  );

  const caveat = enoughSample
    ? null
    : lateGames < minSample
      ? `Only ${lateGames} game${lateGames === 1 ? '' : 's'} in sets 3-5 on record: read these as single examples, not a pattern.`
      : `Only ${earlyGames} game${earlyGames === 1 ? '' : 's'} in sets 1-2 on record: read these as single examples, not a pattern.`;
  return { earlyGames, lateGames, enoughSample, caveat, shifts: shifts.slice(0, options.limit ?? 5) };
};
