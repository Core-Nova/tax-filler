// OP05: canary releases in the overlay generator. Default emits nothing new; with `canary: ['bff']` in prod the overlay
// gets canary.yaml, the HPA targets the Rollout and the PDB still matches its pods; wrong names and environments are refused.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAllDocuments } from 'yaml';
import { CANARY_PROFILES, canaryServices, hpaTarget } from './lib/k8s-canary.mjs';
import {
  ENVS,
  canaryPreviewEnv,
  files,
  namespacesByMode,
  policyCopies,
} from './k8s-gen-overlays.mjs';
import { readFileSync } from 'node:fs';

const docs = (text) => parseAllDocuments(text).map((d) => d.toJS());
const withCanary = (extra) => ({ ...ENVS.prod, canary: ['bff'], ...extra });
const KNOWN = ['bff', 'client', 'identity-service', 'filing-service'];

test('the committed environments canary nothing: no canary file, HPA and PDB target the Deployments', () => {
  for (const [name, env] of Object.entries(ENVS)) {
    assert.deepEqual(canaryServices(env, KNOWN), [], name);
    const out = files(name, env);
    assert.equal(out['apps/canary.yaml'], undefined, name);
    assert.doesNotMatch(out['apps/kustomization.yaml'], /canary/);
    if (out['apps/hpa.yaml']) {
      assert.doesNotMatch(out['apps/hpa.yaml'], /Rollout/);
      assert.match(
        out['apps/hpa.yaml'],
        /scaleTargetRef: \{ apiVersion: apps\/v1, kind: Deployment, name: bff \}/,
      );
    }
  }
});

test('prod is shipped with an empty canary set and no Prometheus analysis', () => {
  assert.deepEqual(ENVS.prod.canary, []);
  assert.equal(ENVS.prod.canaryPrometheus, false);
});

test('canary for bff in prod emits the Rollout, two Services, the probe template and a NetworkPolicy', () => {
  const out = files('prod', withCanary());
  assert.match(out['apps/kustomization.yaml'], /^ {2}- canary\.yaml$/m);
  const byKind = Object.groupBy(docs(out['apps/canary.yaml']), (d) => d.kind);
  assert.deepEqual(Object.keys(byKind).sort(), [
    'AnalysisTemplate',
    'NetworkPolicy',
    'Rollout',
    'Service',
  ]);
  assert.deepEqual(
    byKind.Service.map((s) => s.metadata.name),
    ['bff-stable', 'bff-canary'],
  );
  assert.equal(byKind.AnalysisTemplate.length, 1, 'no Prometheus template by default');
  const [rollout] = byKind.Rollout;
  assert.equal(rollout.spec.workloadRef.kind, 'Deployment');
  assert.equal(rollout.spec.workloadRef.name, 'bff');
  assert.equal(rollout.spec.workloadRef.scaleDown, 'onsuccess');
  assert.equal(
    rollout.spec.template,
    undefined,
    'the Deployment stays the source of the pod template',
  );
  assert.equal(rollout.spec.strategy.canary.maxUnavailable, 0);
  assert.equal(
    rollout.spec.strategy.canary.trafficRouting,
    undefined,
    'bff has no Ingress of its own: replica weights',
  );
});

test('the steps are 25, pause, analysis, 50, pause, analysis, 100', () => {
  const [rollout] = docs(files('prod', withCanary())['apps/canary.yaml']).filter(
    (d) => d.kind === 'Rollout',
  );
  const steps = rollout.spec.strategy.canary.steps.map(
    (s) => Object.keys(s)[0] + ':' + (s.setWeight ?? ''),
  );
  assert.deepEqual(steps, [
    'setWeight:25',
    'pause:',
    'analysis:',
    'setWeight:50',
    'pause:',
    'analysis:',
    'setWeight:100',
  ]);
  for (const s of rollout.spec.strategy.canary.steps.filter((x) => x.analysis)) {
    assert.deepEqual(s.analysis.templates, [{ templateName: 'bff-canary-probe' }]);
  }
});

test('the probe template checks health and a smoke path of the canary Service of the prod namespace', () => {
  const t = docs(files('prod', withCanary())['apps/canary.yaml']).find(
    (d) => d.metadata.name === 'bff-canary-probe',
  );
  const urls = t.spec.metrics.map((m) => m.provider.web.url);
  assert.deepEqual(urls, [
    `http://bff-canary.taxfiller-prod.svc:8080${CANARY_PROFILES.bff.healthPath}`,
    `http://bff-canary.taxfiller-prod.svc:8080${CANARY_PROFILES.bff.smokePath}`,
  ]);
  for (const m of t.spec.metrics) {
    assert.ok(m.count >= 5 && m.failureLimit <= 1 && m.consecutiveErrorLimit <= 2, m.name);
  }
});

test('the HPA scales the Rollout and the PDB still selects the pods of the Rollout', () => {
  const out = files('prod', withCanary());
  const hpa = docs(out['apps/hpa.yaml']).find((d) => d.metadata.name === 'bff');
  assert.deepEqual(hpa.spec.scaleTargetRef, {
    apiVersion: 'argoproj.io/v1alpha1',
    kind: 'Rollout',
    name: 'bff',
  });
  const others = docs(out['apps/hpa.yaml']).filter((d) => d.metadata.name !== 'bff');
  assert.ok(others.every((d) => d.spec.scaleTargetRef.kind === 'Deployment'));
  const pdb = docs(out['apps/pdb.yaml']).find((d) => d.metadata.name === 'bff');
  const [rollout] = docs(out['apps/canary.yaml']).filter((d) => d.kind === 'Rollout');
  assert.deepEqual(pdb.spec.selector.matchLabels, rollout.spec.selector.matchLabels);
  assert.ok(
    pdb.spec.minAvailable < rollout.spec.replicas,
    'an abort or drain can always remove one pod',
  );
  assert.equal(hpaTarget(withCanary(), 'client').kind, 'Deployment');
});

test('only the canaried service changes: the other overlay files stay byte for byte', () => {
  const plain = files('prod', ENVS.prod);
  const canary = files('prod', withCanary());
  for (const [file, text] of Object.entries(plain)) {
    if (['apps/kustomization.yaml', 'apps/hpa.yaml'].includes(file)) continue;
    assert.equal(canary[file], text, file);
  }
  assert.notEqual(canary['apps/hpa.yaml'], plain['apps/hpa.yaml']);
});

test('canaryPrometheus adds a second template and passes the canary hash to it', () => {
  const out = docs(files('prod', withCanary({ canaryPrometheus: true }))['apps/canary.yaml']);
  const prom = out.find((d) => d.metadata.name === 'bff-canary-prometheus');
  assert.deepEqual(
    prom.spec.metrics.map((m) => m.name),
    ['success-rate', 'latency-p95'],
  );
  assert.match(prom.spec.metrics[0].provider.prometheus.query, /namespace="taxfiller-prod"/);
  const rollout = out.find((d) => d.kind === 'Rollout');
  const step = rollout.spec.strategy.canary.steps.find((s) => s.analysis);
  assert.equal(step.analysis.templates.length, 2);
  assert.deepEqual(step.analysis.args[0].valueFrom, { podTemplateHashValue: 'Latest' });
});

test('invalid canary sets are refused', () => {
  assert.throws(() => canaryServices(withCanary({ canary: ['nope'] }), KNOWN), /not a service/);
  assert.throws(
    () => canaryServices(withCanary({ canary: ['identity-service'] }), KNOWN),
    /cannot be canaried/,
  );
  assert.throws(() => canaryServices(withCanary({ canary: ['bff', 'bff'] }), KNOWN), /twice/);
  assert.throws(() => canaryServices(withCanary({ canary: 'bff' }), KNOWN), /list/);
  assert.throws(
    () => canaryServices({ ...ENVS.dev, canary: ['bff'] }, KNOWN),
    /ha and at least 2 replicas/,
  );
  assert.throws(() => files('prod', withCanary({ canary: ['database'] })), /not a service/);
});

test('the preview flags build the prod environment and never touch the committed table', () => {
  assert.equal(canaryPreviewEnv(['node', 'gen']), null);
  assert.deepEqual(canaryPreviewEnv(['n', 'g', '--canary-preview', '/x']).canary, ['bff']);
  const p = canaryPreviewEnv([
    'n',
    'g',
    '--canary-preview',
    '/x',
    '--canary-services',
    'bff',
    '--canary-prometheus',
  ]);
  assert.equal(p.canaryPrometheus, true);
  assert.deepEqual(ENVS.prod.canary, []);
});

test('argo-rollouts is an audit-only namespace and its image is allowed (Kyverno)', () => {
  const source = readFileSync(
    new URL('../deploy/platform/kyverno/policy-src/image-registries.yaml', import.meta.url),
    'utf8',
  );
  assert.match(source, /quay\.io\/argoproj\/argo-rollouts:/);
  const [audit] = policyCopies(source);
  assert.match(audit, /argo-rollouts/);
  assert.ok(!namespacesByMode('Enforce').includes('argo-rollouts'));
});
