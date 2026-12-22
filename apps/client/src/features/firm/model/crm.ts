import type { RecordEnvelope } from '@taxfiller/api-types';

/** The stages of a lead in pipeline order (practice-service `LeadKind`); the server's `actions` say which moves are open. */
export const LEAD_STAGES = ['new', 'contacted', 'proposal_sent', 'won', 'lost'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LOST_REASONS = ['price', 'competitor', 'no_response', 'not_a_fit', 'other'] as const;

/** Where a client or lead came from (`REFERRAL_SOURCES` of practice-service). */
export const REFERRAL_SOURCES = [
  'client',
  'partner',
  'accountant',
  'web',
  'event',
  'advertising',
  'other',
  // AF56: set by the server for a person who signed up on the firm's public page
  'self_signup',
] as const;

export const RELATIONS = [
  'spouse',
  'parent',
  'child',
  'sibling',
  'partner',
  'shareholder',
  'guardian',
  'other',
] as const;

export const LEAD_KINDS = ['person', 'company', 'family'] as const;

/** At most this many facts stay pinned on a client (practice-service `FactRules.MAX_PINNED`). */
export const MAX_PINNED = 10;

export interface LeadView {
  stage: string;
  ownerId: string;
  nextStepOn: string;
  nextStep: string;
  referralSource: string;
  lostReason: string;
  clientId: string;
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The fields of a lead record the board shows; absent ones are empty text. */
export function leadView(lead: RecordEnvelope): LeadView {
  const data = lead.data as Record<string, unknown>;
  return {
    stage: lead.status.key,
    ownerId: str(data.ownerId),
    nextStepOn: str(data.nextStepOn),
    nextStep: str(data.nextStep),
    referralSource: str(data.referralSource),
    lostReason: str(data.lostReason),
    clientId: str(data.clientId),
  };
}

function stageOrder(lead: RecordEnvelope): number {
  const i = LEAD_STAGES.indexOf(lead.status.key as LeadStage);
  return i < 0 ? LEAD_STAGES.length : i;
}

/** Open stages first in pipeline order, then by the nearest next step (none last), then by name. */
export function sortLeads(leads: RecordEnvelope[]): RecordEnvelope[] {
  return [...leads].sort((a, b) => {
    const byStage = stageOrder(a) - stageOrder(b);
    if (byStage !== 0) return byStage;
    const da = leadView(a).nextStepOn || '9999-99-99';
    const db = leadView(b).nextStepOn || '9999-99-99';
    if (da !== db) return da < db ? -1 : 1;
    return String(a.data.name ?? '').localeCompare(String(b.data.name ?? ''));
  });
}

/** How many leads are in each stage. */
export function stageCounts(leads: RecordEnvelope[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const lead of leads) counts[lead.status.key] = (counts[lead.status.key] ?? 0) + 1;
  return counts;
}

/** The leads of one stage; an empty `stage` keeps all of them. */
export function inStage(leads: RecordEnvelope[], stage: string): RecordEnvelope[] {
  return stage === '' ? leads : leads.filter((l) => l.status.key === stage);
}

/** Whether an open lead's next step day (`YYYY-MM-DD`) is before [today]. */
export function stepOverdue(view: LeadView, today: string): boolean {
  const open = view.stage !== 'won' && view.stage !== 'lost';
  return open && view.nextStepOn !== '' && view.nextStepOn < today;
}

export interface LeadForm {
  name: string;
  kind: string;
  contactName: string;
  email: string;
  referralSource: string;
  ownerId: string;
  nextStepOn: string;
  nextStep: string;
}

export const EMPTY_LEAD: LeadForm = {
  name: '',
  kind: 'person',
  contactName: '',
  email: '',
  referralSource: '',
  ownerId: '',
  nextStepOn: '',
  nextStep: '',
};

/** What is wrong with a lead form, or null (the first problem only). */
export function leadProblem(form: LeadForm): 'name' | 'email' | 'date' | null {
  if (form.name.trim() === '') return 'name';
  const email = form.email.trim();
  if (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'email';
  const day = form.nextStepOn.trim();
  if (day !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))) {
    return 'date';
  }
  return null;
}

/** The body of a new lead: only what was filled in. */
export function leadBody(form: LeadForm): Record<string, unknown> {
  const body: Record<string, unknown> = { name: form.name.trim(), kind: form.kind };
  const optional: [string, string][] = [
    ['contactName', form.contactName.trim()],
    ['email', form.email.trim()],
    ['referralSource', form.referralSource],
    ['ownerId', form.ownerId],
    ['nextStepOn', form.nextStepOn.trim()],
    ['nextStep', form.nextStep.trim()],
  ];
  for (const [key, value] of optional) if (value !== '') body[key] = value;
  return body;
}

/** The body of a link to another client group (people of other groups are linked through the API the same way). */
export function relatedBody(
  clientId: string,
  relatedClientId: string,
  relation: string,
  label: string,
) {
  return {
    clientId,
    relatedClientId,
    relation,
    ...(label.trim() ? { label: label.trim() } : {}),
  };
}

/** The referral fields of a client group record. */
export function referralOf(client: RecordEnvelope): { source: string; note: string } {
  const data = client.data as Record<string, unknown>;
  return { source: str(data.referralSource), note: str(data.referralNote) };
}

/** The patch that saves a referral: a cleared source or note is sent as null (merge patch removes it). */
export function referralPatch(source: string, note: string) {
  return {
    referralSource: source === '' ? null : source,
    referralNote: note.trim() === '' ? null : note.trim(),
  };
}

/** Whether a failed read says the CRM flag is off for the firm (the service answers 404 `not_found`). */
export function crmOff(code: string): boolean {
  return code === 'not_found';
}
