import type { TypenameNode } from './generated';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The result with `__typename` put in. The BFF answers exactly the persisted document, which has no `__typename`
 * (the normalised cache needs it); the type names come from the schema at generation time (`TYPENAME_TREES`).
 * Returns a copy; fields the tree does not name (JSON scalars) are left as they came.
 */
export function withTypenames(value: unknown, node: TypenameNode): unknown {
  if (Array.isArray(value)) return value.map((item) => withTypenames(item, node));
  if (!isObject(value)) return value;
  const out: Json = { ...value, __typename: node.type };
  for (const [field, child] of Object.entries(node.fields)) {
    if (field in out) out[field] = withTypenames(out[field], child);
  }
  return out;
}
