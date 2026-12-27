import { RECORD_OWNERS, type FirmService, type RecordType } from './records.js';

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
  registrations: 'registration',
};

/**
 * The services that serve `GET /v1/record-kinds`; the BFF asks each of them in parallel. Every owner of a record type
 * serves it (AF52f), so this is the set of owners; a service that does not answer leaves only its own kinds
 * unavailable on the page.
 */
export const LIFECYCLE_SERVICES: readonly FirmService[] = [
  ...new Set(Object.values(RECORD_OWNERS)),
];
