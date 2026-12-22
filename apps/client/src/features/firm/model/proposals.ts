import type { RecordEnvelope } from '@taxfiller/api-types';
import { moneyLine } from './engagements';
import { titleOf } from './rows';

/** The statuses of practice-service's `ProposalKind`: the e-signature path and the three ways a proposal ends. */
export const PROPOSAL_STATUSES = [
  'draft',
  'sent',
  'viewed',
  'signed',
  'declined',
  'withdrawn',
  'expired',
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/** The list's filters: still out (draft, sent, viewed), signed, ended (declined, withdrawn, expired), all. */
export const PROPOSAL_FILTERS = ['open', 'signed', 'ended', 'all'] as const;
export type ProposalFilter = (typeof PROPOSAL_FILTERS)[number];

const OPEN = new Set<string>(['draft', 'sent', 'viewed']);
const ENDED = new Set<string>(['declined', 'withdrawn', 'expired']);

/** Whether a proposal belongs to a filter; a status the client does not know shows only under All. */
export function inFilter(record: RecordEnvelope, filter: ProposalFilter): boolean {
  const key = record.status.key;
  if (filter === 'all') return true;
  if (filter === 'open') return OPEN.has(key);
  if (filter === 'ended') return ENDED.has(key);
  return key === 'signed';
}

/** How many proposals each filter holds, for the chips. */
export function filterCounts(items: RecordEnvelope[]): Record<ProposalFilter, number> {
  return {
    open: items.filter((r) => inFilter(r, 'open')).length,
    signed: items.filter((r) => inFilter(r, 'signed')).length,
    ended: items.filter((r) => inFilter(r, 'ended')).length,
    all: items.length,
  };
}

interface LineData {
  serviceKey?: string;
  entityId?: string;
  from?: string;
  fee?: { amount?: string; currency?: string };
}

interface ProposalData {
  clientId?: string;
  title?: string;
  validUntil?: string;
  lines?: LineData[];
  total?: { amount?: string; currency?: string };
  sentAt?: string;
  viewedAt?: string;
  signedAt?: string;
  declineReason?: string;
  kind?: string;
}

/** One line of a proposal as the detail page shows it. */
export interface ProposalLine {
  serviceKey: string;
  entityId: string | null;
  from: string;
  fee: string;
}

/** The lines as stored: service, the company it is for (when named), the start and the fee. */
export function proposalLines(record: RecordEnvelope): ProposalLine[] {
  const lines = (record.data as ProposalData).lines ?? [];
  return lines.map((l) => ({
    serviceKey: l.serviceKey ?? '',
    entityId: l.entityId ?? null,
    from: l.from ?? '',
    fee: moneyLine(l.fee),
  }));
}

/** What the detail page reads from a proposal's data besides its lines. */
export function proposalFacts(record: RecordEnvelope) {
  const d = record.data as ProposalData;
  return {
    title: d.title ?? record.id.slice(0, 8),
    clientId: d.clientId ?? '',
    total: moneyLine(d.total),
    validUntil: d.validUntil ?? '',
    sentAt: d.sentAt ?? '',
    viewedAt: d.viewedAt ?? '',
    signedAt: d.signedAt ?? '',
    declineReason: d.declineReason ?? '',
    renewal: d.kind === 'renewal',
  };
}

/** The steps of the e-signature path, in order. */
export const SIGN_STEPS = ['draft', 'sent', 'viewed', 'signed'] as const;
export type SignStepKey = (typeof SIGN_STEPS)[number];

export interface SignPath {
  steps: { key: SignStepKey; done: boolean; at: string }[];
  /** How it ended when it did not end signed: declined, withdrawn or expired. */
  ended: 'declined' | 'withdrawn' | 'expired' | null;
}

/** How far the proposal got on the way to a signature, from its status and the times the server set. */
export function signPath(record: RecordEnvelope): SignPath {
  const facts = proposalFacts(record);
  const key = record.status.key;
  const reachedByStatus = SIGN_STEPS.indexOf(key as SignStepKey);
  const stamps = [facts.sentAt, facts.viewedAt, facts.signedAt];
  // the last step with a time the server set (sent 1, viewed 2, signed 3), 0 when none is set
  const reachedByTimes = stamps.reduce((last, at, i) => (at ? i + 1 : last), 0);
  const reached = Math.max(reachedByStatus, reachedByTimes);
  const times: Record<SignStepKey, string> = {
    draft: '',
    sent: facts.sentAt,
    viewed: facts.viewedAt,
    signed: facts.signedAt,
  };
  return {
    steps: SIGN_STEPS.map((step, i) => ({ key: step, done: i <= reached, at: times[step] })),
    ended: ENDED.has(key) ? (key as SignPath['ended']) : null,
  };
}

export const PROPOSALS_HREF = '/firm/proposals';
export const NEW_PROPOSAL_HREF = '/firm/proposals/new';

/** The address of one proposal's page. */
export const proposalHref = (id: string) => `${PROPOSALS_HREF}/${encodeURIComponent(id)}`;

/** The name of a catalogue service by its key; the key itself when the firm has no such service. */
export function serviceNameOf(services: RecordEnvelope[], key: string): string {
  const match = services.find((s) => (s.data as { key?: string }).key === key);
  return match ? titleOf(match) : key;
}
