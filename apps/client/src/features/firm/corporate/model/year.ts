import { sumAmounts } from '../../accounting/model/amounts';
import type {
  AdjustmentOption,
  CorporateAssetYear,
  CorporateFinding,
  CorporateLayout,
  CorporateLine,
  CorporateYearData,
  CorporateYearView,
} from './types';

/** The parts of the workspace of one tax year, in the order of the work. */
export const SECTIONS = [
  'overview',
  'figures',
  'adjustments',
  'assets',
  'losses',
  'expenses',
  'advances',
  'dividends',
  'size',
  'paper',
  'history',
] as const;
export type CorporateSection = (typeof SECTIONS)[number];

export const parseSection = (value: unknown): CorporateSection =>
  SECTIONS.find((s) => s === value) ?? 'overview';

/** The section where a finding of the engine is corrected, by the field it names. */
const PLACES: Record<string, CorporateSection> = {
  statements: 'figures',
  donations: 'figures',
  interest: 'figures',
  relief: 'figures',
  entityKind: 'figures',
  adjustments: 'adjustments',
  assets: 'assets',
  depreciation: 'assets',
  losses: 'losses',
  openDifferences: 'losses',
  expenseTax: 'expenses',
  advances: 'advances',
};
export const placeOf = (field: string | null): CorporateSection | null =>
  field ? (PLACES[field.split(/[.[]/)[0] ?? ''] ?? null) : null;

const isBlocking = (finding: CorporateFinding): boolean =>
  finding.severity.toLowerCase() === 'blocks_filing';

/** What blocks filing first, the rest in the engine's order. */
export const orderedFindings = (findings: readonly CorporateFinding[]) =>
  [...findings.filter(isBlocking), ...findings.filter((f) => !isBlocking(f))].map((finding) => ({
    finding,
    blocks: isBlocking(finding),
  }));

type Group = AdjustmentOption['kind'];
/** The adjustments of the layout by the kind of difference they make, without the groups that have none. */
export function adjustmentGroups(
  layout: CorporateLayout,
): { group: Group; options: AdjustmentOption[] }[] {
  const groups: Group[] = ['PERMANENT', 'TEMPORARY', 'RECALCULATED', 'LOSS'];
  return groups
    .map((group) => ({ group, options: layout.adjustments.filter((a) => a.kind === group) }))
    .filter(({ options }) => options.length > 0);
}

const PAPER: CorporateLine['section'][] = [
  'ACCOUNTS',
  'INCREASES',
  'DECREASES',
  'RESULT',
  'TAX',
  'EXPENSE_TAX',
];

/** The lines of the working paper by part, in the engine's order inside a part. */
export const paperParts = (lines: readonly CorporateLine[]) =>
  PAPER.map((section) => ({ section, lines: lines.filter((l) => l.section === section) })).filter(
    (part) => part.lines.length > 0,
  );

const minus = (amount: string): string => (amount.startsWith('-') ? amount.slice(1) : `-${amount}`);
const total = (amounts: string[]): string => sumAmounts(amounts) || '0.00';

export interface AssetLine {
  ref: string;
  accounting: string;
  /** The tax depreciation of the last computation; null while the asset is not in it. */
  tax: string | null;
  difference: string | null;
  left: string | null;
}

/**
 * Accounting and tax depreciation side by side. The tax side is the engine's; this only subtracts, in cents. A positive
 * difference increases the tax result.
 */
export function assetLines(
  data: CorporateYearData,
  computed: readonly CorporateAssetYear[],
): { lines: AssetLine[]; accounting: string; tax: string; difference: string } {
  const lines = data.assets.map(({ ref, accounting = '0.00' }): AssetLine => {
    const known = computed.find((a) => a.ref === ref);
    return {
      ref,
      accounting,
      tax: known?.depreciation ?? null,
      difference: known ? total([accounting, minus(known.depreciation)]) : null,
      left: known?.left ?? null,
    };
  });
  const accounting = total([...lines.map((l) => l.accounting), data.otherDepreciation]);
  const tax = total(computed.map((a) => a.depreciation));
  return { lines, accounting, tax, difference: total([accounting, minus(tax)]) };
}

type StepKey = 'figures' | 'computed' | 'approved' | 'closed' | 'filed';
/** The steps of a year and whether each is behind; the last one is done by a person at the authority. */
export function stepsOf({ year, result }: CorporateYearView): { key: StepKey; done: boolean }[] {
  const { data, status } = year;
  const past = status.key === 'closed' || status.key === 'filed';
  const computed = result !== null && !result.result.blocked && data.computed?.stale !== true;
  return [
    { key: 'figures', done: data.statements !== null },
    { key: 'computed', done: past || computed },
    { key: 'approved', done: past || data.approved !== null },
    { key: 'closed', done: past },
    { key: 'filed', done: status.key === 'filed' },
  ];
}

/** Months in which a person still works on the year before; the exact last day is the rule pack's. */
const RETURN_SEASON = 6;

/** The tax year offered first: the year before until the summer (its return is next), then the running one. */
export function yearToFile(today: string): number {
  const year = Number(today.slice(0, 4));
  return Number(today.slice(5, 7)) <= RETURN_SEASON ? year - 1 : year;
}
