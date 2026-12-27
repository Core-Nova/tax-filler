import type { RecordUpstream } from '../clients/records.js';
import { readPages } from './upstreamPages.js';

/** Names of the entities the member may see, by id; empty when practice-service does not answer (a screen shows a stand-in). */
export async function entityNames(
  upstream: RecordUpstream,
  token: string,
): Promise<Map<string, string>> {
  const read = {
    service: 'practice' as const,
    path: '/v1/entities',
    query: { limit: 100 },
    maxPages: 10,
  };
  const pages = await readPages<{ id: string; data: { name?: unknown } }>(
    upstream,
    token,
    read,
  ).catch(() => undefined);
  const items = pages?.ok ? pages.items : [];
  return new Map(items.map((e) => [e.id, typeof e.data.name === 'string' ? e.data.name : '']));
}
