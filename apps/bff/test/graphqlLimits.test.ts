import { buildSchema, parse, validate } from 'graphql';
import { afterEach, describe, expect, it } from 'vitest';
import { PERSISTED_OPERATIONS, SCHEMA_SDL } from '../src/graphql/generated.js';
import { outdated, operationId } from '../src/graphql/generate.js';
import { costLimitRule, depthLimitRule } from '../src/graphql/limits.js';
import { buildYoga } from '../src/graphql/route.js';
import { graphqlSettings } from '../src/graphql/settings.js';
import { type GraphqlApp, graphqlApp, postQuery } from './graphqlHarness.js';

const schema = buildSchema(SCHEMA_SDL);
const codesOf = (errors: readonly { extensions?: Record<string, unknown> }[]) =>
  errors.map((e) => e.extensions?.code);

/** A fragment that spreads the next one four times: 30 of them would expand to 4^30 fields. */
const spreads = (name: string, next: string) =>
  `fragment ${name} on Query { ...${next} ...${next} ...${next} ...${next} }`;

/** Introspection through Yoga alone (no app, no session): validation refuses it before any resolver runs. */
const introspect = (introspection: boolean) =>
  buildYoga(
    { filing: { listCases: async () => ({ status: 200, body: [] }) } },
    { ...graphqlSettings({}), introspection },
  ).fetch('http://bff/api/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '{ __schema { queryType { name } } }' }),
  });

let ctx: GraphqlApp | undefined;
const saved = { ...process.env };

afterEach(async () => {
  process.env = { ...saved };
  await ctx?.app.close();
  ctx = undefined;
});

describe('depth limit', () => {
  it('counts nested fields, through fragments', () => {
    const query = parse('{ home { case { id } } ...F } fragment F on Query { cases { id } }');
    expect(validate(schema, query, [depthLimitRule(3)])).toEqual([]);
    expect(codesOf(validate(schema, query, [depthLimitRule(2)]))).toEqual(['query_too_deep']);
  });

  it('a fragment cycle neither hangs nor passes', () => {
    const query = parse('{ ...A } fragment A on Query { ...B } fragment B on Query { ...A }');
    expect(validate(schema, query, [depthLimitRule(6)])).toEqual([]);
    expect(validate(schema, query).length).toBeGreaterThan(0); // graphql-js reports the cycle
  });
});

describe('cost limit', () => {
  it('a top-level field costs 11, a nested one 1', () => {
    const query = parse('{ me { id } }');
    expect(validate(schema, query, [costLimitRule(12)])).toEqual([]);
    expect(codesOf(validate(schema, query, [costLimitRule(11)]))).toEqual(['query_too_costly']);
  });

  it('a fragment bomb stops at the budget', () => {
    const names = Array.from({ length: 30 }, (_, i) => `F${i}`);
    const fragments = names.map((n, i) => spreads(n, names[i + 1] ?? 'Leaf')).join('\n');
    const query = parse(`{ ...F0 }\n${fragments}\nfragment Leaf on Query { me { id } }`);
    expect(codesOf(validate(schema, query, [costLimitRule(200)]))).toEqual(['query_too_costly']);
  });

  it('the app refuses a field aliased 20 times, before any service is called', async () => {
    ctx = await graphqlApp();
    const aliases = Array.from({ length: 20 }, (_, i) => `h${i}: home { missingCount }`).join(' ');
    const res = await postQuery(ctx, { query: `{ ${aliases} }` });
    expect(res.statusCode).toBe(400);
    expect(codesOf(res.json().errors)).toContain('query_too_costly');
    expect(ctx.filing.ops()).toEqual([]);
  });

  it('the persisted operations fit the default limits', () => {
    const settings = graphqlSettings({});
    for (const op of Object.values(PERSISTED_OPERATIONS)) {
      const rules = [depthLimitRule(settings.maxDepth), costLimitRule(settings.maxCost)];
      expect(validate(schema, parse(op.document), rules)).toEqual([]);
    }
  });
});

describe('persisted operations only', () => {
  it('production: persisted only, no introspection; elsewhere a setting turns persisted-only on', () => {
    expect(graphqlSettings({ NODE_ENV: 'production' })).toMatchObject({
      persistedOnly: true,
      introspection: false,
    });
    expect(graphqlSettings({ NODE_ENV: 'development' })).toMatchObject({
      persistedOnly: false,
      introspection: true,
    });
    expect(graphqlSettings({ GRAPHQL_PERSISTED_ONLY: 'true' }).persistedOnly).toBe(true);
  });

  it('refuses a query text and an unknown id, runs a listed id', async () => {
    process.env.GRAPHQL_PERSISTED_ONLY = 'true';
    ctx = await graphqlApp();
    const text = await postQuery(ctx, { query: '{ me { id } }' });
    expect(text.statusCode).toBe(400);
    expect(codesOf(text.json().errors)).toEqual(['persisted_query_required']);
    const unknown = await postQuery(ctx, {
      extensions: { persistedQuery: { version: 1, sha256Hash: operationId('{ me { id } }') } },
    });
    expect(unknown.statusCode).toBe(400);
    expect(codesOf(unknown.json().errors)).toEqual(['persisted_query_unknown']);
    const [id] = Object.keys(PERSISTED_OPERATIONS);
    const listed = await postQuery(ctx, {
      extensions: { persistedQuery: { version: 1, sha256Hash: id } },
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().data.me.id).toBe('user-1');
  });

  it('every id is the SHA-256 of its document', () => {
    for (const [id, op] of Object.entries(PERSISTED_OPERATIONS)) {
      expect(operationId(op.document)).toBe(id);
    }
  });

  it('the generated module and allow list match contracts/graphql', async () => {
    expect(await outdated()).toEqual([]);
  });
});

describe('introspection', () => {
  it('is answered outside production', async () => {
    const res = await introspect(true);
    expect((await res.json()).data.__schema.queryType.name).toBe('Query');
  });

  it('is refused in production', async () => {
    const body = await (await introspect(false)).json();
    expect(body.data).toBeUndefined();
    expect(body.errors[0].message).toMatch(/introspection/i);
  });
});
