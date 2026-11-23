// Writes data/demo/demo-series.json: simulated series between made-up teams, safe to publish.
import { mkdirSync, writeFileSync } from 'node:fs';
import { generateDemoSeries } from '../src/demo/generate';

const series = generateDemoSeries();
mkdirSync('data/demo', { recursive: true });
writeFileSync('data/demo/demo-series.json', `[\n${series.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
console.log(`series ${series.length}, games ${series.reduce((n, s) => n + s.games.length, 0)}`);
