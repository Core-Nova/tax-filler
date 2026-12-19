import type { FirmService, RecordType } from './records.js';

/**
 * The record kinds of the Workflows page (AF52). Lifecycles come from each owning service's `GET /v1/record-kinds`
 * (statuses, terminal ones, moves and automatic moves, as the service enforces them); the BFF keeps only the routing:
 * which wire `type` a record type of `/api/firm/v1/{records}` is.
 */
export const RECORD_KIND_TYPES: Record<RecordType, string> = {
  clients: 'client',
  entities: 'entity',
  contacts: 'contact',
  engagements: 'engagement',
  services: 'service',
  proposals: 'proposal',
  poas: 'poa',
  keps: 'kep',
  jobs: 'job',
  tasks: 'task',
  deadlines: 'deadline',
  requests: 'request',
  meetings: 'meeting',
  'nra-letters': 'nra_letter',
  approvals: 'approval',
  'time-entries': 'time_entry',
  timesheets: 'timesheet',
  automations: 'automation',
  'job-templates': 'job_template',
  mailboxes: 'mailbox',
  'triage-items': 'triage_item',
  messages: 'message',
  threads: 'thread',
  templates: 'template',
  files: 'file',
  invoices: 'invoice',
  'extra-work': 'extra_work',
  'aml-files': 'aml_file',
  members: 'member',
  invites: 'invite',
  absences: 'absence',
  assignments: 'assignment',
  facts: 'fact',
  'intake-forms': 'intake_form',
  'portal-access': 'portal_access',
  leads: 'lead',
  'related-people': 'related_person',
};

/** The services that serve `GET /v1/record-kinds`; the BFF asks each of them in parallel. */
export const LIFECYCLE_SERVICES: readonly FirmService[] = ['work'];

/**
 * Statuses of the kinds whose owner does not serve its lifecycles yet (A-AF52b), in lifecycle order; the page shows
 * them as `origin: bff`. A service that starts serving `GET /v1/record-kinds` joins [LIFECYCLE_SERVICES] and its rows
 * leave this table (test/workflows.test.ts checks the two never overlap).
 */
export const LISTED_STATUSES: Partial<Record<RecordType, readonly string[]>> = {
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
