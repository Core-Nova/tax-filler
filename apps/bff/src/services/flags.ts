import {
  type FlagValue,
  FlagRegistry,
  FlagSnapshotStore,
  HttpSnapshotSource,
  REPOSITORY_REGISTRY,
  clientFlagValues,
  createFlagClient,
} from '@taxfiller/flags';
import type { Client } from '@openfeature/server-sdk';
import { ServiceTokenSource } from '../clients/serviceToken.js';
import type { Config } from '../config.js';

/** Who is asking for flags: a signed-in user, or null for an anonymous caller. */
export interface FlagSubject {
  userId: string;
  roles: string[];
}

/** The evaluated flags the browser and apps may see (`client: true` only) and the snapshot revision. */
export interface ClientFlags {
  flags: Record<string, FlagValue>;
  revision: number;
}

/** Evaluates the client flags for one caller through OpenFeature. Never decides who may see what data. */
export class ClientFlagService {
  constructor(
    private readonly store: FlagSnapshotStore,
    private readonly client: Client,
  ) {}

  async forSubject(subject: FlagSubject | null): Promise<ClientFlags> {
    const context = { subject: subject?.userId ?? null, roles: subject?.roles ?? [] };
    return {
      flags: await clientFlagValues(this.store, this.client, context),
      revision: this.store.current().revision,
    };
  }

  /** A server-side boolean flag for everyone (not sent to the client); false when the flag is not in the registry. */
  async enabled(key: string): Promise<boolean> {
    const flag = this.store.current().flags.find((f) => f.definition.key === key);
    if (!flag || flag.definition.type !== 'boolean') return false;
    return this.client.getBooleanValue(key, flag.definition.default === true, { roles: [] });
  }

  /** A server-side variant flag for everyone (not sent to the client); null when the flag is not in the registry. */
  async variant(key: string): Promise<string | null> {
    const flag = this.store.current().flags.find((f) => f.definition.key === key);
    if (!flag || flag.definition.type !== 'variant') return null;
    return this.client.getStringValue(key, flag.definition.default as string, { roles: [] });
  }
}

/** The token the snapshot call presents: the fixed override if set, else a cached client-credentials token. */
function snapshotTokenProvider(config: Config): () => string | Promise<string> {
  const fixed = config.FLAGS_SERVICE_TOKEN;
  if (fixed) return () => fixed;
  const source = new ServiceTokenSource({
    tokenUrl: new URL('/oauth2/token', config.IDENTITY_INTERNAL_URL).toString(),
    clientId: config.FLAGS_CLIENT_ID,
    clientSecret: config.FLAGS_CLIENT_SECRET,
    scope: 'flags:read',
  });
  return () => source.token();
}

/**
 * Builds the service the server runs: registry defaults first, then admin-service's snapshot every
 * 30 seconds, with a token from identity (client credentials) or `FLAGS_SERVICE_TOKEN`. While the
 * snapshot cannot be fetched the last one, and at first the registry defaults, are served.
 */
export async function buildClientFlagService(
  config: Config,
  log: (message: string) => void,
): Promise<ClientFlagService> {
  const registry = FlagRegistry.fromFile(config.FLAGS_REGISTRY_PATH ?? REPOSITORY_REGISTRY);
  const source = new HttpSnapshotSource(config.ADMIN_URL, snapshotTokenProvider(config));
  const store = new FlagSnapshotStore(registry, source, config.FLAGS_ENVIRONMENT, (error) =>
    log(`flag snapshot not refreshed: ${error instanceof Error ? error.message : 'unknown'}`),
  );
  store.start(config.FLAGS_REFRESH_SECONDS);
  return new ClientFlagService(store, await createFlagClient(store, 'bff'));
}
