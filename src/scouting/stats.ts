export interface Interval {
  low: number;
  high: number;
}

/** z for a 95% range. */
const Z = 1.96;

/**
 * Wilson score interval for a rate `p` seen over `n` games: the range the true rate plausibly lies in.
 * Unlike the plain +/- formula it behaves on small samples and at 0% or 100%. `n` may be fractional
 * (a sum of game weights, where a half-weight game counts as half a game).
 */
export const wilsonRange = (p: number, n: number): Interval | null => {
  if (!(p >= 0 && p <= 1) || !(n >= 0) || !Number.isFinite(n)) throw new Error(`rate ${p} over ${n} games is not possible`);
  if (n === 0) return null;
  const z2 = Z * Z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: p === 0 ? 0 : Math.max(0, center - half), high: p === 1 ? 1 : Math.min(1, center + half) };
};

/** Wilson range for `wins` out of `games` whole games. */
export const wilsonInterval = (wins: number, games: number): Interval | null => {
  if (!Number.isInteger(wins) || !Number.isInteger(games) || wins < 0 || wins > games) throw new Error(`wins ${wins} out of ${games} games is not possible`);
  return games === 0 ? null : wilsonRange(wins / games, games);
};

/** A missing range (no games) could be anything, so it counts as overlapping. */
export const intervalsOverlap = (a: Interval | null, b: Interval | null): boolean =>
  !a || !b || (a.low <= b.high && b.low <= a.high);
