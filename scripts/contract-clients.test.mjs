// F02: the typed Kotlin clients generator (scripts/contract-clients.mjs). Run by `pnpm contracts:check`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { collect, differences, kotlinHops, parseRoute, render } from './contract-clients.mjs';
import { KotlinModel, renderClass } from './lib/kotlin-model.mjs';
import { loadCallMap } from './lib/service-calls.mjs';
import { parse } from 'yaml';

test('routes of the call map are read as verb and path, suffixes appended to the last path', () => {
  assert.deepEqual(parseRoute('GET /v1/cases/{id}, /missing, /details/children'), [
    { verb: 'GET', path: '/v1/cases/{id}' },
    { verb: 'GET', path: '/v1/cases/{id}/missing' },
    { verb: 'GET', path: '/v1/cases/{id}/details/children' },
  ]);
  assert.deepEqual(parseRoute('GET /v1/clients/{id}, POST /v1/entities'), [
    { verb: 'GET', path: '/v1/clients/{id}' },
    { verb: 'POST', path: '/v1/entities' },
  ]);
  assert.equal(parseRoute('*'), null);
  assert.equal(parseRoute('the web app (static files)'), null);
});

test('every Kotlin hop with a token is an operation of its target contract', () => {
  const map = loadCallMap();
  assert.ok(kotlinHops(map).length > 0);
  assert.ok(
    kotlinHops(map).every((h) => h.from !== 'bff'),
    'the BFF uses packages/api-types',
  );
  assert.deepEqual(collect(map).problems, []);
});

test('a hop whose route the contract does not have fails, naming the hop', () => {
  const map = {
    calls: [
      {
        id: 'x',
        from: 'filing-service',
        to: 'tax-engine',
        auth: 'user',
        route: 'GET /v1/no/such/route',
      },
      { id: 'y', from: 'filing-service', to: 'no-such-service', auth: 'user', route: 'GET /v1/a' },
      { id: 'z', from: 'filing-service', to: 'tax-engine', auth: 'user', route: '*' },
    ],
  };
  const { problems } = collect(map);
  assert.equal(problems.length, 3);
  assert.match(
    problems[0],
    /^x: GET \/v1\/no\/such\/route is not an operation of contracts\/openapi\/tax-engine.yaml/,
  );
  assert.match(problems[1], /^y: no contract/);
  assert.match(problems[2], /^z: route/);
});

test('drift is found: a changed, a missing and a stale file', () => {
  const fresh = new Map([
    ['a/A.kt', 'one'],
    ['a/B.kt', 'two'],
  ]);
  const onDisk = new Map([
    ['a/A.kt', 'changed by hand'],
    ['a/C.kt', 'old'],
  ]);
  const problems = differences(fresh, onDisk).join('\n');
  assert.match(problems, /A\.kt is out of date/);
  assert.match(problems, /B\.kt is missing/);
  assert.match(problems, /C\.kt is not generated \(stale\)/);
  assert.deepEqual(differences(fresh, new Map(fresh)), []);
});

/** Reads a contract; tax-engine's `Deadline` gets one more required field. */
function withExtraField(full) {
  const doc = parse(readFileSync(full, 'utf8'));
  if (full.endsWith('tax-engine.yaml')) {
    doc.components.schemas.Deadline.required.push('extra');
    doc.components.schemas.Deadline.properties.extra = { type: 'string' };
  }
  return doc;
}

test('a changed contract changes the generated code', () => {
  const map = loadCallMap();
  const before = render(collect(map).targets);
  const drift = differences(render(collect(map, undefined, withExtraField).targets), before);
  assert.deepEqual(drift, [
    'libs/contract-clients/src/main/kotlin/bg/taxfiller/contracts/taxengine/Deadline.kt is out of date',
  ]);
});

const DOC = {
  components: {
    schemas: {
      Money: { type: 'object', required: ['amount'], properties: { amount: { type: 'string' } } },
      Code: { type: 'string', enum: ['a', 'b'] },
      Base: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'string', format: 'uuid' } },
      },
      Answers: { type: 'object', additionalProperties: { type: 'string' } },
      Thing: {
        allOf: [
          { $ref: '#/components/schemas/Base' },
          {
            type: 'object',
            required: ['due', 'rate', 'note', 'code', 'money', 'labels'],
            properties: {
              due: { type: 'string', format: 'date' },
              rate: { type: 'number' },
              count: { type: 'integer', format: 'int64' },
              note: { type: ['string', 'null'] },
              code: { $ref: '#/components/schemas/Code' },
              money: { oneOf: [{ type: 'null' }, { $ref: '#/components/schemas/Money' }] },
              labels: { type: 'object', additionalProperties: { type: 'string' } },
              extra: { type: 'object' },
              answers: { allOf: [{ $ref: '#/components/schemas/Answers' }], description: 'd' },
              'with-dash': { type: 'boolean' },
              in: {
                type: 'array',
                items: { type: 'object', properties: { x: { type: 'integer' } } },
              },
            },
          },
        ],
      },
    },
  },
};

test('schemas become Kotlin types: decimal money, dates, open enums as strings, nullability from the contract', () => {
  const model = new KotlinModel(DOC, 'demo.yaml');
  assert.equal(model.typeOf({ $ref: '#/components/schemas/Thing' }, 'X'), 'Thing');
  const text = renderClass(model.classes.get('Thing'), 'bg.taxfiller.contracts.demo', '// header');
  for (const line of [
    'val id: UUID,',
    'val due: LocalDate,',
    'val rate: BigDecimal,',
    'val count: Long? = null,',
    'val note: String?,',
    'val code: String,',
    'val money: Money?,',
    'val labels: Map<String, String>,',
    'val extra: Map<String, Any?>? = null,',
    'val answers: Map<String, String>? = null,',
    '@param:JsonProperty("with-dash") val withDash: Boolean? = null,',
    'val `in`: List<ThingInItem>? = null,',
  ])
    assert.ok(text.includes(line), `${line}\n${text}`);
  assert.ok(model.classes.has('Money') && model.classes.has('ThingInItem'));
  assert.ok(
    text.indexOf('import com.fasterxml') < text.indexOf('import java.math.BigDecimal'),
    'ktlint import order',
  );
});
