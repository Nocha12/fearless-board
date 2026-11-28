// Where the board's match history comes from: the bundled invented demo teams, or a local extract
// the coach builds with `npm run ingest` and opens in the browser (it never leaves the machine).
import { CHAMPION_ROLES } from '../data/champion-roles';
import type { SeriesRecord, TeamRef } from '../ingest/parse-feed';

export const teamsByGames = (records: readonly SeriesRecord[]): { team: TeamRef; games: number }[] => {
  const tally = new Map<string, { team: TeamRef; games: number }>();
  for (const s of records) {
    if (!s.valid) continue;
    for (const g of s.games) {
      for (const t of [g.blue, g.red]) {
        const entry = tally.get(t.id) ?? { team: t, games: 0 };
        entry.games += 1;
        tally.set(t.id, entry);
      }
    }
  }
  return [...tally.values()].sort((a, b) => b.games - a.games || a.team.name.localeCompare(b.team.name));
};

export const championList = (records: readonly SeriesRecord[]): string[] => {
  const names = new Set(Object.keys(CHAMPION_ROLES));
  for (const s of records) for (const g of s.games) for (const a of g.actions) names.add(a.champion);
  return [...names].sort((a, b) => a.localeCompare(b));
};

export type ParseResult = { ok: true; records: SeriesRecord[] } | { ok: false; error: string };

export const parseRecordsFile = (text: string): ParseResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The file is not JSON.' };
  }
  if (!Array.isArray(data)) return { ok: false, error: 'Expected a list of series (lol-drafts.json from npm run ingest).' };
  for (const [i, s] of data.entries()) {
    if (!s || !Array.isArray(s.teams) || !Array.isArray(s.games)) {
      return { ok: false, error: `Series ${i + 1} is missing teams or games.` };
    }
    for (const [j, g] of (s.games as unknown[]).entries()) {
      const game = g as { blue?: { id?: unknown }; red?: { id?: unknown }; actions?: unknown } | null;
      if (!game || typeof game.blue?.id !== 'string' || typeof game.red?.id !== 'string' || !Array.isArray(game.actions)) {
        return { ok: false, error: `Series ${i + 1}, game ${j + 1} is missing a side or its draft actions.` };
      }
    }
  }
  return { ok: true, records: data as SeriesRecord[] };
};

/**
 * The champion Enter should lock in for a typed query: an exact name first, then a name that starts
 * with the query, then one with a word starting with it, then any name containing it. Only open ones.
 */
export const bestMatch = (champions: readonly string[], query: string, isOpen: (c: string) => boolean): string | undefined => {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const open = champions.filter(isOpen);
  const lower = (c: string) => c.toLowerCase();
  return (
    open.find((c) => lower(c) === q) ??
    open.find((c) => lower(c).startsWith(q)) ??
    open.find((c) => lower(c).split(/[\s'.]+/).some((w) => w.startsWith(q))) ??
    open.find((c) => lower(c).includes(q))
  );
};
