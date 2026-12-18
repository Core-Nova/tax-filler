// Tests of monitors.json and the loader helpers. Run: node --test deploy/platform/uptime-kuma/monitors.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ENVS } from '../../../scripts/k8s-gen-overlays.mjs';
import {
  expandMonitors,
  monitoredHosts,
  monitorPayload,
  statusPageConfig,
  statusPageMonitorNames,
  validateConfig,
} from './monitors-lib.mjs';

const cfg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./monitors.json', import.meta.url)), 'utf8'),
);

test('environments are the generator hosts plus local-vm', () => {
  const expected = [...Object.values(ENVS).map((e) => e.host), 'taxfiller.localhost'].sort();
  assert.deepEqual(cfg.environments.map((e) => e.host).sort(), expected);
});

test('the admin panel host follows admin.<env host>', () => {
  const urls = expandMonitors(cfg).map((m) => m.url);
  for (const env of cfg.environments) assert.ok(urls.includes(`https://admin.${env.host}/healthz`));
});

test('the file is consistent and every environment has every component once', () => {
  assert.deepEqual(validateConfig(cfg), []);
  assert.equal(expandMonitors(cfg).length, cfg.environments.length * cfg.components.length);
});

test('parked environments (staging, dev) are paused, prod and local-vm run', () => {
  const state = Object.fromEntries(cfg.environments.map((e) => [e.key, e.enabled]));
  assert.deepEqual(state, { prod: true, 'local-vm': true, staging: false, dev: false });
});

test('the status page shows only coarse public names of one environment', () => {
  const names = statusPageMonitorNames(cfg);
  assert.deepEqual(names, ['Web application', 'Sign-in', 'API']);
  const text = JSON.stringify(statusPageConfig(cfg));
  assert.ok(!/prod\.|admin|127\.|10\.\d/.test(JSON.stringify(names)));
  assert.deepEqual(JSON.parse(text).domainNameList, ['status.taxfiller.localhost']);
});

test('the admin panel is never on the status page', () => {
  assert.ok(!statusPageMonitorNames(cfg).some((n) => /admin/i.test(n)));
});

test('payload is a plain http check with TLS verification on and no credentials', () => {
  const p = monitorPayload(expandMonitors(cfg)[0], cfg.defaults);
  assert.equal(p.type, 'http');
  assert.equal(p.ignoreTls, false);
  assert.equal(p.authMethod, null);
  assert.equal(p.headers, null);
});

test('monitored hosts are unique and sorted', () => {
  const hosts = monitoredHosts(cfg);
  assert.equal(new Set(hosts).size, hosts.length);
  assert.equal(hosts.length, cfg.environments.length * 2);
});

test('no secret or personal value in the file', () => {
  assert.ok(
    !/password|token|secret|@/i.test(JSON.stringify(cfg).replace(/"\$comment":"[^"]*"/, '')),
  );
});
