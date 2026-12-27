// TP05: the event part of the contract tests. Loads contracts/asyncapi/events.yaml, resolves the payload schema of every
// message and checks that
//   - every channel has a message whose payload resolves to a schema that compiles,
//   - every payload schema declares `schemaVersion` (PV15) and does not forbid unknown fields (consumers are tolerant
//     readers; `additionalProperties: false` is a breaking change for them),
//   - a minimal payload built from each schema validates, and the same payload with a required field removed does not.
// The producer-side tests (Kotlin services, document-service) validate the payloads their real builders produce against
// the same schemas; `--samples <dir>` validates captured payloads (`{ "subject": ..., "payload": ... }` files) too.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { parse } from 'yaml';

export const CATALOGUE = 'contracts/asyncapi/events.yaml';
export const VERSIONS = 'contracts/events/versions.yaml';
const SCHEMAS = '#/components/schemas/';
const BASE_ID = 'urn:taxfiller:events';
/** Schemas that may forbid unknown fields: the access decision record's builders share one set of examples. */
const CLOSED_SCHEMAS = new Set(['DecisionRecord']);
const EXTRA_FIELD = 'unknownFieldFromTheFuture';
const UUID = '3f2b8c1e-5d4a-4b7e-9a10-0c1d2e3f4a5b';

/** Example values for the `pattern` keywords the catalogue uses; a new pattern needs a line here. */
export const PATTERN_SAMPLES = {
  '^[A-Z]{2}$': 'BG',
  '^[0-9]{4}-(0[1-9]|1[0-2])$': '2027-01',
  '^[A-Za-z0-9._:-]{8,100}$': 'mail-0001-0001',
  '^mi-[0-9a-f]{32}$': 'mi-0123456789abcdef0123456789abcdef',
  '^[a-z]+:[a-z-]+:[0-9a-f-]{36}$': `conversation:triage-item:${UUID}`,
};

const FORMAT_SAMPLES = {
  uuid: UUID,
  'date-time': '2027-01-10T08:00:00Z',
  date: '2027-01-10',
};

/** ajv-formats is CommonJS: under Node's ES module loader the function is the default export's `default`. */
const addFormats = addFormatsModule.default ?? addFormatsModule;

export function loadCatalogue(root) {
  return parse(readFileSync(join(root, CATALOGUE), 'utf8'));
}

function loadVersions(root) {
  return parse(readFileSync(join(root, VERSIONS), 'utf8'))?.events ?? {};
}

const refName = (ref) =>
  String(ref ?? '')
    .split('/')
    .pop();

/** One entry per channel message: `{ address, message, schema }`, `schema` being the name under components/schemas. */
export function messageIndex(catalogue) {
  const messages = catalogue?.components?.messages ?? {};
  const entries = [];
  for (const channel of Object.values(catalogue?.channels ?? {})) {
    for (const ref of Object.values(channel.messages ?? {})) {
      const message = refName(ref.$ref);
      const payload = messages[message]?.payload?.$ref;
      const schema = payload?.startsWith(SCHEMAS) ? refName(payload) : undefined;
      entries.push({ address: channel.address, message, schema });
    }
  }
  return entries;
}

function newAjv(catalogue) {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
  addFormats(ajv);
  ajv.addSchema({ $id: BASE_ID, components: { schemas: catalogue.components.schemas } });
  return ajv;
}

/**
 * Validators by channel address. `validate(address, payload)` returns the problems (empty when the payload is valid
 * against a message of the channel); an address the catalogue does not know is a problem.
 */
export function createEventValidator(catalogue) {
  const ajv = newAjv(catalogue);
  const byAddress = new Map();
  for (const { address, schema } of messageIndex(catalogue)) {
    if (!schema) continue;
    const list = byAddress.get(address) ?? [];
    list.push({ schema, check: ajv.getSchema(`${BASE_ID}${SCHEMAS}${schema}`) });
    byAddress.set(address, list);
  }
  return {
    addresses: () => [...byAddress.keys()],
    validate(address, payload) {
      const checks = byAddress.get(address);
      if (!checks) return [`${address} is not a channel of ${CATALOGUE}`];
      const failures = [];
      for (const { schema, check } of checks) {
        if (check(payload)) return [];
        failures.push(...check.errors.map((e) => `${schema}${e.instancePath} ${e.message}`));
      }
      return failures;
    },
  };
}

function allOfParts(schema, schemas) {
  if (schema.$ref) return allOfParts(schemas[refName(schema.$ref)], schemas);
  const parts = (schema.allOf ?? []).flatMap((part) => allOfParts(part, schemas));
  return [schema, ...parts];
}

/** The properties and required keys of a schema with `$ref` and `allOf` flattened. */
export function flatten(schema, schemas) {
  const parts = allOfParts(schema, schemas);
  return {
    properties: Object.assign({}, ...parts.map((p) => p.properties ?? {})),
    required: [...new Set(parts.flatMap((p) => p.required ?? []))],
    forbidsExtra: parts.some((p) => p.additionalProperties === false),
  };
}

function sampleString(schema) {
  if (schema.pattern) {
    const value = PATTERN_SAMPLES[schema.pattern];
    if (value === undefined) throw new Error(`no sample for pattern ${schema.pattern}`);
    return value;
  }
  return FORMAT_SAMPLES[schema.format] ?? 'x';
}

function sampleScalar(type, schema) {
  if (type === 'string') return sampleString(schema);
  if (type === 'integer') return Math.max(schema.minimum ?? 1, 1);
  if (type === 'number') return schema.minimum ?? 0.5;
  if (type === 'boolean') return true;
  if (type === 'null') return null;
  return {};
}

/** A minimal instance of [schema]: required fields only, the first enum value, a pattern or format example. */
export function sample(schema, schemas) {
  if (schema.$ref) return sample(schemas[refName(schema.$ref)], schemas);
  if (schema.enum) return schema.enum[0];
  if (schema.allOf || schema.properties || schema.type === 'object') {
    const { properties, required } = flatten(schema, schemas);
    return Object.fromEntries(required.map((key) => [key, sample(properties[key] ?? {}, schemas)]));
  }
  const type = [schema.type].flat().find((t) => t !== 'null') ?? 'null';
  if (type === 'array') {
    const count = schema.minItems ?? 0;
    return Array.from({ length: count }, () => sample(schema.items ?? {}, schemas));
  }
  return sampleScalar(type, schema);
}

function withoutField(payload, key) {
  const copy = { ...payload };
  delete copy[key];
  return copy;
}

function schemaProblems(name, schemas, validator, address, version) {
  const problems = [];
  const { properties, required, forbidsExtra } = flatten(schemas[name], schemas);
  if (!properties.schemaVersion)
    problems.push(`${CATALOGUE}: ${name} has no schemaVersion property (PV15)`);
  if (forbidsExtra && !CLOSED_SCHEMAS.has(name))
    problems.push(
      `${CATALOGUE}: ${name} sets additionalProperties: false; consumers read tolerantly`,
    );
  let payload;
  try {
    payload = sample(schemas[name], schemas);
  } catch (error) {
    return [...problems, `${CATALOGUE}: ${name}: ${error.message}`];
  }
  if (properties.schemaVersion && version) payload.schemaVersion = version;
  for (const error of validator.validate(address, payload))
    problems.push(`${address}: sample payload: ${error}`);
  if (!forbidsExtra && validator.validate(address, { ...payload, [EXTRA_FIELD]: 1 }).length > 0)
    problems.push(`${address}: a payload with an unknown extra field is refused`);
  for (const key of required.filter((k) => k !== 'schemaVersion')) {
    if (validator.validate(address, withoutField(payload, key)).length === 0)
      problems.push(`${address}: a payload without required \`${key}\` is accepted`);
  }
  return problems;
}

/** Problems of the catalogue itself; [versions] is the `events:` table of contracts/events/versions.yaml. */
export function eventContractProblems(catalogue, versions = {}) {
  const schemas = catalogue?.components?.schemas ?? {};
  const problems = [];
  const index = messageIndex(catalogue);
  if (index.length === 0) return [`${CATALOGUE}: no channel has a message`];
  const validator = createEventValidator(catalogue);
  const seen = new Set();
  for (const { address, message, schema } of index) {
    if (!schema || !schemas[schema]) {
      problems.push(
        `${CATALOGUE}: ${address}: message ${message} has no payload under components/schemas`,
      );
      continue;
    }
    const key = `${address} ${schema}`;
    if (seen.has(key)) continue;
    seen.add(key);
    problems.push(...schemaProblems(schema, schemas, validator, address, versions[address]));
  }
  return problems;
}

/** Problems of captured payloads: each file holds `{ subject, payload }`. */
export function sampleProblems(catalogue, files) {
  const validator = createEventValidator(catalogue);
  return files.flatMap(({ name, content }) =>
    validator.validate(content.subject, content.payload).map((e) => `${name}: ${e}`),
  );
}

function readSamples(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ name: f, content: JSON.parse(readFileSync(join(dir, f), 'utf8')) }));
}

export function checkEventContracts(root, samplesDir) {
  const catalogue = loadCatalogue(root);
  const problems = eventContractProblems(catalogue, loadVersions(root));
  if (samplesDir && existsSync(samplesDir))
    problems.push(...sampleProblems(catalogue, readSamples(samplesDir)));
  return problems;
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const flag = process.argv.indexOf('--samples');
  const problems = checkEventContracts(
    join(here, '..'),
    flag > 0 ? process.argv[flag + 1] : undefined,
  );
  if (problems.length > 0) {
    console.error(
      `events: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(
    'events: every channel of contracts/asyncapi/events.yaml has a schema its sample payload satisfies',
  );
}
