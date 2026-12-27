import type { AgeBand, OpenItems, PartnerItems } from './types';

export const BANDS: AgeBand[] = ['not_due', 'to_30', 'to_60', 'to_90', 'to_365', 'over_365'];

export const NO_ENTRIES = {
  status: '',
  source: '',
  account: '',
  from: '',
  to: '',
  q: '',
} as const;

const size = ({ total }: PartnerItems): bigint => BigInt(total.replace(/[-.]/g, ''));

const bySize = (a: PartnerItems, b: PartnerItems): number => {
  if (size(a) === size(b)) return 0;
  return size(a) > size(b) ? -1 : 1;
};

/** The partners who owe the company, then those it owes, each side with the biggest first. */
export function partnersBySide({ partners }: OpenItems): {
  receivable: PartnerItems[];
  payable: PartnerItems[];
} {
  return {
    receivable: partners.filter((p) => !p.total.startsWith('-')).sort(bySize),
    payable: partners.filter((p) => p.total.startsWith('-')).sort(bySize),
  };
}

export const partnerKey = (p: PartnerItems): string => p.partnerId ?? p.partnerName ?? 'none';

/** The first and the last month of a year. */
export const yearSpan = (year: string): { from: string; to: string } => ({
  from: `${year}-01`,
  to: `${year}-12`,
});

/** The last day of a month as `YYYY-MM-DD`, in the calendar and not in a time zone. */
export function lastDay(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}
