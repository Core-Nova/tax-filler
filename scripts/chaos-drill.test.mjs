import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  DRILLS,
  ENVS,
  REFUSED,
  evidencePath,
  healthEvidence,
  notReady,
  parseArgs,
  stampOf,
  writeHealthEvidence,
} from './chaos-drill.mjs';

test('the stamp has the runner format and names the evidence file beside the result file', () => {
  const stamp = stampOf(new Date(Date.UTC(2026, 11, 20, 10, 58, 15, 123)));
  assert.equal(stamp, '20261220T105815Z');
  assert.match(stamp, /^\d{8}T\d{6}Z$/);
  assert.equal(
    path.basename(evidencePath('/x', stamp, 'pod', 'taxfiller-dev')),
    '20261220T105815Z-pod-taxfiller-dev.evidence.log',
  );
});

test('baseline and after health are appended to the evidence file of every drill', () => {
  const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'chaos-ev-')), 'drills');
  const files = ['pod', 'nats'].map((d) =>
    evidencePath(dir, '20261220T105815Z', d, 'taxfiller-dev'),
  );
  const before = { total: 9, failed: [], bff: 'ok' };
  const after = {
    total: 9,
    failed: ['not ready: bff 0/1', 'BFF health HTTP 502'],
    bff: 'HTTP 502',
  };
  writeHealthEvidence(files, [
    healthEvidence('baseline', before, 'dev.taxfiller.localhost'),
    healthEvidence('after', after, 'dev.taxfiller.localhost'),
  ]);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.match(text, /^## baseline health \(chaos-drill\.mjs\)\nworkloads: 9\n/m);
    assert.match(text, /^failed: none$/m);
    assert.match(text, /^failed: not ready: bff 0\/1; BFF health HTTP 502$/m);
    assert.ok(!text.includes('@'));
  }
});

test('dev with all drills maps to the dev namespace and its host', () => {
  const o = parseArgs(['--env', 'dev', '--drill', 'all']);
  assert.equal(o.namespace, 'taxfiller-dev');
  assert.equal(o.host, 'dev.taxfiller.localhost');
  assert.deepEqual(o.drills, DRILLS);
  assert.equal(o.timeout, 300);
  assert.equal(o.deployment, 'bff');
});

test('one drill, options and dry run', () => {
  const o = parseArgs([
    '--env',
    'dev',
    '--drill',
    'pod',
    '--deployment',
    'filing-service',
    '--timeout',
    '60',
    '--dry-run',
  ]);
  assert.deepEqual(o.drills, ['pod']);
  assert.equal(o.deployment, 'filing-service');
  assert.equal(o.timeout, 60);
  assert.equal(o.dryRun, true);
});

test('there is no default environment and unknown names are refused', () => {
  assert.match(parseArgs(['--drill', 'pod']).error, /--env/);
  assert.match(parseArgs(['--env', 'qa', '--drill', 'pod']).error, /--env/);
  assert.match(parseArgs(['--env', 'dev']).error, /--drill/);
  assert.match(parseArgs(['--env', 'dev', '--drill', 'disk']).error, /--drill/);
});

test('bad values and unknown arguments are refused', () => {
  assert.match(parseArgs(['--env', 'dev', '--drill', 'pod', '--timeout', 'x']).error, /timeout/);
  assert.match(parseArgs(['--env', 'dev', '--drill', 'pod', '--timeout']).error, /needs a value/);
  assert.match(parseArgs(['--env', 'dev', '--drill', 'pod', '--deployment', 'a;b']).error, /name/);
  assert.match(parseArgs(['--env', 'dev', '--drill', 'pod', '--force']).error, /unknown/);
});

test('prod and staging are refused, also for a dry run, and --yes-prod no longer exists', () => {
  for (const env of REFUSED) {
    assert.match(parseArgs(['--env', env, '--drill', 'pod', '--dry-run']).error, /refused/);
    assert.equal(ENVS[env], undefined);
  }
  assert.match(parseArgs(['--env', 'dev', '--drill', 'pod', '--yes-prod']).error, /refused/);
});

test('every environment has a namespace the shell runner accepts', () => {
  for (const e of Object.values(ENVS)) assert.match(e.namespace, /^taxfiller(-dev)?$/);
});

test('notReady lists workloads below their wanted replicas and ignores parked ones', () => {
  const text = 'bff 2 2\nfiling-service 1 <none>\ntax-engine 2 1\nparked 0 <none>\n';
  assert.deepEqual(notReady(text), ['filing-service 0/1', 'tax-engine 1/2']);
});
