// Builds data/derived/lol-drafts.json from a local clone of the hackathon data repository.
// The output is an extract of licensed data: it stays in the git-ignored data/derived/ folder.
import { createReadStream, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { mainRoleOf } from '../src/data/champion-roles';
import { parseSeriesFeed, type SeriesRecord } from '../src/ingest/parse-feed';

const dataDir = resolve(process.env.STL_DATA_DIR ?? '../stl-hackathon-2026-grid-starter');
const outDir = resolve('data/derived');

const readFeed = async (file: string): Promise<SeriesRecord | null> => {
  const lines: string[] = [];
  const rl = createInterface({ input: createReadStream(file).pipe(createZstdDecompress()), crlfDelay: Infinity });
  // Only envelopes carrying a full state matter for the draft record. The closing feed event is
  // flagged full but has no series state, so keep the last few candidates rather than just one.
  for await (const line of rl) {
    if (!line.includes('"includesFullState":true')) continue;
    lines.push(line);
    if (lines.length > 4) lines.shift();
  }
  return parseSeriesFeed(lines);
};

const files = readdirSync(join(dataDir, 'lol')).filter((f) => f.endsWith('.jsonl.zst')).sort();
const records: SeriesRecord[] = [];
let skipped = 0;
for (const [i, f] of files.entries()) {
  const rec = await readFeed(join(dataDir, 'lol', f));
  if (rec) records.push(rec);
  else skipped += 1;
  if ((i + 1) % 100 === 0) console.log(`${i + 1}/${files.length}`);
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'lol-drafts.json'), JSON.stringify(records));
const games = records.reduce((n, r) => n + r.games.length, 0);
console.log(`series ${records.length}, games ${games}, skipped ${skipped}, invalid ${records.filter((r) => !r.valid).length}`);
const unknown = [...new Set(records.flatMap((r) => r.games.flatMap((g) => g.actions.map((a) => a.champion))))]
  .filter((c) => mainRoleOf(c) === null)
  .sort();
if (unknown.length) console.warn(`not in the position table (src/data/champion-roles.ts): ${unknown.join(', ')}`);
