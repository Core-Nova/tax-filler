import type { RecordCall, RecordUpstream } from '../clients/records.js';
export type { RecordCall } from '../clients/records.js';
import { RECORD_COPY } from '../models/recordCopy.js';
import {
  RECORD_OWNERS,
  type FirmService,
  type Language,
  type RecordOperation,
  type RecordType,
} from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';

/** The headers of the browser's request the record pattern needs (the rest is not forwarded). */
export interface RecordHeaders {
  ifMatch?: string;
  idempotencyKey?: string;
}

const MERGE_PATCH = 'application/merge-patch+json';

function pathOf(type: RecordType, op: RecordOperation): string {
  const base = `/v1/${type}`;
  switch (op.kind) {
    case 'list':
      return op.query ? `${base}?${op.query}` : base;
    case 'read':
      return `${base}/${encodeURIComponent(op.id)}` + (op.show ? `?show=${op.show}` : '');
    case 'create':
      return base;
    case 'bulk':
      return `${base}/bulk`;
    case 'send':
      return `${base}/${encodeURIComponent(op.id)}/send`;
    case 'command':
      return `${base}/${encodeURIComponent(op.id)}/${encodeURIComponent(op.command)}`;
    case 'invite':
      return `${base}/${encodeURIComponent(op.id)}/invite`;
    case 'transition':
      return `${base}/${encodeURIComponent(op.id)}/transitions`;
    case 'history':
      return `${base}/${encodeURIComponent(op.id)}/history${op.query ? `?${op.query}` : ''}`;
    default:
      return `${base}/${encodeURIComponent(op.id)}`;
  }
}

const METHODS: Record<RecordOperation['kind'], RecordCall['method']> = {
  list: 'GET',
  read: 'GET',
  history: 'GET',
  create: 'POST',
  transition: 'POST',
  send: 'POST',
  invite: 'POST',
  command: 'POST',
  bulk: 'POST',
  edit: 'PATCH',
  delete: 'DELETE',
};

/** The upstream call for one record operation: path, method, body and the record-pattern headers. */
export function recordCall(
  type: RecordType,
  op: RecordOperation,
  headers: RecordHeaders,
): RecordCall {
  const forwarded: Record<string, string> = {};
  if (
    headers.ifMatch &&
    ['edit', 'transition', 'delete', 'send', 'invite', 'command'].includes(op.kind)
  )
    forwarded['if-match'] = headers.ifMatch;
  if (headers.idempotencyKey && op.kind === 'create')
    forwarded['idempotency-key'] = headers.idempotencyKey;
  if (op.kind === 'edit') forwarded['content-type'] = MERGE_PATCH;
  const call: RecordCall = { method: METHODS[op.kind], path: pathOf(type, op), headers: forwarded };
  return 'body' in op ? { ...call, body: op.body } : call;
}

/** `bg` unless the browser prefers English (`Accept-Language`). */
export function languageOf(acceptLanguage: string | undefined): Language {
  return acceptLanguage?.trim().toLowerCase().startsWith('en') ? 'en' : 'bg';
}

function label(keys: string[], language: Language): string | undefined {
  for (const key of keys) {
    const copy = RECORD_COPY[key];
    if (copy) return copy[language];
  }
  return undefined;
}

type Labelled = Record<string, unknown> & { label?: string; key?: unknown };

function withLabel(entry: unknown, keys: (key: string) => string[], language: Language): unknown {
  if (typeof entry !== 'object' || entry === null) return entry;
  const item = entry as Labelled;
  if (typeof item.key !== 'string' || item.label) return entry;
  const text = label(keys(item.key), language);
  return text ? { ...item, label: text } : entry;
}

/** The label of a status key of a record type (`jobs`, `facts`), or undefined when the catalogue has none. */
export function statusLabel(type: string, key: string, language: Language): string | undefined {
  return label([`${type}.status.${key}`], language);
}

/** One envelope with `label` on its status and actions, from the copy catalogue; unknown keys stay unlabelled. */
function labelEnvelope(envelope: unknown, type: string, language: Language): unknown {
  if (typeof envelope !== 'object' || envelope === null || !('status' in envelope)) return envelope;
  const record = envelope as Record<string, unknown>;
  const actions = Array.isArray(record.actions)
    ? record.actions.map((a) =>
        withLabel(a, (k) => [`${type}.action.${k}`, `action.${k}`], language),
      )
    : record.actions;
  const status = withLabel(record.status, (k) => [`${type}.status.${k}`], language);
  return { ...record, status, actions };
}

/** Labels an answer: an envelope, a page of envelopes, or anything else (problems, history) unchanged. */
export function withLabels(body: unknown, type: string, language: Language): unknown {
  if (typeof body !== 'object' || body === null) return body;
  const page = body as Record<string, unknown>;
  if (Array.isArray(page.items) && 'nextCursor' in page) {
    return { ...page, items: page.items.map((item) => labelEnvelope(item, type, language)) };
  }
  return labelEnvelope(body, type, language);
}

/**
 * Passes a firm record operation to its owning service (RECORD_OWNERS) with the caller's token and labels the
 * answer. Problems (403, 404, 409, 428) go back unchanged: the service decides, the BFF only translates keys.
 */
export class RecordProxy {
  constructor(readonly upstream: RecordUpstream) {}

  async forward(
    token: string,
    type: RecordType,
    op: RecordOperation,
    headers: RecordHeaders,
    language: Language,
  ): Promise<UpstreamResponse> {
    const res = await this.upstream.call(RECORD_OWNERS[type], token, recordCall(type, op, headers));
    if (res.status >= 400 || op.kind === 'history') return res;
    return { ...res, body: withLabels(res.body, type, language) };
  }
}

/** A call to a firm service that is not a record operation (a job's checklist, the comments of a record). */
export function passCall(
  proxy: RecordProxy,
  service: FirmService,
  token: string,
  call: RecordCall,
): Promise<UpstreamResponse> {
  return proxy.upstream.call(service, token, call);
}

/** The filters of a record list, as the browser may send them (validated by the route). */
export interface ListFilters {
  q?: string | undefined;
  sort?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
  status?: string | undefined;
  assignee?: string | undefined;
  client?: string | undefined;
  entity?: string | undefined;
  expiringWithin?: number | undefined;
  holder?: string | undefined;
  year?: number | undefined;
  kind?: string | undefined;
  deleted?: string | undefined;
  week?: string | undefined;
  member?: string | undefined;
  period?: string | undefined;
  overdue?: string | undefined;
  waiting?: string | undefined;
  unread?: string | undefined;
  thread?: string | undefined;
  docStatus?: string | undefined;
  source?: string | undefined;
  new?: string | undefined;
  coveredFor?: string | undefined;
}

/**
 * The query string of a list call: only the contract's filters, in a fixed order; `assignee=me` becomes the member's
 * own id (token `sub`), the id the services store.
 */
export function listQuery(filters: ListFilters, memberId: string): string {
  const query = new URLSearchParams();
  for (const key of [
    'status',
    'assignee',
    'client',
    'entity',
    'holder',
    'expiringWithin',
    'year',
    'kind',
    'deleted',
    'week',
    'member',
    'period',
    'overdue',
    'waiting',
    'unread',
    'thread',
    'docStatus',
    'source',
    'new',
    'coveredFor',
    'q',
    'sort',
    'limit',
    'cursor',
  ] as const) {
    const value = filters[key];
    if (value === undefined || value === '') continue;
    query.set(key, key === 'assignee' && value === 'me' ? memberId : String(value));
  }
  return query.toString();
}
