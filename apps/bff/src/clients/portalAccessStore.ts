import type { Redis } from 'ioredis';
import type { PortalAccess, PortalAccessChanged, PortalAccessStore } from '../models/portal.js';

/** Where an access was last written and when, so a redelivered older event changes nothing. */
interface AccessIndex {
  firmId: string;
  accountId: string | null;
  at: string;
}

const isNewer = (event: PortalAccessChanged, index: AccessIndex | undefined) =>
  !index || Date.parse(event.occurredAt) >= Date.parse(index.at);

const kept = (event: PortalAccessChanged) => event.active && !!event.accountId;

function accessOf(event: PortalAccessChanged): PortalAccess {
  return {
    accessId: event.portalAccessId,
    firmId: event.firmId,
    accountId: event.accountId as string,
    contactId: event.contactId,
    clientId: event.clientId,
    entityIds: [...(event.entityIds ?? [])],
    rights: [...(event.rights ?? [])],
    at: event.occurredAt,
  };
}

const byClient = (a: PortalAccess, b: PortalAccess) =>
  a.clientId === b.clientId
    ? a.accessId.localeCompare(b.accessId)
    : a.clientId.localeCompare(b.clientId);

/** In memory: tests and a local run without NATS. */
export class MemoryPortalAccessStore implements PortalAccessStore {
  private readonly index = new Map<string, AccessIndex>();
  private readonly accesses = new Map<string, PortalAccess>();

  async accessesOf(firmId: string, accountId: string): Promise<PortalAccess[]> {
    return [...this.accesses.values()]
      .filter((a) => a.firmId === firmId && a.accountId === accountId)
      .sort(byClient);
  }

  async apply(event: PortalAccessChanged): Promise<void> {
    const id = event.portalAccessId;
    if (!isNewer(event, this.index.get(id))) return;
    this.index.set(id, { firmId: event.firmId, accountId: event.accountId, at: event.occurredAt });
    if (kept(event)) this.accesses.set(id, accessOf(event));
    else this.accesses.delete(id);
  }
}

const PREFIX = 'bff:portal:';

/**
 * In Redis, shared by the replicas: a hash per contact and firm (`bff:portal:<firm>:<account>`, field = access id) and
 * an index per access (`bff:portal:access:<id>`) naming where it was written and when. Ids and right codes only.
 */
export class RedisPortalAccessStore implements PortalAccessStore {
  constructor(private readonly redis: Redis) {}

  private static hashKey(firmId: string, accountId: string) {
    return `${PREFIX}${firmId}:${accountId}`;
  }

  async accessesOf(firmId: string, accountId: string): Promise<PortalAccess[]> {
    const values = await this.redis.hvals(RedisPortalAccessStore.hashKey(firmId, accountId));
    return values.map((v) => JSON.parse(v) as PortalAccess).sort(byClient);
  }

  async apply(event: PortalAccessChanged): Promise<void> {
    const id = event.portalAccessId;
    const indexKey = `${PREFIX}access:${id}`;
    const raw = await this.redis.get(indexKey);
    const index = raw ? (JSON.parse(raw) as AccessIndex) : undefined;
    if (!isNewer(event, index)) return;
    const tx = this.redis.multi();
    if (index?.accountId)
      tx.hdel(RedisPortalAccessStore.hashKey(index.firmId, index.accountId), id);
    if (kept(event)) {
      const key = RedisPortalAccessStore.hashKey(event.firmId, event.accountId as string);
      tx.hset(key, id, JSON.stringify(accessOf(event)));
    }
    tx.set(
      indexKey,
      JSON.stringify({ firmId: event.firmId, accountId: event.accountId, at: event.occurredAt }),
    );
    await tx.exec();
  }
}
