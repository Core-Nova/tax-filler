import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRolloutArgs } from './rollout-args.mjs';

test('no arguments: the local-vm namespace and no extra environment', () => {
  assert.deepEqual(parseRolloutArgs([]), { namespace: 'taxfiller', env: {} });
});

test('prod namespace brings its own host and Mailpit namespace', () => {
  const { namespace, env } = parseRolloutArgs(['taxfiller-prod']);
  assert.equal(namespace, 'taxfiller-prod');
  assert.equal(env.E2E_ROLLOUT_URL, 'https://prod.taxfiller.localhost');
  assert.equal(env.E2E_MAILPIT_NS, 'taxfiller-prod-data');
});

test('options map to the variables the walk and the restart script read', () => {
  const { env } = parseRolloutArgs(
    [
      'taxfiller-prod',
      '--anonymous',
      '--only',
      'bff,client',
      '--rounds',
      '2',
      '--minutes',
      '4',
      '--url',
      'https://x.example.test/',
    ],
    {},
  );
  assert.equal(env.E2E_ROLLOUT_ANONYMOUS, '1');
  assert.equal(env.ROLLOUT_ONLY, 'bff client');
  assert.equal(env.ROLLOUT_ROUNDS, '2');
  assert.equal(env.E2E_ROLLOUT_MINUTES, '4');
  assert.equal(env.E2E_ROLLOUT_URL, 'https://x.example.test');
});

test('bad input is refused', () => {
  assert.throws(() => parseRolloutArgs(['Bad_NS']), /namespace/);
  assert.throws(() => parseRolloutArgs(['--rounds', '0']), /rounds/);
  assert.throws(() => parseRolloutArgs(['--rounds']), /needs a value/);
  assert.throws(() => parseRolloutArgs(['--only', 'bff;rm']), /--only/);
  assert.throws(() => parseRolloutArgs(['--url', 'ftp://x']), /--url/);
  assert.throws(() => parseRolloutArgs(['--nope']), /unknown option/);
  assert.throws(() => parseRolloutArgs(['a', 'b']), /unexpected/);
});
