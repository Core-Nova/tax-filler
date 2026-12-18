import type { RecordType } from './records.js';

/**
 * The statuses of each record type's state machine, where a record starts first and then the usual path, side
 * states last (each Kotlin service's model/RecordKinds.kt, document-service firm/model.py, identity FirmMapper).
 * The Workflows page (AF52, `GET /api/firm/v1/workflows`) serves them, and test/firmRecords.test.ts checks every
 * one has a bg and en label in RECORD_COPY. A service that adds a status adds it here and in the copy.
 */
export const RECORD_STATUSES: Record<RecordType, readonly string[]> = {
  jobs: [
    'waiting',
    'in_progress',
    'review',
    'client_approval',
    'ready_to_file',
    'filed',
    'invoiced',
  ],
  tasks: ['open', 'in_progress', 'done', 'cancelled'],
  deadlines: ['upcoming', 'met', 'missed'],
  requests: ['sent', 'viewed', 'partial', 'complete', 'cancelled'],
  meetings: ['scheduled', 'accepted', 'done', 'cancelled'],
  'nra-letters': ['received', 'drafting', 'approval', 'filed', 'closed'],
  approvals: ['sent', 'approved', 'query'],
  'time-entries': ['open', 'submitted', 'approved'],
  timesheets: ['open', 'submitted', 'approved'],
  automations: ['on', 'off'],
  'job-templates': ['active', 'paused'],
  clients: ['prospect', 'client', 'leaving', 'former'],
  entities: ['active', 'dormant', 'closed'],
  contacts: ['active', 'inactive'],
  services: ['live', 'retired'],
  engagements: ['active', 'ended'],
  proposals: ['draft', 'sent', 'viewed', 'signed', 'declined', 'withdrawn'],
  poas: ['draft', 'signing', 'signed', 'active', 'renewing', 'revoked'],
  keps: ['valid', 'ordered'],
  mailboxes: ['setup', 'testing', 'live', 'paused'],
  'triage-items': ['new', 'assigned', 'waiting', 'snoozed', 'done'],
  messages: ['received', 'read', 'sent'],
  threads: ['open', 'archived'],
  templates: ['draft', 'live', 'archived'],
  files: [
    'uploading',
    'to_sort',
    'received',
    'reviewed',
    'booked',
    'unreadable',
    'not_needed',
    'rejected',
  ],
  invoices: ['draft', 'issued', 'partial', 'paid', 'overdue', 'credited'],
  'extra-work': ['open', 'billed', 'written_off'],
  'aml-files': ['draft', 'submitted', 'approved', 'rejected', 'rereview'],
  members: ['active', 'inactive'],
  invites: ['open', 'accepted', 'cancelled', 'expired'],
  absences: ['set'],
  assignments: ['active'],
  facts: ['pinned'],
  'intake-forms': ['draft', 'sent', 'submitted'],
  'portal-access': ['invited', 'active', 'removed'],
  leads: ['new', 'contacted', 'proposal_sent', 'won', 'lost'],
  'related-people': ['active'],
};
