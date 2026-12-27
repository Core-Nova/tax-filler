/** The parts of a company's books, in the order of the work of a month. */
export const SECTIONS = [
  'month',
  'journal',
  'post',
  'bank',
  'accounts',
  'assets',
  'reports',
  'year',
  'rules',
] as const;
export type Section = (typeof SECTIONS)[number];

export const parseSection = (value: unknown): Section =>
  SECTIONS.find((s) => s === value) ?? 'month';

export const booksHref = (entityId: string, month?: string, section?: Section): string => {
  const query = new URLSearchParams({
    ...(section ? { section } : {}),
    ...(month ? { month } : {}),
  }).toString();
  const base = `/firm/books/${encodeURIComponent(entityId)}`;
  return query ? `${base}?${query}` : base;
};

/** Where a point of the closing checklist is dealt with; a point a person only confirms has no other place. */
const PLACE_OF: Partial<Record<string, Section>> = {
  draft_entries: 'post',
  months_open: 'month',
  not_balanced: 'reports',
  negative_cash: 'reports',
  vat_unposted: 'post',
  payroll_unposted: 'post',
  bank_unmatched: 'bank',
  depreciation_due: 'post',
  accounts_unconfirmed: 'accounts',
  result_not_carried: 'post',
};

export const placeOf = (point: string): Section | null => PLACE_OF[point] ?? null;

/** Points a person ticks at the end of the year (`BookYearPatch.confirmed`). */
export const isConfirmation = (point: string): boolean => point.startsWith('confirm_');
