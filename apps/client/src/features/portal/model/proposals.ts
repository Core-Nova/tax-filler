import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish';
import { formatDate } from '../../../i18n/dates';
import type { PortalProposal } from './proposalTypes';

export interface ProposalLineRow {
  key: string;
  service: string;
  from?: string;
  fee: string;
  previousFee?: string;
}

export interface ProposalRow {
  id: string;
  title: string;
  status: PortalProposal['status'];
  open: boolean;
  validUntil?: string;
  total?: string;
  lines: ProposalLineRow[];
}

type Money = { amount: string; currency: string } | undefined;

const money = (value: Money, lang: Language) =>
  value ? formatMoney(value.amount, value.currency, lang) : undefined;

/** A proposal as one card: amounts regrouped as text from their decimal strings, never as numbers. */
export function proposalRow(proposal: PortalProposal, lang: Language): ProposalRow {
  // a private person is shown the price with all taxes (V44)
  const total = money((proposal.consumer?.total ?? proposal.total) as Money, lang);
  return {
    id: proposal.id,
    title: proposal.title ?? proposal.id.slice(0, 8),
    status: proposal.status,
    open: proposal.open,
    ...(proposal.validUntil ? { validUntil: formatDate(proposal.validUntil, lang) } : {}),
    ...(total ? { total } : {}),
    lines: proposal.lines.map((line, i) => ({
      key: `${i}-${line.serviceKey ?? ''}`,
      service: line.serviceKey ?? '',
      ...(line.from ? { from: formatDate(line.from, lang) } : {}),
      fee: money(line.fee as Money, lang) ?? '',
      ...(line.previousFee ? { previousFee: money(line.previousFee as Money, lang) ?? '' } : {}),
    })),
  };
}

/** The two early-start ticks go together: both, or neither (V44). */
export const earlyStartOk = (express: boolean, acknowledged: boolean) => express === acknowledged;

/** What a private person's acceptance adds: the information shown and, with both ticks, the two statements. */
export function consumerAcceptance(
  consumer: NonNullable<PortalProposal['consumer']>,
  early: boolean,
) {
  return {
    consumerInformationHash: consumer.informationHash,
    ...(early
      ? {
          expressRequest: { textVersion: consumer.expressRequest.version },
          withdrawalAcknowledgement: { textVersion: consumer.withdrawalAcknowledgement.version },
        }
      : {}),
  };
}

/** The copy key of a refusal to accept or withdraw. */
export function proposalProblemKey(code: string | null): string | null {
  const known: Record<string, string> = {
    content_changed: 'portal.proposals.changed',
    proposal_expired: 'portal.proposals.expiredNow',
    consumer_information_missing: 'portal.consumer.missing',
    withdrawal_period_over: 'portal.consumer.periodOver',
    unknown_version: 'portal.proposals.changed',
  };
  if (!code) return null;
  return known[code] ?? 'portal.proposals.failed';
}

/** Whether the accept button may be pressed: the tick, a name of at least two characters, the text version known. */
export function canAccept(
  name: string,
  consent: boolean,
  contentHash: string | undefined,
): boolean {
  return consent && name.trim().length >= 2 && name.trim().length <= 120 && Boolean(contentHash);
}
