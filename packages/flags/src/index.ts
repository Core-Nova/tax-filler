import { type Client, OpenFeature } from '@openfeature/server-sdk';
import type { EvalContext, FlagValue } from './model.js';
import { TaxfillerFlagProvider } from './provider.js';
import type { FlagSnapshotStore } from './snapshot.js';

export * from './model.js';
export { bucket, evaluate, matches } from './evaluate.js';
export { FlagRegistry, InvalidRegistryError, REPOSITORY_REGISTRY } from './registry.js';
export {
  FlagSnapshotStore,
  HttpSnapshotSource,
  type SnapshotSource,
  parseSnapshot,
} from './snapshot.js';
export { TaxfillerFlagProvider } from './provider.js';

/** Registers the provider under `domain` and returns an OpenFeature client for it. */
export async function createFlagClient(
  store: FlagSnapshotStore,
  domain = 'taxfiller',
): Promise<Client> {
  await OpenFeature.setProviderAndWait(domain, new TaxfillerFlagProvider(store));
  return OpenFeature.getClient(domain);
}

/**
 * The values of every flag marked `client: true`, evaluated for `context` through the OpenFeature
 * client. Flags without `client: true` never leave the server.
 */
export async function clientFlagValues(
  store: FlagSnapshotStore,
  client: Client,
  context: EvalContext,
): Promise<Record<string, FlagValue>> {
  const ofContext = {
    ...(context.subject ? { targetingKey: context.subject } : {}),
    roles: context.roles,
  };
  const entries = await Promise.all(
    store
      .current()
      .flags.filter((f) => f.definition.client)
      .map(async ({ definition }): Promise<[string, FlagValue]> => {
        const value =
          definition.type === 'boolean'
            ? await client.getBooleanValue(definition.key, definition.default as boolean, ofContext)
            : await client.getStringValue(definition.key, definition.default as string, ofContext);
        return [definition.key, value];
      }),
  );
  return Object.fromEntries(entries);
}
