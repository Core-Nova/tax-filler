import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkEventVersions, eventVersionProblems } from './event-versions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const catalogue = {
  channels: { a: { address: 'x.one', messages: { m: { $ref: '#/components/messages/One' } } } },
  components: { messages: { One: { 'x-schema-version': 2 } } },
};

test('the real versions table matches the catalogue', () => {
  assert.deepEqual(checkEventVersions(ROOT), []);
});

test('matching versions pass', () => {
  assert.deepEqual(eventVersionProblems({ events: { 'x.one': 2 } }, catalogue), []);
});

test('a channel without a version, a stray version and a differing message are reported', () => {
  assert.equal(eventVersionProblems({ events: {} }, catalogue).length, 1);
  assert.match(
    eventVersionProblems({ events: { 'x.one': 2, 'x.two': 1 } }, catalogue)[0],
    /x.two is not a channel/,
  );
  assert.match(
    eventVersionProblems({ events: { 'x.one': 1 } }, catalogue)[0],
    /x-schema-version 2, expected 1/,
  );
});
