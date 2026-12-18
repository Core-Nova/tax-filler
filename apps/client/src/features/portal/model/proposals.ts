import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish/model/money';
import { formatDate } from '../../firm/model/dates';
import type { PortalProposal } from '../api/proposalsApi';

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
  const total = money(proposal.total as Money, lang);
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

/** Whether the accept button may be pressed: the tick, a name of at least two characters, the text version known. */
export function canAccept(
  name: string,
  consent: boolean,
  contentHash: string | undefined,
): boolean {
  return consent && name.trim().length >= 2 && name.trim().length <= 120 && Boolean(contentHash);
}
