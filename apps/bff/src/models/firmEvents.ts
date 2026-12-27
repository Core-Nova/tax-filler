/**
 * The firm event stream `GET /api/firm/v1/events` (AX13 slice B): which NATS events become which `{type, id}` for the
 * open screens. Only the type and the record id leave the BFF, never another field of the payload.
 */
import type { PortalAccessChanged } from './portal.js';

/** One event as the stream sends it, with what the BFF needs to route it (firm, client) and to resume (`id`). */
export interface FirmEvent {
  /** `<occurredAt ms>-<eventId>`: the SSE `id`, ordered by time across replicas. */
  seq: string;
  firmId: string;
  /** The record's client group, when the record has one: only members who may see it get the event. */
  clientId?: string;
  /** `job.changed`, `invoice.changed`, ... */
  type: string;
  /** The record id. */
  id: string;
  /** Set on `identity.member.deactivated.v1`: that member's streams end. */
  deactivatedMember?: string;
  /** Set on `practice.client.access_changed.v1`: who may see this client changed. */
  accessChanged?: boolean;
}

/** Receives one NATS message: its subject and its parsed JSON payload (undefined when it is not JSON). */
export type BusHandler = (subject: string, payload: unknown) => void;

/** Where firm events come from (NATS JetStream in production, a fake in tests). */
export interface FirmEventBus {
  /** Receives every new message on these subjects (each replica sees each one). */
  subscribe(subjects: string[], handler: BusHandler): Promise<void>;
}

/** Feeds the portal access projection (`practice.portal.access_changed.v1`), acknowledging each applied event. */
export interface PortalAccessFeed {
  consumePortalAccess(apply: (event: PortalAccessChanged) => Promise<void>): Promise<void>;
}

/** Subject → the event type sent and the payload field holding the record id. */
export const FIRM_EVENT_TYPES: Record<string, { type: string; idField: string }> = {
  'work.job.status_changed.v1': { type: 'job.changed', idField: 'jobId' },
  'work.job.assigned.v1': { type: 'job.changed', idField: 'jobId' },
  'work.job.planned.v1': { type: 'job.changed', idField: 'jobId' },
  'work.request.sent.v1': { type: 'request.changed', idField: 'requestId' },
  'work.request.completed.v1': { type: 'request.changed', idField: 'requestId' },
  // AF58: a line of a document request changed state (upload, her answer, the firm's check, the return's sync)
  'work.request.item_changed.v1': { type: 'request.changed', idField: 'requestId' },
  'work.approval.requested.v1': { type: 'approval.changed', idField: 'approvalId' },
  'work.approval.answered.v1': { type: 'approval.changed', idField: 'approvalId' },
  'work.meeting.changed.v1': { type: 'meeting.changed', idField: 'meetingId' },
  'work.deadline.due_soon.v1': { type: 'deadline.changed', idField: 'deadlineId' },
  'work.deadline.missed.v1': { type: 'deadline.changed', idField: 'deadlineId' },
  'work.deadline.closed.v1': { type: 'deadline.changed', idField: 'deadlineId' },
  'work.time_entry.changed.v1': { type: 'time-entry.changed', idField: 'timeEntryId' },
  'work.timesheet.submitted.v1': { type: 'timesheet.changed', idField: 'memberId' },
  'work.timesheet.approved.v1': { type: 'timesheet.changed', idField: 'memberId' },
  'practice.client.status_changed.v1': { type: 'client.changed', idField: 'clientId' },
  'practice.client.access_changed.v1': { type: 'client.changed', idField: 'clientId' },
  // AF56: a sign-up from the public page became a prospect with a lead
  'practice.client.self_signed_up.v1': { type: 'lead.changed', idField: 'leadId' },
  // AF57: an answer of a firm's client's questionnaire was saved: `client.changed` of `firmClientId` when the event names
  // it (firmEventOf), else `questionnaire.changed` with the case id
  'case.answers_changed': { type: 'questionnaire.changed', idField: 'caseId' },
  'practice.engagement.created.v1': { type: 'engagement.changed', idField: 'engagementId' },
  'practice.engagement.ended.v1': { type: 'engagement.changed', idField: 'engagementId' },
  'practice.proposal.sent.v1': { type: 'proposal.changed', idField: 'proposalId' },
  'practice.proposal.signed.v1': { type: 'proposal.changed', idField: 'proposalId' },
  'practice.poa.signed.v1': { type: 'poa.changed', idField: 'poaId' },
  'practice.poa.expiring.v1': { type: 'poa.changed', idField: 'poaId' },
  'practice.kep.expiring.v1': { type: 'kep.changed', idField: 'kepId' },
  'conversation.triage.item_created.v1': { type: 'triage-item.changed', idField: 'itemId' },
  'conversation.triage.item_changed.v1': { type: 'triage-item.changed', idField: 'itemId' },
  'conversation.message.received.v1': { type: 'message.changed', idField: 'messageId' },
  'conversation.message.sent.v1': { type: 'message.changed', idField: 'messageId' },
  'compliance.aml.submitted.v1': { type: 'aml-file.changed', idField: 'amlFileId' },
  'compliance.aml.high_risk.v1': { type: 'aml-file.changed', idField: 'amlFileId' },
  'compliance.aml.approved.v1': { type: 'aml-file.changed', idField: 'amlFileId' },
  'compliance.aml.rereview_due.v1': { type: 'aml-file.changed', idField: 'amlFileId' },
  'billing.firm_invoice.issued.v1': { type: 'invoice.changed', idField: 'invoiceId' },
  'billing.firm_invoice.paid.v1': { type: 'invoice.changed', idField: 'invoiceId' },
  'billing.firm_invoice.overdue.v1': { type: 'invoice.changed', idField: 'invoiceId' },
  'billing.firm_invoice.credited.v1': { type: 'invoice.changed', idField: 'invoiceId' },
  'identity.member.joined.v1': { type: 'member.changed', idField: 'userId' },
  'identity.member.deactivated.v1': { type: 'member.changed', idField: 'userId' },
  'identity.member.absence_set.v1': { type: 'absence.changed', idField: 'absenceId' },
  'identity.member.absence_removed.v1': { type: 'absence.changed', idField: 'absenceId' },
};

/** The stream type of a client chat that changed (AF15): its thread id is the event id; the client re-reads the chat. */
export const CHAT_CHANGED = 'chat.changed';

/**
 * AF15: the events that change a client's chat: a contact's message (`message.received` with channel `chat`; an e-mail
 * is not chat), a member's message and a read marker that moved. Each becomes `chat.changed` with the thread id, for the
 * firm stream and for the portal stream of the client's contacts.
 */
export const CHAT_EVENT_SUBJECTS = [
  'conversation.message.received.v1',
  'conversation.message.sent.v1',
  'conversation.chat.read.v1',
];

/**
 * The subjects the BFF subscribes to: exactly the events above. Its NATS user may subscribe to these and nothing else
 * (P06a: the `bff_receive...` operations of contracts/asyncapi/events.yaml; scripts/nats-auth.test.mjs keeps both equal).
 */
export const FIRM_EVENT_SUBJECTS = [
  ...new Set([...Object.keys(FIRM_EVENT_TYPES), ...CHAT_EVENT_SUBJECTS]),
];

/** AF58: the portal stream's request event, for the contact's own client groups (`clientId` in the payload). */
const REQUEST_ITEM_CHANGED = 'work.request.item_changed.v1';

/** The subjects of the portal stream: chat (AF15) and the lines of her document requests (AF58). */
export const PORTAL_EVENT_SUBJECTS = [...CHAT_EVENT_SUBJECTS, REQUEST_ITEM_CHANGED];

const DEACTIVATED = 'identity.member.deactivated.v1';
const ANSWERS_CHANGED = 'case.answers_changed';
const ACCESS_CHANGED = 'practice.client.access_changed.v1';

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/**
 * The stream event of one NATS message, or undefined for a subject the stream does not send or a payload without a
 * firm or record id. `receivedAt` stands in for a missing `occurredAt`.
 */
export function firmEventOf(
  subject: string,
  payload: unknown,
  receivedAt: number,
): FirmEvent | undefined {
  const kind = FIRM_EVENT_TYPES[subject];
  if (!kind || typeof payload !== 'object' || payload === null) return undefined;
  const fields = payload as Record<string, unknown>;
  const firmId = text(fields.firmId);
  const id = text(fields[kind.idField]);
  if (!firmId || !id) return undefined;
  const occurred = Date.parse(text(fields.occurredAt) ?? '');
  const at = Number.isNaN(occurred) ? receivedAt : occurred;
  const event: FirmEvent = {
    seq: `${at}-${text(fields.eventId) ?? id}`,
    firmId,
    type: kind.type,
    id,
  };
  const clientId = text(fields.clientId);
  if (clientId) event.clientId = clientId;
  const firmClientId = subject === ANSWERS_CHANGED ? text(fields.firmClientId) : undefined;
  if (firmClientId)
    Object.assign(event, { type: 'client.changed', id: firmClientId, clientId: firmClientId });
  if (subject === DEACTIVATED) event.deactivatedMember = id;
  if (subject === ACCESS_CHANGED) event.accessChanged = true;
  return event;
}

/**
 * The `chat.changed` event of one NATS message (AF15), or undefined when it is no chat event: another subject, an
 * e-mail, or a payload without firm, thread or client. The seq is the thread's own (`<time>-<eventId>-chat`), so it
 * never equals the record event made of the same message.
 */
export function chatEventOf(
  subject: string,
  payload: unknown,
  receivedAt: number,
): FirmEvent | undefined {
  if (!CHAT_EVENT_SUBJECTS.includes(subject) || typeof payload !== 'object' || payload === null)
    return undefined;
  const fields = payload as Record<string, unknown>;
  if (fields.channel !== undefined && fields.channel !== 'chat') return undefined;
  const firmId = text(fields.firmId);
  const threadId = text(fields.threadId);
  const clientId = text(fields.clientId);
  if (!firmId || !threadId || !clientId) return undefined;
  const occurred = Date.parse(text(fields.occurredAt) ?? '');
  const at = Number.isNaN(occurred) ? receivedAt : occurred;
  const seq = `${at}-${text(fields.eventId) ?? threadId}-chat`;
  return { seq, firmId, clientId, type: CHAT_CHANGED, id: threadId };
}

/** The portal stream's events of one NATS message (AF15): `chat.changed` only. */
export function chatEventsOf(subject: string, payload: unknown, receivedAt: number): FirmEvent[] {
  const event = chatEventOf(subject, payload, receivedAt);
  return event ? [event] : [];
}

/**
 * The portal stream's events of one NATS message: `chat.changed` (AF15) and `request.changed` for a line of a request of
 * one of her client groups (AF58; only events with a `clientId`, which the portal access check needs).
 */
export function portalEventsOf(subject: string, payload: unknown, receivedAt: number): FirmEvent[] {
  if (subject !== REQUEST_ITEM_CHANGED) return chatEventsOf(subject, payload, receivedAt);
  const event = firmEventOf(subject, payload, receivedAt);
  return event?.clientId ? [event] : [];
}

/** Every stream event of one NATS message: the record event and, for chat, `chat.changed` (AF15). */
export function firmEventsOf(subject: string, payload: unknown, receivedAt: number): FirmEvent[] {
  return [
    firmEventOf(subject, payload, receivedAt),
    chatEventOf(subject, payload, receivedAt),
  ].filter((event): event is FirmEvent => event !== undefined);
}

/** Orders two `seq` values (time first, then the event id); negative when `a` came first. */
export function compareSeq(a: string, b: string): number {
  const [aTime, ...aRest] = a.split('-');
  const [bTime, ...bRest] = b.split('-');
  const byTime = Number(aTime) - Number(bTime);
  if (byTime !== 0 && !Number.isNaN(byTime)) return byTime;
  const aId = aRest.join('-');
  const bId = bRest.join('-');
  if (aId === bId) return 0;
  return aId < bId ? -1 : 1;
}
