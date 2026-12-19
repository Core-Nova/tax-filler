import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BASE_URL, k6Command, parseArgs } from './load-k6.mjs';
import { scenariosFrom, stagesFor } from '../perf/lib/vmProfiles.js';

test('a profile alone gets the prod-vm base URL and the anonymous scenario', () => {
  assert.deepEqual(parseArgs(['smoke'], {}), {
    profile: 'smoke',
    baseUrl: DEFAULT_BASE_URL,
    scenarios: 'anon',
    insecure: false,
  });
});

test('options and the environment override the defaults', () => {
  const o = parseArgs(['load', '--scenarios', 'anon,user', '--insecure'], {
    LOAD_BASE_URL: 'https://x.localhost',
  });
  assert.equal(o.baseUrl, 'https://x.localhost');
  assert.equal(o.scenarios, 'anon,user');
  assert.equal(o.insecure, true);
  assert.equal(
    parseArgs(['stress', '--base-url', 'http://localhost:8080'], {}).baseUrl,
    'http://localhost:8080',
  );
});

test('a missing, unknown or extra argument is refused', () => {
  assert.throws(() => parseArgs([], {}), /usage/);
  assert.throws(() => parseArgs(['peak'], {}), /profile must be one of/);
  assert.throws(() => parseArgs(['smoke', 'load'], {}), /unexpected/);
  assert.throws(() => parseArgs(['smoke', '--nope'], {}), /unknown option/);
  assert.throws(() => parseArgs(['smoke', '--scenarios'], {}), /needs a value/);
  assert.throws(() => parseArgs(['smoke', '--base-url', 'prod'], {}), /http/);
});

test('the k6 command passes the profile in the environment and skips TLS checks only on request', () => {
  const plain = k6Command(parseArgs(['smoke'], {}), 'out.json', {
    LOAD_CA_CERT: 'no-such-file.crt',
  });
  assert.ok(plain.args.includes('LOAD_PROFILE=smoke'));
  assert.ok(!plain.args.includes('--insecure-skip-tls-verify'));
  assert.deepEqual(plain.env, {});
  const loose = k6Command(parseArgs(['smoke', '--insecure'], {}), 'out.json', {});
  assert.ok(loose.args.includes('--insecure-skip-tls-verify'));
});

test('profiles scale the user and firm scenarios down but never below one VU', () => {
  assert.deepEqual(stagesFor('smoke', 'firm'), [{ duration: '30s', target: 1 }]);
  assert.equal(stagesFor('stress', 'anon')[3].target, 200);
  assert.equal(stagesFor('load', 'user')[0].target, 6);
  assert.equal(stagesFor('load', 'user')[2].target, 0);
  assert.throws(() => stagesFor('peak', 'anon'), /profile/);
  assert.deepEqual(scenariosFrom('anon, firm,anon'), ['anon', 'firm']);
  assert.throws(() => scenariosFrom('web'), /unknown scenario/);
});
