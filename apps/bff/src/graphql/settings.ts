/**
 * Settings of the GraphQL pilot (ADR 0003, GQ03). Production is strict by default: persisted operations only and no
 * introspection. `GRAPHQL_PERSISTED_ONLY=true` turns persisted-only on in any other environment (a staging check).
 */
export interface GraphqlSettings {
  /** Only operations from the generated allow list run; a query text is refused. */
  persistedOnly: boolean;
  /** `__schema` and `__type` are answered (development and tests only). */
  introspection: boolean;
  /** Deepest field nesting a query may have. */
  maxDepth: number;
  /** Highest cost a query may have: 1 per field, 10 more per top-level field (each calls a service). */
  maxCost: number;
}

/** Depth of the deepest operation in contracts/graphql/operations is 3; room for the screens to grow. */
const MAX_DEPTH = 6;
/** The Home operation costs about 90; aliasing a service field 20 times must not fit. */
const MAX_COST = 200;

export function graphqlSettings(env: Record<string, string | undefined>): GraphqlSettings {
  const production = env.NODE_ENV === 'production';
  return {
    persistedOnly: production || env.GRAPHQL_PERSISTED_ONLY === 'true',
    introspection: !production,
    maxDepth: MAX_DEPTH,
    maxCost: MAX_COST,
  };
}
