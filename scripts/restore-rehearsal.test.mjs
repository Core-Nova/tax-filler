// Y10: offline checks of scripts/vm-restore-rehearsal.sh (no Docker needed): line endings, strict mode, the cleanup trap,
// that it only removes what carries its own label, no host paths, bash syntax, argument parsing and function size.
//   node --test scripts/restore-rehearsal.test.mjs      (pnpm restore:rehearse:test)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vm-restore-rehearsal.sh');
const text = readFileSync(file, 'utf8');
const bash = (args) => spawnSync('bash', args, { encoding: 'utf8' });
const hasBash = !bash(['-c', 'true']).error;

test('LF endings, bash shebang, strict mode and an EXIT trap', () => {
  assert.ok(!text.includes('\r'), 'no CR');
  assert.ok(text.startsWith('#!/usr/bin/env bash\n'));
  assert.match(text, /^set -euo pipefail$/m);
  assert.match(text, /trap on_exit EXIT/);
});

test('no host paths, no secrets, no published ports, no Docker Desktop', () => {
  assert.ok(!/\/mnt\/c|(^|[^A-Z_])C:[\\/]/.test(text));
  assert.ok(!/PASSWORD=|--publish|\s-p \d/.test(text.replace('POSTGRES_HOST_AUTH_METHOD', '')));
});

test('it only removes things that carry its own label', () => {
  const removals = text.split('\n').filter((l) => /docker (rm|volume rm|network rm)/.test(l));
  assert.equal(removals.length, 3); // container, volume and network, all in remove_labelled
  const fn = text.match(/remove_labelled\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(fn, /--filter "\$filter"/);
  assert.match(fn, /filter="label=\$LABEL/);
  assert.ok(!/docker (system|volume|network|container) prune/.test(text));
});

test('every function is at most 120 lines and nested at most 3 levels', () => {
  const lines = text.split('\n');
  let start = -1;
  let depth = 0;
  for (const [i, l] of lines.entries()) {
    if (/^[a-z_]+\(\) \{/.test(l) && !l.endsWith('}')) start = i;
    if (/^\}/.test(l) && start >= 0) {
      assert.ok(i - start + 1 <= 120, `function at line ${start + 1} too long`);
      start = -1;
    }
    if (start >= 0) {
      depth = (l.match(/^(\s*)/)[1].length / 2) | 0;
      assert.ok(depth <= 4, `line ${i + 1} nests too deep`); // 1 for the function body, 3 levels inside
    }
  }
});

test('bash accepts the syntax; --help and bad arguments behave', { skip: !hasBash }, () => {
  assert.equal(bash(['-n', file]).status, 0);
  const help = bash([file, '--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /restore rehearsal/);
  const bad = bash([file, '--bogus']);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown argument/);
  assert.match(bash([file, '--rows', 'x']).stderr, /--rows must be a number/);
});
