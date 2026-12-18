// TP09: maintains tests/a11y-baseline.json from what the last run scanned (test-results/a11y-observed/*.jsonl).
//   node scripts/a11y-baseline.mjs seed    first baseline from a full live run (only while "seeded" is false)
//   node scripts/a11y-baseline.mjs prune   drops the entries that were fixed on the scanned screens; never adds
//   node scripts/a11y-baseline.mjs report  lists the screens scanned and the baseline size
// Node 22.18+ runs the TypeScript logic directly.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseBaseline, prune, seed } from '../tests/a11y-baseline.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const baselinePath = join(root, 'tests', 'a11y-baseline.json');
const observedDir = join(root, 'test-results', 'a11y-observed');

function readObserved() {
  const scanned = new Set();
  const seen = [];
  for (const name of readdirSync(observedDir).filter((n) => n.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(observedDir, name), 'utf8').split('\n').filter(Boolean)) {
      const row = JSON.parse(line);
      scanned.add(row.screen);
      seen.push(...row.seen);
    }
  }
  if (scanned.size === 0) throw new Error(`nothing scanned in ${observedDir}; run the suite first`);
  return { scanned, seen };
}

const mode = process.argv[2];
const current = parseBaseline(readFileSync(baselinePath, 'utf8'));
if (mode === 'report') {
  const { scanned } = readObserved();
  process.stdout.write(
    `${scanned.size} screens scanned; baseline: ${current.entries.length} entries (ceiling ${current.ceiling}, seeded ${current.seeded})\n`,
  );
  process.stdout.write(`${[...scanned].sort().join('\n')}\n`);
} else if (mode === 'seed' || mode === 'prune') {
  const { scanned, seen } = readObserved();
  const next = mode === 'seed' ? seed(current, seen) : prune(current, seen, scanned);
  writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  process.stdout.write(
    `${`${mode}: ${current.entries.length} -> ${next.entries.length} entries`}\n`,
  );
} else {
  console.error('usage: a11y-baseline.mjs seed|prune|report');
  process.exit(2);
}
