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
}

/**
 * Builds the service the server runs: registry defaults first, then admin-service's snapshot every
 * 30 seconds when a service token is configured. Without a token only the defaults are served.
 */
export async function buildClientFlagService(
  config: Config,
  log: (message: string) => void,
): Promise<ClientFlagService> {
  const registry = FlagRegistry.fromFile(config.FLAGS_REGISTRY_PATH ?? REPOSITORY_REGISTRY);
  const token = config.FLAGS_SERVICE_TOKEN;
  const source = token ? new HttpSnapshotSource(config.ADMIN_URL, () => token) : null;
  const store = new FlagSnapshotStore(registry, source, config.FLAGS_ENVIRONMENT, (error) =>
    log(`flag snapshot not refreshed: ${error instanceof Error ? error.message : 'unknown'}`),
  );
  store.start(config.FLAGS_REFRESH_SECONDS);
  return new ClientFlagService(store, await createFlagClient(store, 'bff'));
}
