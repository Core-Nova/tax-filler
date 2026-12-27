/**
 * Firm records (AX05): which service owns each record type of `/api/firm/v1/{records}` (contracts/openapi/bff-firm.yaml)
 * and the shapes the BFF passes through. Services answer with keys; the BFF adds labels (services/records.ts).
 */
import type { BffFirmApi, RecordEnvelope, RecordPage, RecordType } from '@taxfiller/api-types';

export type { RecordEnvelope, RecordPage, RecordType };

export type FirmService =
  | 'identity'
  | 'practice'
  | 'work'
  | 'conversation'
  | 'compliance'
  | 'billing'
  | 'document'
  | 'insights'
  /** Not record owners: the services the member's own notifications, the firm access log and the penalty rules come from. */
  | 'notification'
  | 'audit'
  | 'taxengine'
  /** AF57: a firm's client's questionnaire (her case, read by the firm under her firm grant). */
  | 'filing'
  /** TX15: accounting profiles and the VAT months of client entities (routes/firmAccounting.ts, routes/firmVat.ts). */
  | 'accounting';

/** The owner of every record type; the service answers the same path under `/v1/<type>`. */
export const RECORD_OWNERS: Record<RecordType, FirmService> = {
  clients: 'practice',
  entities: 'practice',
  contacts: 'practice',
  engagements: 'practice',
  services: 'practice',
  proposals: 'practice',
  poas: 'practice',
  keps: 'practice',
  jobs: 'work',
  tasks: 'work',
  deadlines: 'work',
  requests: 'work',
  meetings: 'work',
  'nra-letters': 'work',
  approvals: 'work',
  'time-entries': 'work',
  timesheets: 'work',
  automations: 'work',
  'job-templates': 'work',
  mailboxes: 'conversation',
  'triage-items': 'conversation',
  messages: 'conversation',
  threads: 'conversation',
  templates: 'conversation',
  files: 'document',
  invoices: 'billing',
  'extra-work': 'billing',
  'aml-files': 'compliance',
  members: 'identity',
  invites: 'identity',
  absences: 'identity',
  assignments: 'practice',
  facts: 'practice',
  'intake-forms': 'practice',
  'portal-access': 'practice',
  leads: 'practice',
  'related-people': 'practice',
  registrations: 'work',
};

export function isRecordType(value: string): value is RecordType {
  return Object.hasOwn(RECORD_OWNERS, value);
}

/** What the browser asked for, as the record helper forwards it. */
export type RecordOperation =
  | { kind: 'list'; query: string }
  /** `show`: asks for what is in a paper with special data (files only, TX21). */
  | { kind: 'read'; id: string; show?: 'special' }
  | { kind: 'create'; body: unknown }
  | { kind: 'edit'; id: string; body: unknown }
  | { kind: 'transition'; id: string; body: unknown }
  | { kind: 'delete'; id: string }
  | { kind: 'history'; id: string; query: string }
  | { kind: 'bulk'; body: unknown }
  | { kind: 'send'; id: string; body: unknown }
  /** A triage item's command (`POST /v1/triage-items/{id}/{command}`): assign, wait, snooze, done, file, priority, to-task. */
  | { kind: 'command'; id: string; command: string; body?: unknown }
  /** Mails a portal access's contact the invitation (again): `POST /v1/portal-access/{id}/invite`. */
  | { kind: 'invite'; id: string };

export type Language = 'bg' | 'en';

/** A 409 of the record pattern, passed to the browser unchanged. */
export type ConflictProblem = BffFirmApi.components['schemas']['ConflictProblem'];

/** One call to the service that owns a record type. */
export interface RecordCall {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** `/v1/<type>...` with its query string, already encoded. */
  path: string;
  body?: unknown;
  /** A body sent as it came (a CSV file, AF41); the call's `content-type` header names it. Never parsed or logged. */
  raw?: Buffer;
  headers: Record<string, string>;
  /** Deadline of the call (composed screens: 2 s); the default of `callJson` otherwise. */
  timeoutMs?: number;
  /** How long the first byte may take, for a call that works before it answers (a VAT month is computed); else the default. */
  connectTimeoutMs?: number;
}
