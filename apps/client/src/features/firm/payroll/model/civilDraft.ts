import { isZero, parseAmount } from '../../accounting/model/amounts';
import { parseDay, typedDay } from '../../accounting/model/days';
import type { CivilCreate, CivilPayment } from './types';

export const CIVIL_FACTS = ['insuredElsewhere', 'selfInsured', 'withholdInFourthQuarter'] as const;
type CivilFact = (typeof CIVIL_FACTS)[number];

export interface CivilDraft {
  personId: string;
  kind: string;
  contractNumber: string;
  contractDate: string;
  amount: string;
  paidOn: string;
  days: string;
  facts: CivilFact[];
}

export type CivilProblem = 'personId' | 'kind' | 'contractDate' | 'amount' | 'paidOn' | 'days';

export function civilDraft(payment: CivilPayment | null): CivilDraft {
  const data = payment?.data;
  return {
    personId: data?.personId ?? '',
    kind: data?.kind ?? '',
    contractNumber: data?.contractNumber ?? '',
    contractDate: typedDay(data?.contractDate),
    amount: data?.amount ?? '',
    paidOn: typedDay(data?.paidOn),
    days: String(data?.days ?? ''),
    facts: CIVIL_FACTS.filter((name) => data?.[name]),
  };
}

const isDays = (typed: string) => /^\d{0,2}$/.test(typed) && Number(typed) <= 31;

/** What is wrong with the form, the first field first. */
export function civilProblem(draft: CivilDraft): CivilProblem | null {
  if (!draft.personId) return 'personId';
  if (!draft.kind) return 'kind';
  if (draft.contractDate.trim() && parseDay(draft.contractDate) === null) return 'contractDate';
  const amount = parseAmount(draft.amount);
  if (amount === null || isZero(amount || undefined)) return 'amount';
  if (parseDay(draft.paidOn) === null) return 'paidOn';
  return isDays(draft.days.trim()) ? null : 'days';
}

export const civilBody = (draft: CivilDraft): CivilCreate => ({
  personId: draft.personId,
  kind: draft.kind,
  contractNumber: draft.contractNumber.trim() || null,
  contractDate: parseDay(draft.contractDate),
  amount: parseAmount(draft.amount) ?? '',
  paidOn: parseDay(draft.paidOn) ?? '',
  days: draft.days.trim() ? Number(draft.days.trim()) : null,
  insuredElsewhere: draft.facts.includes('insuredElsewhere'),
  selfInsured: draft.facts.includes('selfInsured'),
  withholdInFourthQuarter: draft.facts.includes('withholdInFourthQuarter'),
});
