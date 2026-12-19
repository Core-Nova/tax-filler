import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const config = read('deploy/platform/ingress-nginx/controller-config.yaml');
const value = (key) => new RegExp(`^  ${key}: '(.*)'$`, 'm').exec(config)?.[1];

test('the ingress controller compresses with gzip and brotli', () => {
  assert.equal(value('use-gzip'), 'true');
  assert.equal(value('enable-brotli'), 'true');
  assert.match(config, /name: ingress-nginx-controller\n {2}namespace: ingress-nginx/);
});

test('JSON is compressed and event streams and binary bodies are not', () => {
  for (const key of ['gzip-types', 'brotli-types']) {
    const types = value(key).split(' ');
    assert.ok(types.includes('application/json'), `${key} has JSON`);
    assert.ok(!types.includes('text/event-stream'), `${key} leaves SSE alone`);
    assert.ok(
      !types.includes('*') && !types.some((t) => /^(image\/(png|jpeg)|application\/pdf)/.test(t)),
      key,
    );
  }
});

test('the event stream Ingress still has buffering off and the install script applies the config', () => {
  assert.match(
    read('deploy/k8s/base/apps/ingress/ingress.yaml'),
    /taxfiller-events[\s\S]*proxy-buffering: 'off'/,
  );
  assert.match(
    read('scripts/vm-k8s-install.sh'),
    /kubectl apply -f .*ingress-nginx\/controller-config\.yaml/,
  );
});
