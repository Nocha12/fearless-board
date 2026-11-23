export interface Interval {
  low: number;
  high: number;
}

/** z for a 95% range. */
const Z = 1.96;

/**
 * Wilson score interval for a win rate: the range the true rate plausibly lies in given
 * `wins` out of `games`. Unlike the plain +/- formula it behaves on small samples and at 0% or 100%.
 */
export const wilsonInterval = (wins: number, games: number): Interval | null => {
  if (!Number.isInteger(wins) || !Number.isInteger(games) || wins < 0 || wins > games) throw new Error(`wins ${wins} out of ${games} games is not possible`);
  if (games === 0) return null;
  const p = wins / games;
  const z2 = Z * Z;
  const denom = 1 + z2 / games;
  const center = (p + z2 / (2 * games)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games))) / denom;
  return { low: wins === 0 ? 0 : Math.max(0, center - half), high: wins === games ? 1 : Math.min(1, center + half) };
};

/** A missing range (no games) could be anything, so it counts as overlapping. */
export const intervalsOverlap = (a: Interval | null, b: Interval | null): boolean =>
  !a || !b || (a.low <= b.high && b.low <= a.high);
