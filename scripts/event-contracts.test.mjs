import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  checkEventContracts,
  createEventValidator,
  eventContractProblems,
  loadCatalogue,
  messageIndex,
  sample,
  sampleProblems,
} from './event-contracts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ID = '3f2b8c1e-5d4a-4b7e-9a10-0c1d2e3f4a5b';

const small = (schema) => ({
  channels: { one: { address: 'x.one', messages: { m: { $ref: '#/components/messages/One' } } } },
  components: {
    messages: { One: { payload: { $ref: '#/components/schemas/One' } } },
    schemas: { One: schema },
  },
});

const good = {
  type: 'object',
  required: ['eventId', 'count'],
  properties: {
    schemaVersion: { type: 'integer', minimum: 1 },
    eventId: { type: 'string', format: 'uuid' },
    count: { type: 'integer' },
  },
};

test('the real catalogue has a schema every sample payload satisfies', () => {
  assert.deepEqual(checkEventContracts(ROOT), []);
});

// TP05: services that publish nothing but access decisions (audit-service records its own without a bus;
// insights-service and tax-engine write audit.decision.v1 through libs/messaging) build the record with the shared
// builders, and each builder's own test checks it produces `expect.record` of every case below. Validating those
// records against the catalogue is the producer test of audit.decision.v1 for every language at once.
test('every shared decision record example satisfies audit.decision.v1', () => {
  const file = join(ROOT, 'contracts/permissions/decision-records.yaml');
  const { cases } = parse(readFileSync(file, 'utf8'));
  const validator = createEventValidator(loadCatalogue(ROOT));
  assert.ok(cases.length > 10);
  for (const { name, expect } of cases) {
    assert.deepEqual(validator.validate('audit.decision.v1', expect.record), [], name);
  }
});

test('every channel of the real catalogue resolves to a payload schema', () => {
  const catalogue = loadCatalogue(ROOT);
  const index = messageIndex(catalogue);
  assert.ok(index.length > 50);
  assert.deepEqual(
    index.filter((entry) => !entry.schema || !catalogue.components.schemas[entry.schema]),
    [],
  );
});

test('the validator accepts a real-shaped payload and names what is wrong with another', () => {
  const validator = createEventValidator(loadCatalogue(ROOT));
  const ok = { eventId: ID, occurredAt: '2027-01-10T08:00:00Z', userId: ID, method: 'password' };
  assert.deepEqual(validator.validate('user.registered', ok), []);
  assert.deepEqual(
    validator.validate('user.registered', { ...ok, extra: true, schemaVersion: 2 }),
    [],
  );
  assert.match(validator.validate('user.registered', { ...ok, userId: 'nope' }).join(), /userId/);
  assert.match(validator.validate('user.registered', { ...ok, method: 'sms' }).join(), /method/);
  assert.match(validator.validate('no.such.subject', ok)[0], /not a channel/);
  const missing = { ...ok };
  delete missing.occurredAt;
  assert.match(validator.validate('user.registered', missing).join(), /occurredAt/);
});

test('allOf payloads (document events) are checked through their base', () => {
  const validator = createEventValidator(loadCatalogue(ROOT));
  const failed = {
    documentId: ID,
    ownerId: 'u',
    caseId: 'c',
    taxYear: 2026,
    actorId: 'u',
    status: 'failed',
  };
  assert.match(validator.validate('document.failed', failed).join(), /reason/);
  assert.deepEqual(validator.validate('document.failed', { ...failed, reason: 'unreadable' }), []);
});

test('a sample is built from required fields, enums, formats and patterns', () => {
  const schemas = {
    A: {
      type: 'object',
      required: ['id', 'when', 'kind', 'cc', 'list', 'maybe'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        when: { type: 'string', format: 'date-time' },
        kind: { type: 'string', enum: ['a', 'b'] },
        cc: { type: 'string', pattern: '^[A-Z]{2}$' },
        list: { type: 'array', minItems: 1, items: { type: 'integer' } },
        maybe: { type: ['string', 'null'] },
        optional: { type: 'string' },
      },
    },
  };
  const value = sample({ $ref: '#/components/schemas/A' }, schemas);
  assert.deepEqual(Object.keys(value), ['id', 'when', 'kind', 'cc', 'list', 'maybe']);
  assert.equal(value.kind, 'a');
  assert.equal(value.cc, 'BG');
  assert.deepEqual(value.list, [1]);
});

test('a well-formed schema passes', () => {
  assert.deepEqual(eventContractProblems(small(good), { 'x.one': 1 }), []);
});

test('a schema without schemaVersion is reported', () => {
  const properties = { ...good.properties };
  delete properties.schemaVersion;
  assert.match(
    eventContractProblems(small({ ...good, properties })).join(),
    /no schemaVersion property/,
  );
});

test('a schema that forbids unknown fields is reported', () => {
  const problems = eventContractProblems(small({ ...good, additionalProperties: false }));
  assert.match(problems.join(), /additionalProperties: false/);
});

test('a message without a payload schema is reported', () => {
  const catalogue = small(good);
  catalogue.components.messages.One.payload = { $ref: '#/components/schemas/Missing' };
  assert.match(eventContractProblems(catalogue).join(), /no payload under components\/schemas/);
});

test('a pattern without a sample is reported', () => {
  const odd = { ...good, required: [...good.required, 'code'] };
  odd.properties = { ...good.properties, code: { type: 'string', pattern: '^zz$' } };
  assert.match(eventContractProblems(small(odd)).join(), /no sample for pattern/);
});

test('captured payloads are validated by subject', () => {
  const catalogue = loadCatalogue(ROOT);
  const valid = { eventId: ID, occurredAt: '2027-01-10T08:00:00Z', userId: ID };
  const files = [
    { name: 'a.json', content: { subject: 'user.verified', payload: { eventId: 'bad' } } },
    { name: 'b.json', content: { subject: 'user.verified', payload: valid } },
  ];
  const problems = sampleProblems(catalogue, files);
  assert.ok(problems.length > 0);
  assert.ok(problems.every((p) => p.startsWith('a.json')));
});
