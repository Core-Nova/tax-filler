import { parseAmount } from '../../accounting/model/amounts';
import { parseDay, typedDay } from '../../accounting/model/days';
import { termsOn } from './names';
import type { Contract, ContractCreate, ContractPatch, ContractTerms } from './types';

/** The steps of a contract after the person: the contract itself, how the person is insured, and the pay. */
export const CONTRACT_STEPS = ['contract', 'insurance', 'pay'] as const;
export type ContractStep = (typeof CONTRACT_STEPS)[number];

/** What an agreement can change, as typed. */
export interface TermsDraft {
  agreementNumber: string;
  basicPay: string;
  statutoryDailyHours: string;
  agreedDailyHours: string;
  insuredKind: string;
  category: string;
  floorRow: string;
  professionGroup: string;
  accidentActivity: string;
  positionCode: string;
  positionName: string;
  personActivity: string;
  disabilityEnterprise: boolean;
  seniorityFrom: string;
  seniorityPercent: string;
}

export interface ContractDraft extends TermsDraft {
  number: string;
  signedOn: string;
  startedOn: string;
  endedOn: string;
  registerStartedOn: string;
  registerEndedOn: string;
  main: boolean;
}

export type ContractProblem = 'required' | 'date' | 'amount' | 'hours' | 'digits' | 'order';
export type ContractProblems = Partial<Record<keyof ContractDraft, ContractProblem>>;

const FIELDS: Record<ContractStep, readonly (keyof ContractDraft)[]> = {
  contract: ['number', 'signedOn', 'startedOn', 'endedOn', 'registerStartedOn', 'registerEndedOn'],
  insurance: [
    'insuredKind',
    'category',
    'floorRow',
    'professionGroup',
    'accidentActivity',
    'positionCode',
    'personActivity',
  ],
  pay: ['basicPay', 'statutoryDailyHours', 'agreedDailyHours', 'seniorityFrom', 'seniorityPercent'],
};

const REQUIRED: readonly (keyof ContractDraft)[] = [
  'number',
  'startedOn',
  'insuredKind',
  'category',
  'basicPay',
  'statutoryDailyHours',
  'agreedDailyHours',
];

const DIGITS: Partial<Record<keyof ContractDraft, RegExp>> = {
  category: /^[1-3]$/,
  floorRow: /^\d{1,3}$/,
  professionGroup: /^\d{1,2}$/,
  accidentActivity: /^\d{2}$/,
  positionCode: /^\d{4,8}$/,
  personActivity: /^\d{4}$/,
};

const DAYS: readonly (keyof ContractDraft)[] = [
  'signedOn',
  'startedOn',
  'endedOn',
  'registerStartedOn',
  'registerEndedOn',
  'seniorityFrom',
];

/** Hours a day as decimal text; null when it is not between 0 and 24. */
function parseHours(typed: string): string | null {
  const text = typed.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) return null;
  return Number(text.split('.')[0]) <= 24 ? text : null;
}

function termsDraft(terms: ContractTerms | undefined): TermsDraft {
  return {
    agreementNumber: terms?.agreementNumber ?? '',
    basicPay: terms?.basicPay ?? '',
    statutoryDailyHours: terms?.statutoryDailyHours ?? '8',
    agreedDailyHours: terms?.agreedDailyHours ?? '8',
    insuredKind: terms?.insuredKind ?? '',
    category: String(terms?.category ?? 3),
    floorRow: String(terms?.floorRow ?? ''),
    professionGroup: String(terms?.professionGroup ?? ''),
    accidentActivity: terms?.accidentActivity ?? '',
    positionCode: terms?.positionCode ?? '',
    positionName: terms?.positionName ?? '',
    personActivity: terms?.personActivity ?? '',
    disabilityEnterprise: terms?.disabilityEnterprise ?? false,
    seniorityFrom: typedDay(terms?.seniorityFrom),
    seniorityPercent: terms?.seniorityPercent ?? '',
  };
}

/** The contract as it stands on a day, for a form; empty for a new one. */
export function contractDraft(contract: Contract | null, day: string): ContractDraft {
  const data = contract?.data;
  return {
    ...termsDraft(contract ? termsOn(contract, day) : undefined),
    number: data?.number ?? '',
    signedOn: typedDay(data?.signedOn),
    startedOn: typedDay(data?.startedOn),
    endedOn: typedDay(data?.endedOn),
    registerStartedOn: typedDay(data?.registerStartedOn),
    registerEndedOn: typedDay(data?.registerEndedOn),
    main: data?.main ?? true,
  };
}

function problemOf(draft: ContractDraft, name: keyof ContractDraft): ContractProblem | null {
  const typed = String(draft[name]).trim();
  if (typed === '') return REQUIRED.includes(name) ? 'required' : null;
  if (DAYS.includes(name)) return parseDay(typed) === null ? 'date' : null;
  if (name === 'basicPay' || name === 'seniorityPercent') {
    return parseAmount(typed) === null ? 'amount' : null;
  }
  if (name.endsWith('DailyHours')) return parseHours(typed) === null ? 'hours' : null;
  return DIGITS[name]?.test(typed) === false ? 'digits' : null;
}

/** What is wrong in one step; the next step opens only when it is empty. */
export function stepProblems(draft: ContractDraft, step: ContractStep): ContractProblems {
  const found: ContractProblems = {};
  for (const name of FIELDS[step]) {
    const problem = problemOf(draft, name);
    if (problem) found[name] = problem;
  }
  const from = parseDay(draft.startedOn);
  const to = parseDay(draft.endedOn);
  if (step === 'contract' && from && to && to < from) found.endedOn = 'order';
  return found;
}

const whole = (typed: string): number | null => (typed.trim() === '' ? null : Number(typed.trim()));

/** The terms as the API takes them; an empty field is none. */
function termsBody(draft: TermsDraft, from: string): ContractTerms {
  return {
    from,
    agreementNumber: draft.agreementNumber.trim() || null,
    basicPay: parseAmount(draft.basicPay) ?? '',
    statutoryDailyHours: parseHours(draft.statutoryDailyHours) ?? '',
    agreedDailyHours: parseHours(draft.agreedDailyHours) ?? '',
    insuredKind: draft.insuredKind.trim(),
    category: Number(draft.category),
    floorRow: whole(draft.floorRow),
    professionGroup: whole(draft.professionGroup),
    accidentActivity: draft.accidentActivity.trim() || null,
    positionCode: draft.positionCode.trim() || null,
    positionName: draft.positionName.trim() || null,
    personActivity: draft.personActivity.trim() || null,
    disabilityEnterprise: draft.disabilityEnterprise,
    seniorityFrom: parseDay(draft.seniorityFrom),
    seniorityPercent: parseAmount(draft.seniorityPercent) || null,
  };
}

function headBody(draft: ContractDraft) {
  return {
    number: draft.number.trim(),
    signedOn: parseDay(draft.signedOn),
    startedOn: parseDay(draft.startedOn) ?? '',
    endedOn: parseDay(draft.endedOn),
    registerStartedOn: parseDay(draft.registerStartedOn),
    registerEndedOn: parseDay(draft.registerEndedOn),
    main: draft.main,
  };
}

/** A new contract; its first terms hold from the day it starts. */
export function contractCreate(draft: ContractDraft, personId: string): ContractCreate {
  const head = headBody(draft);
  return { personId, ...head, terms: [termsBody(draft, head.startedOn)] };
}

/**
 * A correction of what was typed wrong: the head and the terms in force on `day`. The other terms stay as they are; terms
 * that began with the contract move with its first day.
 */
export function contractPatch(
  contract: Contract,
  draft: ContractDraft,
  day: string,
): ContractPatch {
  const head = headBody(draft);
  const edited = termsOn(contract, day);
  const terms = contract.data.terms.map((t) => {
    const from = t.from === contract.data.startedOn ? head.startedOn : t.from;
    return t === edited ? termsBody(draft, from) : { ...t, from };
  });
  return { ...head, terms };
}

/** What an agreement changes: the fields that differ from the terms in force the day before it, and its own number. */
export function amendmentChanges(
  contract: Contract,
  draft: ContractDraft,
  from: string,
): Record<string, unknown> {
  const before = termsBody(termsDraft(termsOn(contract, dayBefore(from))), from);
  const after = termsBody(draft, from);
  const changed = Object.entries(after).filter(
    ([name, value]) => name !== 'agreementNumber' && value !== before[name as keyof ContractTerms],
  );
  return changed.length === 0
    ? {}
    : { ...Object.fromEntries(changed), agreementNumber: after.agreementNumber };
}

export function dayBefore(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - 1);
  return at.toISOString().slice(0, 10);
}
