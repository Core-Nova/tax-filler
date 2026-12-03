import type { FlagDefinition, FlagRule, FlagSnapshot, FlagState } from './model.js';
import type { FlagRegistry } from './registry.js';

/** Where a reader gets the current snapshot from; rejects when it cannot. */
export interface SnapshotSource {
  fetch(): Promise<FlagSnapshot>;
}

type Json = Record<string, unknown>;

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function parseRule(raw: unknown): FlagRule | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rule = raw as Json;
  return {
    everyone: rule['everyone'] === true,
    percentage: typeof rule['percentage'] === 'number' ? rule['percentage'] : null,
    allowList: stringList(rule['allowList']),
    roles: stringList(rule['roles']),
    variant: typeof rule['variant'] === 'string' ? rule['variant'] : null,
  };
}

function parseDefinition(flag: Json): FlagDefinition {
  const type = flag['type'] === 'variant' ? 'variant' : 'boolean';
  return {
    key: String(flag['key']),
    description: String(flag['description']),
    owner: String(flag['owner']),
    type,
    default: type === 'boolean' ? flag['default'] === true : String(flag['default']),
    client: flag['client'] === true,
    removeBy: String(flag['removeBy']),
    variants: Array.isArray(flag['variants']) ? flag['variants'].map(String) : [],
  };
}

/** Reads the snapshot JSON of admin-service into the model. */
export function parseSnapshot(body: unknown): FlagSnapshot {
  const root = body as Json;
  const flags = Array.isArray(root['flags']) ? (root['flags'] as Json[]) : [];
  return {
    environment: String(root['environment']),
    revision: Number(root['revision']),
    flags: flags.map((flag) => ({
      definition: parseDefinition(flag),
      rule: parseRule(flag['rule']),
    })),
  };
}

/**
 * Fetches `GET /v1/flags/snapshot` from admin-service with a service bearer token that carries the
 * scope `flags:read`.
 */
export class HttpSnapshotSource implements SnapshotSource {
  constructor(
    private readonly baseUrl: string,
    private readonly token: () => string | Promise<string>,
    private readonly timeoutMs = 3000,
  ) {}

  async fetch(): Promise<FlagSnapshot> {
    const response = await fetch(new URL('/v1/flags/snapshot', this.baseUrl), {
      headers: { authorization: `Bearer ${await this.token()}`, accept: 'application/json' },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`snapshot request answered ${response.status}`);
    return parseSnapshot(await response.json());
  }
}

/**
 * The snapshot a reader evaluates against. It starts as the registry defaults (no overrides), is
 * replaced on every successful fetch and stays as it was when a fetch fails, so admin-service being
 * down never changes behaviour. Evaluation never waits for the network.
 */
export class FlagSnapshotStore {
  static readonly NO_REVISION = -1;
  private held: FlagSnapshot;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly registry: FlagRegistry,
    private readonly source: SnapshotSource | null,
    environment: string,
    private readonly onFailure: (error: unknown) => void = () => undefined,
  ) {
    this.held = {
      environment,
      revision: FlagSnapshotStore.NO_REVISION,
      flags: registry.definitions.map((definition) => ({ definition, rule: null })),
    };
  }

  current(): FlagSnapshot {
    return this.held;
  }

  /** Fetches and swaps in a new snapshot; false (and the old one kept) when the fetch failed. */
  async refresh(): Promise<boolean> {
    if (this.source === null) return false;
    try {
      this.held = this.withRegistryFlags(await this.source.fetch());
      return true;
    } catch (error) {
      this.onFailure(error);
      return false;
    }
  }

  /** Refreshes now and then every `seconds` (30 by default) until `stop()`. */
  start(seconds = 30): this {
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), seconds * 1000);
    this.timer.unref();
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** A flag the registry has but admin-service did not list keeps its default. */
  private withRegistryFlags(snapshot: FlagSnapshot): FlagSnapshot {
    const known = new Set(snapshot.flags.map((f) => f.definition.key));
    const missing: FlagState[] = this.registry.definitions
      .filter((d) => !known.has(d.key))
      .map((definition) => ({ definition, rule: null }));
    return { ...snapshot, flags: [...snapshot.flags, ...missing] };
  }
}
