// The GraphQL pilot (`/api/graphql`) against contracts/graphql (TP04d): the served schema is the contract's, every
// persisted operation is valid against it and has the id its document hashes to, and a real answer carries only the
// fields the operation selected.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type FieldNode, type SelectionSetNode, buildSchema, parse, validate } from 'graphql';
import { afterEach, describe, expect, it } from 'vitest';
import { PERSISTED_OPERATIONS, SCHEMA_SDL } from '../../src/graphql/generated.js';
import { caseBody } from '../finishHarness.js';
import { type GraphqlApp, graphqlApp, postQuery } from '../graphqlHarness.js';

const read = (file: string) =>
  readFileSync(new URL(`../../../../contracts/graphql/${file}`, import.meta.url), 'utf8');
const schema = buildSchema(read('schema.graphql'));

let ctx: GraphqlApp;
afterEach(async () => ctx?.app.close());

/** The SDL without comments and layout. */
const strip = (sdl: string) =>
  sdl
    .replace(/#[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The names an answer may carry under a selection set, with the selection of each. */
function selected(set: SelectionSetNode): Map<string, FieldNode> {
  return new Map(
    set.selections.filter((s): s is FieldNode => s.kind === 'Field').map((f) => [f.name.value, f]),
  );
}

/** Field paths of `data` that the selection does not name. */
function unselected(set: SelectionSetNode, data: unknown, path = ''): string[] {
  if (Array.isArray(data)) return data.flatMap((d) => unselected(set, d, path));
  if (data === null || typeof data !== 'object') return [];
  const names = selected(set);
  return Object.entries(data).flatMap(([key, value]) => {
    const field = names.get(key);
    if (!field) return [`${path}${key}`];
    return field.selectionSet ? unselected(field.selectionSet, value, `${path}${key}.`) : [];
  });
}

describe('GraphQL contract', () => {
  it('the generated schema is the contract file', () => {
    expect(strip(SCHEMA_SDL)).toBe(strip(read('schema.graphql')));
  });

  it('every persisted operation is valid against the schema and is stored under its hash', () => {
    const listed = JSON.parse(read('persisted-operations.json')) as Record<
      string,
      { name: string }
    >;
    expect(Object.keys(PERSISTED_OPERATIONS).sort()).toEqual(Object.keys(listed).sort());
    for (const [id, operation] of Object.entries(PERSISTED_OPERATIONS)) {
      const errors = validate(schema, parse(operation.document));
      expect(
        errors.map((e) => e.message),
        operation.name,
      ).toEqual([]);
      expect(createHash('sha256').update(operation.document).digest('hex'), operation.name).toBe(
        id,
      );
      expect(listed[id]?.name).toBe(operation.name);
    }
  });

  it('a real HomeScreen answer holds only selected fields', async () => {
    ctx = await graphqlApp();
    ctx.filing.by.listCases = {
      status: 200,
      body: [caseBody({ country: 'BG', kind: 'original' })],
    };
    ctx.filing.by.interview = {
      status: 200,
      body: { case: caseBody(), step: { done: false, progress: { answered: 6, total: 17 } } },
    };
    ctx.filing.by.missing = {
      status: 200,
      body: { case: caseBody(), currency: 'EUR', missing: [] },
    };
    ctx.filing.by.caseDocuments = { status: 200, body: { documents: [] } };
    const [id, operation] = Object.entries(PERSISTED_OPERATIONS).find(
      ([, o]) => o.name === 'HomeScreen',
    )!;
    const res = await postQuery(ctx, {
      extensions: { persistedQuery: { version: 1, sha256Hash: id } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: unknown; errors?: { path?: string[] }[] };
    const root = (parse(operation.document).definitions[0] as { selectionSet: SelectionSetNode })
      .selectionSet;
    expect(unselected(root, body.data)).toEqual([]);
    // the one refusal allowed here: a taxpayer is not a portal contact
    expect((body.errors ?? []).every((e) => e.path?.[0] === 'portalHome')).toBe(true);
  });
});
