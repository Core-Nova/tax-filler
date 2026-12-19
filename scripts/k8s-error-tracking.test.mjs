import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LABEL, checkBuilt, checkPatchTargets, parseObjects } from './lib/k8s-error-tracking.mjs';

const dsn = (key) => ({
  name: 'ERROR_TRACKING_DSN',
  valueFrom: { secretKeyRef: { name: 'app-credentials', key, optional: true } },
});
const deployment = (name, env, labels = { app: name }) => ({
  kind: 'Deployment',
  metadata: { name },
  spec: { template: { metadata: { labels }, spec: { containers: [{ env }] } } },
});
const ctx = {
  envName: 'prod',
  kotlin: { 'x-service': 'X_FLAGS_ENABLED', 'y-service': null },
  workers: ['document-worker-bg'],
  bffKey: 'B',
  documentKey: 'D',
  kotlinKey: 'K',
  baseFlags: () => ['a.one'],
};
const good = () => [
  deployment('bff', [dsn('B')]),
  deployment('document-service', [dsn('D'), { name: 'ERROR_TRACKING_ENVIRONMENT', value: 'prod' }]),
  deployment(
    'document-worker-bg',
    [dsn('D'), { name: 'ERROR_TRACKING_ENVIRONMENT', value: 'prod' }],
    {
      'taxfiller.io/scan-country': 'BG',
    },
  ),
  ...['x-service', 'y-service'].map((n) =>
    deployment(n, [dsn('K'), { name: 'ERROR_TRACKING_ENVIRONMENT', value: 'prod' }], {
      app: n,
      [LABEL]: 'true',
    }),
  ),
  {
    kind: 'ConfigMap',
    metadata: { name: 'x-service-config' },
    data: { X_FLAGS_ENABLED: 'a.one,ops.error_reporting', TAXFILLER_ENVIRONMENT: 'prod' },
  },
];

test('a correct build has no problems', () => {
  assert.deepEqual(checkBuilt(good(), ctx), []);
});

test('each defect is reported', () => {
  const noLabel = good();
  delete noLabel[3].spec.template.metadata.labels[LABEL];
  assert.match(checkBuilt(noLabel, ctx).join('\n'), /x-service: pod label/);
  const wrongKey = good();
  wrongKey[0].spec.template.spec.containers[0].env = [dsn('OTHER')];
  assert.match(
    checkBuilt(wrongKey, ctx).join('\n'),
    /bff: ERROR_TRACKING_DSN is not the optional key/,
  );
  const dropped = good();
  dropped[5].data.X_FLAGS_ENABLED = 'ops.error_reporting';
  assert.match(checkBuilt(dropped, ctx).join('\n'), /lacks a\.one/);
  const twice = good();
  twice[1].spec.template.spec.containers[0].env.push(dsn('D'));
  assert.match(checkBuilt(twice, ctx).join('\n'), /appears 2 times/);
  assert.match(checkBuilt(good().slice(1), ctx).join('\n'), /bff: no Deployment/);
});

test('a patch whose target is not in the build is reported', () => {
  const k = {
    patches: [
      { target: { kind: 'Deployment', name: 'bff' } },
      { target: { kind: 'Deployment', name: 'ghost' } },
    ],
  };
  assert.deepEqual(checkPatchTargets(k, good()), [
    'patch targets Deployment/ghost, not in the built manifests',
  ]);
  assert.equal(parseObjects('a: 1\n---\nb: 2\n').length, 2);
});
