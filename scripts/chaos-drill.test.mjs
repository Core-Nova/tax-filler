import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRILLS, ENVS, notReady, parseArgs } from './chaos-drill.mjs';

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

test('prod needs --yes-prod, also for a dry run', () => {
  assert.match(parseArgs(['--env', 'prod', '--drill', 'pod', '--dry-run']).error, /refused/);
  assert.equal(
    parseArgs(['--env', 'prod', '--drill', 'pod', '--yes-prod']).namespace,
    'taxfiller-prod',
  );
});

test('every environment has a namespace the shell runner accepts', () => {
  for (const e of Object.values(ENVS))
    assert.match(e.namespace, /^taxfiller(-dev|-staging|-prod)?$/);
});

test('notReady lists workloads below their wanted replicas and ignores parked ones', () => {
  const text = 'bff 2 2\nfiling-service 1 <none>\ntax-engine 2 1\nparked 0 <none>\n';
  assert.deepEqual(notReady(text), ['filing-service 0/1', 'tax-engine 1/2']);
});
