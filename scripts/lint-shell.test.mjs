import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBaseline, readBaseline, ruleProblems, shellFiles } from './lint-shell.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('a bash script with strict mode and LF passes', () => {
  assert.deepEqual(
    ruleProblems('a.sh', '#!/usr/bin/env bash\n# x\nset -euo pipefail\necho ok\n'),
    [],
  );
});

test('missing strict mode is reported, also when only -u or -e is set', () => {
  assert.equal(ruleProblems('a.sh', '#!/usr/bin/env bash\necho ok\n').length, 1);
  assert.equal(ruleProblems('a.sh', '#!/usr/bin/env bash\nset -eu\n').length, 1);
  assert.equal(ruleProblems('a.sh', '#!/usr/bin/env bash\nset -uo pipefail\n').length, 1);
});

test('strict mode below the header is not "near the top"', () => {
  const text = `#!/usr/bin/env bash\n${'# c\n'.repeat(40)}set -euo pipefail\n`;
  assert.equal(ruleProblems('a.sh', text).length, 1);
});

test('POSIX sh scripts need set -eu (pipefail is not POSIX)', () => {
  assert.deepEqual(ruleProblems('a.sh', '#!/bin/sh\nset -eu\n'), []);
  assert.equal(ruleProblems('a.sh', '#!/bin/sh\necho\n').length, 1);
});

test('CRLF line endings are reported', () => {
  assert.equal(ruleProblems('a.sh', '#!/usr/bin/env bash\r\nset -euo pipefail\r\n').length, 1);
});

test('sourced helpers under lib/ are exempt from the strict mode rule only', () => {
  assert.deepEqual(ruleProblems('scripts/lib/x.sh', '#!/usr/bin/env bash\nf() { :; }\n'), []);
  assert.equal(ruleProblems('scripts/lib/x.sh', 'a\r\n').length, 1);
});

test('the baseline hides known offenders, flags new ones and stale entries', () => {
  const files = ['a.sh', 'b.sh', 'c.sh'];
  const found = new Map([
    ['a.sh', ['a.sh: bad']],
    ['b.sh', ['b.sh: bad']],
  ]);
  assert.deepEqual(applyBaseline(files, found, ['a.sh']), ['b.sh: bad']);
  assert.match(applyBaseline(files, found, ['a.sh', 'b.sh', 'c.sh'])[0], /c\.sh: .*clean now/);
  assert.match(
    applyBaseline(files, found, ['a.sh', 'b.sh', 'gone.sh'])[0],
    /gone\.sh: .*not tracked/,
  );
});

test('every tracked script follows the rules, except the baselined ones (no VM needed)', () => {
  const files = shellFiles(root);
  assert.ok(files.length > 10);
  const problems = new Map();
  for (const file of files) {
    const found = ruleProblems(file, readFileSync(join(root, file), 'utf8'));
    if (found.length > 0) problems.set(file, found);
  }
  assert.deepEqual(applyBaseline(files, problems, readBaseline(root)), []);
});
