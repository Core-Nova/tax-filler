/**
 * The offboarding checklist of one client group (AF28): what is left before the client leaves, joined from practice
 * (the client and its portal access), work (open jobs and tasks) and document-service (the hand-over export), each with
 * the partner's own token. Each service decides; one that does not answer is named in `partial` and its step is not
 * done. The steps: the hand-over package was made, no open work, no portal access left, and the client is former.
 */
import type { FirmService } from '../models/records.js';
import { passCall, type RecordProxy } from './records.js';

export interface OpenItem {
  id: string;
  type: string;
  status: string;
  title: string | null;
}

export interface OffboardingStep {
  key: 'export' | 'work' | 'portal' | 'former';
  done: boolean;
  count?: number;
}

export interface OffboardingView {
  clientId: string;
  status: string;
  handoverDate: string | null;
  version: number;
  steps: OffboardingStep[];
  export: unknown;
  openWork: OpenItem[];
  portalAccess: OpenItem[];
  partial: string[];
}

/** Statuses after which a record needs nothing more before the client leaves. */
const CLOSED: Record<string, readonly string[]> = {
  jobs: ['filed', 'invoiced'],
  tasks: ['done', 'cancelled'],
  'portal-access': ['removed'],
};

interface Envelope {
  id?: string;
  version?: number;
  status?: { key?: string } | string;
  data?: Record<string, unknown>;
}

function statusOf(record: Envelope): string {
  return typeof record.status === 'string' ? record.status : (record.status?.key ?? '');
}

function itemOf(type: string, record: Envelope): OpenItem {
  const data = record.data ?? {};
  const title = data.title ?? data.name ?? null;
  return {
    id: String(record.id),
    type,
    status: statusOf(record),
    title: typeof title === 'string' ? title : null,
  };
}

/** The records of a first page still open (`CLOSED` lists the statuses that are not). */
export function openOf(type: string, body: unknown): OpenItem[] {
  const items = (body as { items?: Envelope[] } | undefined)?.items ?? [];
  const closed = CLOSED[type] ?? [];
  return items.filter((r) => !closed.includes(statusOf(r))).map((r) => itemOf(type, r));
}

/** The newest hand-over export (or, without one, the newest export) of the list. */
export function latestExport(body: unknown): Record<string, unknown> | null {
  const items = ((body as { items?: Record<string, unknown>[] } | undefined)?.items ?? []).slice();
  return items.find((e) => e.purpose === 'handover') ?? items[0] ?? null;
}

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

function listPath(type: string, clientId: string): string {
  return `/v1/${type}?client=${encodeURIComponent(clientId)}&limit=100`;
}

/** The client as the checklist needs it, or the upstream status that refused it. */
export type ClientAnswer =
  { ok: true; client: Envelope } | { ok: false; status: number; body: unknown };

export async function readClient(
  records: RecordProxy,
  token: string,
  clientId: string,
): Promise<ClientAnswer> {
  const res = await read(records, 'practice', token, `/v1/clients/${encodeURIComponent(clientId)}`);
  return res.status === 200
    ? { ok: true, client: res.body as Envelope }
    : { ok: false, status: res.status, body: res.body };
}

/** Builds the checklist for a client the caller may read; `exportsRes` decides 404 (flag off) before this. */
export async function offboardingView(
  records: RecordProxy,
  token: string,
  client: Envelope,
  exportsBody: unknown,
): Promise<OffboardingView> {
  const clientId = String(client.id);
  const [jobs, tasks, portal] = await Promise.all([
    read(records, 'work', token, listPath('jobs', clientId)),
    read(records, 'work', token, listPath('tasks', clientId)),
    read(records, 'practice', token, listPath('portal-access', clientId)),
  ]);
  const partial: string[] = [];
  if (jobs.status !== 200 || tasks.status !== 200) partial.push('work');
  if (portal.status !== 200) partial.push('practice');
  const openWork = [
    ...openOf('jobs', jobs.status === 200 ? jobs.body : undefined),
    ...openOf('tasks', tasks.status === 200 ? tasks.body : undefined),
  ];
  const portalAccess = openOf('portal-access', portal.status === 200 ? portal.body : undefined);
  const exported = latestExport(exportsBody);
  const status = statusOf(client);
  return {
    clientId,
    status,
    handoverDate: typeof client.data?.handoverDate === 'string' ? client.data.handoverDate : null,
    version: client.version ?? 0,
    steps: [
      {
        key: 'export',
        done: exported !== null && ['ready', 'expired'].includes(String(exported.status)),
      },
      {
        key: 'work',
        done: !partial.includes('work') && openWork.length === 0,
        count: openWork.length,
      },
      {
        key: 'portal',
        done: !partial.includes('practice') && portalAccess.length === 0,
        count: portalAccess.length,
      },
      { key: 'former', done: status === 'former' },
    ],
    export: exported,
    openWork,
    portalAccess,
    partial,
  };
}
