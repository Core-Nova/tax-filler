import type { MissingItem, PayrollFinding, PayrollLayout, RunView } from './types';

const MISSING = [
  'employer_identifier',
  'no_people',
  'person_identifier',
  'previous_month_open',
  'terms_changed_mid_month',
  'too_many_people',
];

/** The copy key of something a month still misses; a code this version does not know gets a general sentence. */
export const missingKey = (code: string): string =>
  `firm.payroll.missing.${MISSING.includes(code) ? code : 'other'}`;

/** What stops a month and what only asks for attention, as counts. */
interface Counts {
  missing: MissingItem[];
  blockingFindings: number;
}

export const blockersOf = ({ missing, blockingFindings }: Counts): number =>
  missing.filter((m) => m.blocking).length + blockingFindings;

export const blocks = (finding: PayrollFinding): boolean => finding.severity === 'blocks_filing';

/** The number on the Checks tab: what stops the month. */
export const checksCount = (view: RunView): number =>
  blockersOf({ missing: view.missing, blockingFindings: view.findings.filter(blocks).length });

/** What stops the month first, then what asks for attention, each in the order of the engine. */
export const orderedFindings = (findings: PayrollFinding[]): PayrollFinding[] => [
  ...findings.filter(blocks),
  ...findings.filter((f) => !blocks(f)),
];

/** The engine's own words for the code of a finding, from the month or from the rules of the year; null when neither has it. */
export function findingText(
  code: string,
  findings: PayrollFinding[],
  layout: PayrollLayout | null,
  lang: 'bg' | 'en',
): string | null {
  const known =
    findings.find((f) => f.code === code) ?? layout?.rules.find((rule) => rule.code === code);
  return known?.text[lang] ?? null;
}
