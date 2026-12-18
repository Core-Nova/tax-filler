/**
 * Retention and deletion per entity of a client group (AF28): the entities from practice joined with their retention
 * settings from document-service, and the deletion run with the open-work check of work-service, each with the
 * partner's own token. document-service decides `client.offboard` and the flag first (off 404, not a partner 403); a
 * real run is refused here while the entity has open jobs or tasks (409 `open_work`) or work does not answer (503
 * `work_unavailable`), and document-service refuses a legal hold and files still to sort itself. Nothing is kept.
 */
import type { UpstreamResponse } from '../upstream.js';
import type { FirmService } from '../models/records.js';
import { openOf, type OpenItem } from './offboarding.js';
import { passCall, type RecordProxy } from './records.js';

interface EntityEnvelope {
  id?: string;
  status?: { key?: string } | string;
  data?: { name?: unknown };
}

interface Setting {
  entityId: string;
  [key: string]: unknown;
}

export interface RetentionEntity {
  entityId: string;
  name: string | null;
  status: string | null;
  setting: Setting | null;
}

export interface ClientRetention {
  clientId: string;
  entities: RetentionEntity[];
  partial: string[];
}

/**
 * The view the BFF built, an answer the route passes on as it is (a refusal, or document-service's run), or the BFF's
 * own refusal (open work, work not answering).
 */
export type Outcome<T> =
  | { kind: 'view'; body: T }
  | { kind: 'pass'; res: UpstreamResponse }
  | { kind: 'refuse'; status: number; code: string; openWork?: OpenItem[] };

async function read(records: RecordProxy, service: FirmService, token: string, path: string) {
  try {
    return await passCall(records, service, token, {
      method: 'GET',
      path,
      headers: {},
      timeoutMs: 5000,
    });
  } catch {
    return { status: 503, body: undefined };
  }
}

function statusKey(e: EntityEnvelope): string | null {
  if (typeof e.status === 'string') return e.status;
  return e.status?.key ?? null;
}

/** The client's entities (first 100) each with its setting; a setting of an entity practice no longer lists stays. */
export function joinEntities(clientId: string, entitiesBody: unknown, settingsBody: unknown) {
  const settings = ((settingsBody as { items?: Setting[] } | undefined)?.items ?? []).slice();
  const entities = (entitiesBody as { items?: EntityEnvelope[] } | undefined)?.items ?? [];
  const rows: RetentionEntity[] = entities.map((e) => ({
    entityId: String(e.id),
    name: typeof e.data?.name === 'string' ? e.data.name : null,
    status: statusKey(e),
    setting: settings.find((s) => s.entityId === e.id) ?? null,
  }));
  for (const s of settings) {
    if (!rows.some((r) => r.entityId === s.entityId)) {
      rows.push({ entityId: s.entityId, name: null, status: null, setting: s });
    }
  }
  return { clientId, entities: rows };
}

export async function clientRetention(
  records: RecordProxy,
  token: string,
  clientId: string,
): Promise<Outcome<ClientRetention>> {
  const settings = await passCall(records, 'document', token, {
    method: 'GET',
    path: `/v1/entity-retention?client=${clientId}`,
    headers: {},
  });
  if (settings.status !== 200) return { kind: 'pass', res: settings };
  const entities = await read(
    records,
    'practice',
    token,
    `/v1/entities?client=${clientId}&limit=100`,
  );
  const joined = joinEntities(
    clientId,
    entities.status === 200 ? entities.body : undefined,
    settings.body,
  );
  return {
    kind: 'view',
    body: { ...joined, partial: entities.status === 200 ? [] : ['practice'] },
  };
}

/** The entity's open jobs and tasks (first 100 each); `answered` is false when work did not answer. */
export async function entityOpenWork(
  records: RecordProxy,
  token: string,
  clientId: string,
  entityId: string,
): Promise<{ answered: boolean; items: OpenItem[] }> {
  const query = `client=${clientId}&entity=${entityId}&limit=100`;
  const [jobs, tasks] = await Promise.all([
    read(records, 'work', token, `/v1/jobs?${query}`),
    read(records, 'work', token, `/v1/tasks?${query}`),
  ]);
  const answered = jobs.status === 200 && tasks.status === 200;
  return {
    answered,
    items: [
      ...openOf('jobs', jobs.status === 200 ? jobs.body : undefined),
      ...openOf('tasks', tasks.status === 200 ? tasks.body : undefined),
    ],
  };
}

function erasureCall(clientId: string, entityId: string, dryRun: boolean) {
  return {
    method: 'POST' as const,
    path: `/v1/entity-retention/${entityId}/erasures`,
    body: { clientId, dryRun },
    headers: {},
  };
}

/**
 * The dry run (document-service's plan with the entity's open work added: `open_work` in `blockers`, `partial` when
 * work did not answer) or the run itself, which first asks for the plan so document-service decides before work is read.
 */
export async function entityErasure(
  records: RecordProxy,
  token: string,
  ids: { clientId: string; entityId: string },
  dryRun: boolean,
): Promise<Outcome<unknown>> {
  const plan = await passCall(
    records,
    'document',
    token,
    erasureCall(ids.clientId, ids.entityId, true),
  );
  if (plan.status !== 200) return { kind: 'pass', res: plan };
  const work = await entityOpenWork(records, token, ids.clientId, ids.entityId);
  if (dryRun) {
    const body = plan.body as { blockers?: string[] };
    const blockers = [...(body.blockers ?? []), ...(work.items.length > 0 ? ['open_work'] : [])];
    const partial = work.answered ? [] : ['work'];
    return { kind: 'view', body: { ...body, blockers, openWork: work.items, partial } };
  }
  if (!work.answered) return { kind: 'refuse', status: 503, code: 'work_unavailable' };
  if (work.items.length > 0) {
    return { kind: 'refuse', status: 409, code: 'open_work', openWork: work.items };
  }
  const run = await passCall(
    records,
    'document',
    token,
    erasureCall(ids.clientId, ids.entityId, false),
  );
  return { kind: 'pass', res: run };
}
