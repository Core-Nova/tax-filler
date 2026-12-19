// An example value for a schema of a contract file: the smallest answer a service may legally send (`minimal`: only the
// required properties) or one with every property (`full`). Used to feed the BFF's clients answers the contract allows.
import type { Json } from '../openapi.js';
import type { ServiceContract } from '../serviceContract.js';

export type Shape = 'minimal' | 'full';

const FORMATS: Record<string, string> = {
  uuid: '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90',
  date: '2026-01-15',
  'date-time': '2026-01-15T10:00:00Z',
  email: 'person@example.com',
  uri: 'https://example.com/x',
  time: '10:00:00',
};

function pick(options: unknown[]): unknown {
  return options.find((o) => (o as Json | undefined)?.type !== 'null') ?? options[0];
}

const CLASS_SAMPLES: Record<string, string> = {
  'A-Z': 'A',
  'a-z': 'a',
  '0-9': '1',
  '\\d': '1',
  'A-Za-z': 'A',
  'a-zA-Z': 'a',
  'A-Za-z0-9': 'A',
  'a-z0-9': 'a',
  'A-Z0-9': 'A',
  '0-9A-F': '1',
  '0-9a-f': '1',
};

/** A string for the plain patterns the contracts use: classes, literals and `{n}`, `{n,m}`, `+`, `*`, `?`. */
function ofPattern(pattern: string): string | undefined {
  const token = /\[([^\]]+)\]|\\(.)|([^\\[\](){}|*+?^$.])/y;
  let out = '';
  let position = 0;
  const body = pattern
    .replace(/^\^/, '')
    .replace(/\$$/, '')
    .replace(/\([^()]*\)[*?]/g, '');
  while (position < body.length) {
    token.lastIndex = position;
    const m = token.exec(body);
    if (!m) return undefined;
    const sample = m[1] !== undefined ? CLASS_SAMPLES[m[1]] : m[2] === 'd' ? '1' : (m[2] ?? m[3]);
    if (sample === undefined) return undefined;
    position = token.lastIndex;
    const quantifier = /^(?:\{(\d+)(?:,(\d*))?\}|([+*?]))/.exec(body.slice(position));
    const count = quantifier
      ? quantifier[1]
        ? Number(quantifier[1])
        : quantifier[3] === '*' || quantifier[3] === '?'
          ? 0
          : 1
      : 1;
    out += sample.repeat(count);
    position += quantifier ? quantifier[0].length : 0;
  }
  return out;
}

function ofString(schema: Json): string {
  if (typeof schema.pattern === 'string') {
    const text = ofPattern(schema.pattern);
    if (text !== undefined) return text;
  }
  const format = typeof schema.format === 'string' ? FORMATS[schema.format] : undefined;
  if (format) return format;
  const min = typeof schema.minLength === 'number' ? schema.minLength : 1;
  return 'x'.repeat(Math.max(1, min));
}

function ofNumber(schema: Json, integer: boolean): number {
  let value = typeof schema.minimum === 'number' ? schema.minimum : 1;
  if (typeof schema.exclusiveMinimum === 'number') value = schema.exclusiveMinimum + 1;
  if (typeof schema.maximum === 'number' && value > schema.maximum) value = schema.maximum;
  return integer ? Math.ceil(value) : value;
}

function ofObject(c: ServiceContract, schema: Json, shape: Shape, depth: number): Json {
  const out: Json = {};
  const properties = (schema.properties as Record<string, unknown> | undefined) ?? {};
  const required = new Set((schema.required as string[] | undefined) ?? []);
  for (const [name, child] of Object.entries(properties)) {
    if (shape === 'full' || required.has(name)) out[name] = example(c, child, shape, depth + 1);
  }
  const extra = schema.additionalProperties;
  const min = typeof schema.minProperties === 'number' ? schema.minProperties : 0;
  for (let i = Object.keys(out).length; i < min; i += 1) {
    const names = (schema.propertyNames as Json | undefined)?.pattern;
    const key = typeof names === 'string' ? ofPattern(names) : undefined;
    out[key ?? `key${i}`] = example(
      c,
      extra && typeof extra === 'object' ? extra : { type: 'string' },
      shape,
      depth + 1,
    );
  }
  return out;
}

function ofArray(c: ServiceContract, schema: Json, shape: Shape, depth: number): unknown[] {
  const min = typeof schema.minItems === 'number' ? schema.minItems : 0;
  const count = shape === 'full' ? Math.max(1, min) : min;
  return Array.from({ length: count }, () => example(c, schema.items, shape, depth + 1));
}

function ofType(c: ServiceContract, schema: Json, shape: Shape, depth: number): unknown {
  const declared = schema.type;
  const type = Array.isArray(declared) ? declared.find((t) => t !== 'null') : declared;
  if (type === 'string') return ofString(schema);
  if (type === 'integer' || type === 'number') return ofNumber(schema, type === 'integer');
  if (type === 'boolean') return true;
  if (type === 'array') return ofArray(c, schema, shape, depth);
  if (type === 'null') return null;
  return ofObject(c, schema, shape, depth);
}

/** The schema an `allOf` stands for: properties of the same name are combined, `required` is the union. */
function mergeAllOf(c: ServiceContract, schema: Json): Json {
  const merged: Json = { type: 'object' };
  const properties: Record<string, unknown[]> = {};
  const required = new Set<string>();
  const parts = [{ ...schema, allOf: undefined }, ...(schema.allOf as unknown[])];
  for (const raw of parts) {
    const part = (c.deref(raw) ?? {}) as Json;
    const flat = Array.isArray(part.allOf) ? mergeAllOf(c, part) : part;
    for (const [name, child] of Object.entries((flat.properties as Json | undefined) ?? {})) {
      (properties[name] ??= []).push(child);
    }
    for (const name of (flat.required as string[] | undefined) ?? []) required.add(name);
    if (flat.type && flat.type !== 'object') merged.type = flat.type;
  }
  merged.properties = Object.fromEntries(
    Object.entries(properties).map(([name, list]) => [
      name,
      list.length === 1 ? list[0] : { allOf: list },
    ]),
  );
  merged.required = [...required];
  return merged;
}

/** An example for `node` (a schema, `$ref`s followed). Depth-limited so recursive schemas end. */
export function example(c: ServiceContract, node: unknown, shape: Shape, depth = 0): unknown {
  const schema = (c.deref(node) ?? {}) as Json;
  if (depth > 14) return {};
  // a recursive schema ends because the optional parts are left out from the fifth level down
  if (depth > 4 && shape === 'full') return example(c, node, 'minimal', depth);
  if ('const' in schema) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  if (Array.isArray(schema.allOf)) {
    const parts = (schema.allOf as unknown[]).map((part) => (c.deref(part) ?? {}) as Json);
    const scalar = parts.find((p) => p.enum || p.const !== undefined || p.pattern || p.format);
    if (scalar) return example(c, scalar, shape, depth);
    return example(c, mergeAllOf(c, schema), shape, depth);
  }
  const alternatives = (schema.oneOf ?? schema.anyOf) as unknown[] | undefined;
  if (alternatives) return example(c, pick(alternatives), shape, depth);
  return ofType(c, schema, shape, depth);
}
