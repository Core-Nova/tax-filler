// Runs `k6 inspect` on every k6 script directly under perf/ (not perf/lib): syntax and options only, no request is sent.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = new URL('../perf/', import.meta.url);
let failed = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  const r = spawnSync('k6', ['inspect', fileURLToPath(new URL(f, dir))], { stdio: 'ignore' });
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} perf/${f}`);
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
