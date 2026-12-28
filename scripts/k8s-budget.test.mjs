// S20: the static memory budget (pure parts: quantities, replicas and HPA, LimitRange defaults, combinations,
// unpark decision, environment states, argument parsing). Made-up manifests, no cluster, no kubectl.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  envStates,
  fitTable,
  fitText,
  fixedItem,
  parkMessage,
  parseMemory,
  parseParkArgs,
  runningEnvs,
  stateText,
  subsets,
  sumItems,
  totalOf,
  unparkDecision,
  vmMibFrom,
  DEFAULT_VM_GB,
  workloadsOf,
} from './lib/k8s-budget.mjs';

const container = (request, limit) => ({
  name: 'c',
  resources: {
    requests: request ? { memory: request } : {},
    limits: limit ? { memory: limit } : {},
  },
});
const workload = (kind, name, namespace, containers, replicas) => ({
  kind,
  metadata: { name, namespace },
  spec: { ...(replicas === undefined ? {} : { replicas }), template: { spec: { containers } } },
});
const hpa = (name, namespace, minReplicas, kind = 'Deployment') => ({
  kind: 'HorizontalPodAutoscaler',
  metadata: { name, namespace },
  spec: { scaleTargetRef: { kind, name }, ...(minReplicas === undefined ? {} : { minReplicas }) },
});

test('parseMemory reads binary and decimal quantities into MiB', () => {
  assert.equal(parseMemory('256Mi'), 256);
  assert.equal(parseMemory('1Gi'), 1024);
  assert.equal(parseMemory('1.5Gi'), 1536);
  assert.equal(parseMemory('1048576Ki'), 1024);
  assert.equal(parseMemory('1048576'), 1);
  assert.ok(Math.abs(parseMemory('128M') - 122.07) < 0.01);
  assert.equal(parseMemory(undefined), undefined);
  assert.equal(parseMemory('lots'), undefined);
});

test('a workload costs its containers times its replicas, sidecars included', () => {
  const [w] = workloadsOf([
    workload('Deployment', 'bff', 'a', [container('100Mi', '200Mi'), container('50Mi', '64Mi')], 3),
  ]);
  assert.deepEqual([w.replicas, w.requestMib, w.limitMib, w.unsized], [3, 450, 792, 0]);
});

test('a missing replica count is one; Jobs, Services and other kinds are not counted', () => {
  const list = workloadsOf([
    workload('StatefulSet', 'db', 'a', [container('512Mi', '1Gi')]),
    {
      kind: 'Job',
      metadata: { name: 'j' },
      spec: { template: { spec: { containers: [container('1Gi')] } } },
    },
    { kind: 'Service', metadata: { name: 's' } },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].requestMib, 512);
});

test('an HPA minReplicas replaces the replica count, only for its own target and namespace', () => {
  const list = workloadsOf([
    workload('Deployment', 'bff', 'prod', [container('100Mi', '200Mi')], 1),
    workload('Deployment', 'client', 'prod', [container('100Mi', '200Mi')], 1),
    workload('Deployment', 'bff', 'dev', [container('100Mi', '200Mi')], 1),
    hpa('bff', 'prod', 2),
  ]);
  assert.deepEqual(
    list.map((w) => w.replicas),
    [2, 1, 1],
  );
  assert.equal(
    workloadsOf([workload('Deployment', 'x', 'p', [container('10Mi')], 4), hpa('x', 'p')])[0]
      .replicas,
    1,
  );
});

test('a request defaults to the LimitRange default request, then to the limit; without any it is counted as unsized', () => {
  const limitRange = {
    kind: 'LimitRange',
    metadata: { namespace: 'a' },
    spec: {
      limits: [
        { type: 'Container', defaultRequest: { memory: '64Mi' }, default: { memory: '128Mi' } },
      ],
    },
  };
  const list = workloadsOf([
    limitRange,
    workload('Deployment', 'only-limit', 'a', [container(undefined, '300Mi')]),
    workload('Deployment', 'nothing', 'a', [container()]),
    workload('Deployment', 'bare', 'b', [container()], 2),
  ]);
  const by = Object.fromEntries(list.map((w) => [w.name, w]));
  assert.deepEqual([by['only-limit'].requestMib, by['only-limit'].limitMib], [64, 300]);
  assert.deepEqual([by.nothing.requestMib, by.nothing.limitMib, by.nothing.unsized], [64, 128, 0]);
  assert.deepEqual([by.bare.requestMib, by.bare.unsized], [0, 2]);
});

test('totals and fixed items add up', () => {
  const t = totalOf(
    workloadsOf([workload('Deployment', 'a', 'n', [container('100Mi', '300Mi')], 2)]),
  );
  assert.deepEqual(t, { pods: 2, requestMib: 200, limitMib: 600, unsized: 0 });
  const s = sumItems([t, fixedItem(1000)]);
  assert.deepEqual([s.pods, s.requestMib, s.limitMib], [2, 1200, 1600]);
});

test('subsets lists every non-empty combination, smallest first', () => {
  const s = subsets(['a', 'b', 'c']);
  assert.equal(s.length, 7);
  assert.deepEqual(s[0], ['a']);
  assert.deepEqual(s.at(-1), ['a', 'b', 'c']);
});

const envs = {
  small: { pods: 1, requestMib: 4000, limitMib: 9000, unsized: 0 },
  big: { pods: 1, requestMib: 8000, limitMib: 12000, unsized: 0 },
};
const base = { pods: 0, requestMib: 2000, limitMib: 2000, unsized: 0 };

test('fitTable judges on requests and flags limits that would not fit', () => {
  const rows = fitTable({ envs, base, vmMib: 15 * 1024 });
  const by = Object.fromEntries(rows.map((r) => [r.names.join('+'), r]));
  assert.equal(by.small.fits, true);
  assert.equal(by.small.worstOk, true);
  assert.equal(by.big.fits, true);
  assert.equal(by.big.worstOk, true);
  assert.equal(by['small+big'].requestMib, 14000);
  assert.equal(by['small+big'].fits, true);
  assert.equal(by['small+big'].worstOk, false);
  const tight = fitTable({ envs, base, vmMib: 13 * 1024 });
  assert.equal(tight.find((r) => r.names.length === 2).fits, false);
  assert.match(fitText(tight, 13 * 1024), /small \+ big\s+\S+\s+\S+\s+NO/);
});

test('unparkDecision adds the running environments and the target, once', () => {
  const ok = unparkDecision({ env: 'small', running: [], envs, base, vmMib: 15 * 1024 });
  assert.equal(ok.ok, true);
  assert.match(ok.message, /budget ok/);
  const no = unparkDecision({ env: 'small', running: ['big'], envs, base, vmMib: 12 * 1024 });
  assert.equal(no.ok, false);
  assert.equal(no.needMib, 14000);
  assert.match(no.message, /refusing to unpark small: big \+ small/);
  assert.match(no.message, /--force/);
  const again = unparkDecision({ env: 'big', running: ['big'], envs, base, vmMib: 12 * 1024 });
  assert.equal(again.needMib, 10000);
  assert.equal(again.ok, true);
});

test('envStates tells running, parked, stopped and absent apart', () => {
  const ns = { a: ['a', 'a-data'], b: ['b', 'b-data'], c: ['c'], d: ['d'] };
  const lines = [
    'a bff 2 ',
    'a-data db 0 1',
    'b bff 0 2',
    'b-data db 0 1',
    'c bff 0 ',
    'other x 3 ',
  ];
  assert.deepEqual(envStates(lines, ns), { a: 'running', b: 'parked', c: 'stopped', d: 'absent' });
  assert.deepEqual(runningEnvs(lines, ns), ['a']);
});

test('parseParkArgs, vmMibFrom, parkMessage and stateText', () => {
  assert.deepEqual(parseParkArgs(['unpark', 'staging', '--force']), {
    mode: 'unpark',
    env: 'staging',
    force: true,
    check: false,
  });
  assert.equal(parseParkArgs(['--check', 'unpark', 'dev']).check, true);
  assert.equal(vmMibFrom(undefined, undefined), DEFAULT_VM_GB * 1024);
  assert.equal(vmMibFrom(undefined, '22'), 22 * 1024);
  assert.equal(vmMibFrom('22.5', '15'), 22.5 * 1024);
  assert.throws(() => vmMibFrom('abc', undefined), /positive number/);
  assert.throws(() => vmMibFrom('0', undefined), /positive number/);
  assert.match(
    parkMessage('big', envs),
    /freed by parking big: 7\.8 GiB requests \(11\.7 GiB limits\)/,
  );
  assert.match(parkMessage('nope', envs), /no static budget/);
  assert.match(stateText({ big: 'parked' }, envs), /big\s+parked\s+7\.8 GiB/);
});

test('without a LimitRange a request defaults to the limit', () => {
  const [w] = workloadsOf([workload('Deployment', 'x', 'n', [container(undefined, '300Mi')])]);
  assert.deepEqual([w.requestMib, w.limitMib], [300, 300]);
});

test('k8s-park.mjs starts: without an environment it prints its usage and changes nothing', () => {
  const script = fileURLToPath(new URL('./k8s-park.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /usage: k8s-park\.mjs park\|unpark dev\|staging\|prod\|local-vm/);
});
