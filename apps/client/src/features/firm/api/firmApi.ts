import type {
  Checklist,
  ChecklistItem,
  FirmComment,
  FirmCommentPage,
  FirmMe,
  FirmScreen,
  FirmSearchResult,
  FirmSettings,
  HistoryPage,
  RecordEnvelope,
  RecordPage,
  RecordType,
  TransitionRequest,
} from '@taxfiller/api-types';
import { type Api, ApiError } from '../../../api/client';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import type { Outcome, Patch } from '../../records';

export interface ListParams {
  q?: string;
  cursor?: string | null;
  limit?: number;
  status?: string;
  /** A member id, or `me`. */
  assignee?: string;
  client?: string;
  entity?: string;
  /** Powers of attorney and KEP certificates that run out within this many days (or already did). */
  expiringWithin?: number;
  holder?: string;
}

/** The filters of a report (`GET /api/firm/v1/reports/{name}`); all optional. */
export interface ReportParams {
  from?: string;
  to?: string;
  client?: string;
  member?: string;
}

/** The cover text and the way the signer is reached; both optional. */
export interface SendProposalBody {
  message?: string;
  channel?: 'portal' | 'email';
}

/** What the firm screens need from the BFF firm module (`/api/firm/v1`); tests pass a fake. */
export interface FirmApi {
  me(): Promise<FirmMe>;
  firm(): Promise<FirmSettings>;
  today(): Promise<FirmScreen>;
  triage(): Promise<FirmScreen>;
  planner(week?: string): Promise<FirmScreen>;
  search(q: string): Promise<FirmSearchResult>;
  clientOverview(id: string): Promise<FirmScreen>;
  list(type: RecordType, params?: ListParams): Promise<RecordPage>;
  get(type: RecordType, id: string): Promise<RecordEnvelope>;
  history(type: RecordType, id: string): Promise<HistoryPage>;
  edit(type: RecordType, id: string, patch: Patch, version: number): Promise<RecordEnvelope>;
  transition(
    type: RecordType,
    id: string,
    version: number,
    body: TransitionRequest,
  ): Promise<RecordEnvelope>;
  remove(type: RecordType, id: string, version: number): Promise<void>;
  /** Creates a record of the type (one `Idempotency-Key` per call); the answer is the new record. */
  create(type: RecordType, body: Patch): Promise<RecordEnvelope>;
  /** Sends a draft proposal for e-signature (`POST /proposals/{id}/send`); it is locked afterwards. */
  sendProposal(id: string, version: number, body: SendProposalBody): Promise<RecordEnvelope>;
  report(name: string, params?: ReportParams): Promise<FirmScreen>;
  checklist(jobId: string): Promise<Checklist>;
  saveChecklist(jobId: string, items: ChecklistItem[], version: number): Promise<Checklist>;
  comments(record: string): Promise<FirmCommentPage>;
  addComment(record: string, body: string, mentions: string[]): Promise<FirmComment>;
  /** Where the server-sent event stream is (`GET /api/firm/v1/events`). */
  eventsUrl(): string;
}

const BASE = '/api/firm/v1';
const MERGE_PATCH = 'application/merge-patch+json';

const seg = encodeURIComponent;

function queryOf(params: ListParams): string {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.status) query.set('status', params.status);
  if (params.assignee) query.set('assignee', params.assignee);
  if (params.client) query.set('client', params.client);
  if (params.entity) query.set('entity', params.entity);
  if (params.holder) query.set('holder', params.holder);
  if (params.expiringWithin !== undefined) {
    query.set('expiringWithin', String(params.expiringWithin));
  }
  if (params.limit) query.set('limit', String(params.limit));
  const text = query.toString();
  return text ? `?${text}` : '';
}

function reportQuery(params: ReportParams): string {
  const query = new URLSearchParams();
  for (const key of ['from', 'to', 'client', 'member'] as const) {
    const value = params[key];
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** The firm API over the shared request layer (retries, CSRF, connection banner); labels come back in `language()`. */
export class HttpFirmApi implements FirmApi {
  constructor(
    private readonly api: Api,
    private readonly language: () => string,
  ) {}

  private read<T>(path: string): Promise<T> {
    return this.api.request<T>('GET', `${BASE}${path}`, undefined, { language: this.language() });
  }

  me() {
    return this.read<FirmMe>('/me');
  }

  firm() {
    return this.read<FirmSettings>('/firm');
  }

  today() {
    return this.read<FirmScreen>('/today');
  }

  triage() {
    return this.read<FirmScreen>('/triage');
  }

  planner(week?: string) {
    return this.read<FirmScreen>(`/planner${week ? `?week=${seg(week)}` : ''}`);
  }

  search(q: string) {
    return this.read<FirmSearchResult>(`/search?q=${seg(q)}`);
  }

  clientOverview(id: string) {
    return this.read<FirmScreen>(`/clients/${seg(id)}/overview`);
  }

  list(type: RecordType, params: ListParams = {}) {
    return this.read<RecordPage>(`/${type}${queryOf(params)}`);
  }

  get(type: RecordType, id: string) {
    return this.read<RecordEnvelope>(`/${type}/${seg(id)}`);
  }

  history(type: RecordType, id: string) {
    return this.read<HistoryPage>(`/${type}/${seg(id)}/history`);
  }

  edit(type: RecordType, id: string, patch: Patch, version: number) {
    return this.api.request<RecordEnvelope>('PATCH', `${BASE}/${type}/${seg(id)}`, patch, {
      ifMatch: `"${version}"`,
      contentType: MERGE_PATCH,
      language: this.language(),
    });
  }

  remove(type: RecordType, id: string, version: number) {
    return this.api.request<void>('DELETE', `${BASE}/${type}/${seg(id)}`, undefined, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  create(type: RecordType, body: Patch) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/${type}`, body, {
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  sendProposal(id: string, version: number, body: SendProposalBody) {
    return this.api.request<RecordEnvelope>('POST', `${BASE}/proposals/${seg(id)}/send`, body, {
      ifMatch: `"${version}"`,
      language: this.language(),
    });
  }

  report(name: string, params: ReportParams = {}) {
    return this.read<FirmScreen>(`/reports/${seg(name)}${reportQuery(params)}`);
  }

  checklist(jobId: string) {
    return this.read<Checklist>(`/jobs/${seg(jobId)}/checklist`);
  }

  saveChecklist(jobId: string, items: ChecklistItem[], version: number) {
    return this.api.request<Checklist>(
      'PUT',
      `${BASE}/jobs/${seg(jobId)}/checklist`,
      { items: items.map(({ text, done }) => ({ text, done })) },
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }

  comments(record: string) {
    return this.read<FirmCommentPage>(`/comments?record=${seg(record)}&limit=100`);
  }

  addComment(record: string, body: string, mentions: string[]) {
    return this.api.request<FirmComment>(
      'POST',
      `${BASE}/comments`,
      { record, body, ...(mentions.length > 0 ? { mentions } : {}) },
      { idempotencyKey: newIdempotencyKey(), language: this.language() },
    );
  }

  eventsUrl() {
    return this.api.urlFor(`${BASE}/events`);
  }

  transition(type: RecordType, id: string, version: number, body: TransitionRequest) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `${BASE}/${type}/${seg(id)}/transitions`,
      body,
      { ifMatch: `"${version}"`, language: this.language() },
    );
  }
}

/** Turns a call into the panel's `Outcome`: the problem of a refused call, never a thrown error. */
export async function outcomeOf(call: () => Promise<unknown>): Promise<Outcome> {
  try {
    await call();
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, problem: { status: e.status, code: e.code } };
    throw e;
  }
}
