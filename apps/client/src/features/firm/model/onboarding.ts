import type { FirmScreen, RecordAction, RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { leadView, sortLeads } from './crm';
import { envelopesOf, isPartial } from './screens';

/**
 * The onboarding board (demo "Onboarding"): one card per lead, from first enquiry to an active client. The stages are
 * the demo's; each is read from the records the services already keep (lead, client group, meeting, AML file,
 * proposal), joined by the client group a lead made when it was taken on (`win`).
 */
export const ONBOARDING_STAGES = [
  'enquiry',
  'meeting',
  'aml',
  'proposal',
  'signed',
  'active',
] as const;
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number] | 'lost';

/** The stages of the "open" view: everything not yet an active client and not lost. */
export const OPEN_STAGES: readonly OnboardingStage[] = ONBOARDING_STAGES.filter(
  (s) => s !== 'active',
);

/** The next step a card offers, through the existing flows. */
export type NextStep =
  /** Take the enquiry on: the lead's `win` move makes the client group (a prospect). */
  | { kind: 'prospect'; action: RecordAction }
  | { kind: 'book' }
  | { kind: 'startAml' }
  | { kind: 'openAml'; id: string }
  | { kind: 'draftProposal' }
  | { kind: 'sendProposal'; proposal: RecordEnvelope }
  | { kind: 'openProposal'; id: string }
  | { kind: 'openClient' };

export interface OnboardingCard {
  /** The lead's id: one card per lead. */
  id: string;
  lead: RecordEnvelope;
  name: string;
  /** The client group the lead made; empty while it is an enquiry only. */
  clientId: string;
  ownerId: string;
  stage: OnboardingStage;
  meeting: RecordEnvelope | undefined;
  aml: RecordEnvelope | undefined;
  proposal: RecordEnvelope | undefined;
  intake: RecordEnvelope | undefined;
  next: NextStep | null;
  /** The record the card opens in the side sheet: the one of its stage. */
  open: { type: RecordType; id: string };
}

/** The records of one client group the board joins to its lead. */
interface Joined {
  meeting: RecordEnvelope | undefined;
  aml: RecordEnvelope | undefined;
  proposal: RecordEnvelope | undefined;
  intake: RecordEnvelope | undefined;
}

const CLOSED_PROPOSAL = new Set(['declined', 'withdrawn', 'expired']);

const clientOf = (record: RecordEnvelope): string => {
  const value = (record.data as { clientId?: unknown }).clientId;
  return typeof value === 'string' ? value : '';
};

/** The records of each client group, keyed by its id; `pick` decides which of several wins. */
function byClient(
  records: RecordEnvelope[],
  pick: (current: RecordEnvelope, next: RecordEnvelope) => RecordEnvelope = (c) => c,
): Map<string, RecordEnvelope> {
  const map = new Map<string, RecordEnvelope>();
  for (const record of records) {
    const id = clientOf(record);
    if (id === '') continue;
    const current = map.get(id);
    map.set(id, current ? pick(current, record) : record);
  }
  return map;
}

/** How far a proposal is: signed first, then out with the client, then a draft. */
function proposalRank(record: RecordEnvelope): number {
  const order = ['signed', 'viewed', 'sent', 'draft'];
  const i = order.indexOf(record.status.key);
  return i < 0 ? order.length : i;
}

const furtherProposal = (a: RecordEnvelope, b: RecordEnvelope) =>
  proposalRank(b) < proposalRank(a) ? b : a;

/** An approved AML file wins over one still in work. */
const furtherAml = (a: RecordEnvelope, b: RecordEnvelope) =>
  a.status.key !== 'approved' && b.status.key === 'approved' ? b : a;

/** The stage of a lead from what its client group has (first match wins, from the end of the road back). */
export function stageOf(
  lead: RecordEnvelope,
  joined: Joined,
  isActive: (clientId: string) => boolean,
): OnboardingStage {
  const { clientId } = leadView(lead);
  if (lead.status.key === 'lost') return 'lost';
  if (clientId !== '' && isActive(clientId)) return 'active';
  if (joined.proposal?.status.key === 'signed') return 'signed';
  if (joined.proposal) return 'proposal';
  if (joined.aml) return 'aml';
  if (joined.meeting) return 'meeting';
  return 'enquiry';
}

const amlApproved = (aml: RecordEnvelope | undefined) => aml?.status.key === 'approved';

/** What a card offers next; null when nothing is left or the member may not take the step. */
export function nextStepOf(
  stage: OnboardingStage,
  lead: RecordEnvelope,
  joined: Joined,
): NextStep | null {
  const hasClient = leadView(lead).clientId !== '';
  switch (stage) {
    case 'enquiry': {
      if (hasClient) return { kind: 'book' };
      const win = lead.actions.find((a) => a.key === 'win');
      return win ? { kind: 'prospect', action: win } : null;
    }
    case 'meeting':
      return { kind: 'startAml' };
    case 'aml':
      if (amlApproved(joined.aml)) return { kind: 'draftProposal' };
      return joined.aml ? { kind: 'openAml', id: joined.aml.id } : null;
    case 'proposal':
      return joined.proposal ? proposalStep(joined.proposal) : null;
    case 'signed':
      return joined.aml && !amlApproved(joined.aml)
        ? { kind: 'openAml', id: joined.aml.id }
        : { kind: 'openClient' };
    case 'active':
      return { kind: 'openClient' };
    default:
      return null;
  }
}

function proposalStep(proposal: RecordEnvelope): NextStep {
  return proposal.actions.some((a) => a.key === 'send')
    ? { kind: 'sendProposal', proposal }
    : { kind: 'openProposal', id: proposal.id };
}

/** The record a card opens: the one its stage is about, else the lead itself. */
export function openTarget(
  stage: OnboardingStage,
  lead: RecordEnvelope,
  joined: Joined,
): { type: RecordType; id: string } {
  const { clientId } = leadView(lead);
  if (stage === 'active' && clientId) return { type: 'clients', id: clientId };
  if ((stage === 'signed' || stage === 'proposal') && joined.proposal)
    return { type: 'proposals', id: joined.proposal.id };
  if (stage === 'aml' && joined.aml) return { type: 'aml-files', id: joined.aml.id };
  if (stage === 'meeting' && joined.meeting) return { type: 'meetings', id: joined.meeting.id };
  return { type: 'leads', id: lead.id };
}

/**
 * Whether a client group is active: it is not among the prospects. Known only when the prospects list arrived whole
 * (not failed, not hidden, not cut at the page size); otherwise nobody is taken for active.
 */
function activeTest(screen: FirmScreen): (clientId: string) => boolean {
  const section = screen.sections.find((s) => s.key === 'prospects');
  const items = envelopesOf(screen, 'prospects');
  const whole =
    section !== undefined &&
    !isPartial(screen, 'prospects') &&
    items.length >= (section.count ?? 0);
  if (!whole) return () => false;
  const prospects = new Set(items.map((p) => p.id));
  return (clientId) => !prospects.has(clientId);
}

const nameOf = (lead: RecordEnvelope): string => {
  const name = (lead.data as { name?: unknown }).name;
  return typeof name === 'string' && name !== '' ? name : lead.id.slice(0, 8);
};

/** The cards of the board, one per lead, in the leads' own order (open stages, nearest next step, name). */
export function onboardingCards(screen: FirmScreen): OnboardingCard[] {
  const meetings = byClient(
    envelopesOf(screen, 'meetings').filter((m) => m.status.key !== 'cancelled'),
  );
  const amls = byClient(envelopesOf(screen, 'aml-files'), furtherAml);
  const proposals = byClient(
    envelopesOf(screen, 'proposals').filter((p) => !CLOSED_PROPOSAL.has(p.status.key)),
    furtherProposal,
  );
  const intakes = byClient(envelopesOf(screen, 'intake-forms'));
  const isActive = activeTest(screen);
  return sortLeads(envelopesOf(screen, 'leads')).map((lead) => {
    const view = leadView(lead);
    const id = view.clientId;
    const joined: Joined = {
      meeting: id ? meetings.get(id) : undefined,
      aml: id ? amls.get(id) : undefined,
      proposal: id ? proposals.get(id) : undefined,
      intake: id ? intakes.get(id) : undefined,
    };
    const stage = stageOf(lead, joined, isActive);
    return {
      id: lead.id,
      lead,
      name: nameOf(lead),
      clientId: id,
      ownerId: view.ownerId,
      stage,
      ...joined,
      next: nextStepOf(stage, lead, joined),
      open: openTarget(stage, lead, joined),
    };
  });
}

/** How many cards are in each stage (every stage present, zero when empty). */
export function stageTotals(cards: OnboardingCard[]): Record<OnboardingStage, number> {
  const totals = Object.fromEntries([...ONBOARDING_STAGES, 'lost'].map((s) => [s, 0])) as Record<
    OnboardingStage,
    number
  >;
  for (const card of cards) totals[card.stage] += 1;
  return totals;
}

/** What the board shows: `open` (not active, not lost), `all`, or one stage. */
export type BoardFilter = 'open' | 'all' | OnboardingStage;

/** The columns of the board for a filter, in road order. */
export function columnsOf(filter: BoardFilter): OnboardingStage[] {
  if (filter === 'open') return [...OPEN_STAGES];
  if (filter === 'all') return [...ONBOARDING_STAGES, 'lost'];
  return [filter];
}

/** The cards of one column. */
export function cardsIn(cards: OnboardingCard[], stage: OnboardingStage): OnboardingCard[] {
  return cards.filter((c) => c.stage === stage);
}

/** The sections a failed service leaves out: the board then says some steps may be missing. */
export const JOINED_SECTIONS = ['prospects', 'meetings', 'aml-files', 'proposals', 'intake-forms'];
