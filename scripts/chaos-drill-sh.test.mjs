// OP12: offline checks of scripts/chaos-drill.sh and scripts/vm-chaos-drill.sh (no cluster needed): line endings, strict
// mode, no host paths, function size, and that prod and staging are refused before any kubectl call (owner decision
// 2026-12-20: drills run in dev only). The refusal is checked with a kubectl stub first on PATH that exits 99.
//   node --test scripts/chaos-drill-sh.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wrapper = path.join(here, 'chaos-drill.sh');
const runner = path.join(here, 'vm-chaos-drill.sh');
// a kubectl that exits 99: a guard that let a call through would end with 99 (or 4), not with 2
const stubDir = mkdtempSync(path.join(os.tmpdir(), 'chaos-stub-'));
writeFileSync(path.join(stubDir, 'kubectl'), '#!/bin/sh\nexit 99\n');
chmodSync(path.join(stubDir, 'kubectl'), 0o755);
const bash = (args) =>
  spawnSync('bash', args, {
    encoding: 'utf8',
    env: { ...process.env, KUBECTL_STUB: stubDir, REPO: path.join(here, '..') },
  });
const withStub = (file) => ['-c', 'PATH="$KUBECTL_STUB:$PATH" exec bash "$0" "$@"', file];
const hasBash = !spawnSync('bash', ['-c', 'true']).error;

for (const file of [wrapper, runner]) {
  const name = path.basename(file);
  const text = readFileSync(file, 'utf8');

  test(`${name}: LF endings, bash shebang, strict mode, no host paths`, () => {
    assert.ok(!text.includes('\r'), 'no CR');
    assert.ok(text.startsWith('#!/usr/bin/env bash\n'));
    assert.match(text, /^set -euo pipefail$/m);
    assert.ok(!/\/mnt\/c|(^|[^A-Z_])C:[\\/]/.test(text));
  });

  test(`${name}: functions at most 120 lines`, () => {
    let start = -1;
    for (const [i, l] of text.split('\n').entries()) {
      if (/^[a-z_]+\(\) \{/.test(l) && !l.endsWith('}')) start = i;
      if (/^\}/.test(l) && start >= 0) {
        assert.ok(i - start + 1 <= 120, `function at line ${start + 1} too long`);
        start = -1;
      }
    }
  });
}

test('the wrapper refuses prod and staging, also for a dry run', { skip: !hasBash }, () => {
  assert.equal(bash(['-n', wrapper]).status, 0);
  for (const env of ['prod', 'staging', 'taxfiller-prod', 'taxfiller-staging-data']) {
    const r = bash([...withStub(wrapper), env, 'pod', '--dry-run']);
    assert.equal(r.status, 2, `${env}: ${r.stderr}`);
    assert.match(r.stderr, /refused/);
  }
  assert.equal(bash([...withStub(wrapper), 'qa', 'pod']).status, 2);
  assert.equal(bash([...withStub(wrapper), 'dev', 'explode']).status, 2);
  assert.equal(bash([...withStub(wrapper), 'dev']).status, 2);
});

test('the wrapper keeps up and down to dev', { skip: !hasBash }, () => {
  const r = bash([...withStub(wrapper), 'local-vm', 'down']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /dev only/);
});

test(
  'the runner refuses prod and staging namespaces and the old --yes-prod',
  { skip: !hasBash },
  () => {
    assert.equal(bash(['-n', runner]).status, 0);
    for (const ns of ['taxfiller-prod', 'taxfiller-staging', 'default']) {
      const r = bash([...withStub(runner), 'pod', ns, '--dry-run']);
      assert.equal(r.status, 2, `${ns}: ${r.stderr}`);
      assert.match(r.stderr, /refused/);
    }
    const r = bash([...withStub(runner), 'pod', 'taxfiller-prod', '--yes-prod']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /refused/);
  },
);
