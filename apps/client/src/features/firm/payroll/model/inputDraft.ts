import { isZero, parseAmount, sumAmounts } from '../../accounting/model/amounts';
import type { ContractInput, InputValues, KindAmount } from './types';

/** The whole numbers of a contract's month, in the order of the form, with the most each can be. */
export const NUMBERS = {
  daysWorked: 31,
  hoursWorked: 744,
  overtimeHours: 744,
  averagingMonths: 12,
  averagingOrder: 12,
  leaveBalance: 366,
  unpaidDaysBefore: 366,
} as const;
export type NumberName = keyof typeof NUMBERS;
export const AMOUNTS = ['insurableElsewhere', 'garnishmentLimit'] as const;
export type AmountName = (typeof AMOUNTS)[number];

/** The numbers of one contract in a month, as typed. An amount belongs to a kind of the rule pack. */
export interface InputDraft {
  numbers: Record<NumberName, string>;
  amounts: Record<AmountName, string>;
  /** Pay items and deductions by kind; a kind that was stored twice is one sum here. */
  items: Record<string, string>;
  deductions: Record<string, string>;
  /** The deductions the person agreed to in writing. */
  consent: string[];
  changeExplained: boolean;
}

export type InputProblem = 'number' | 'amount' | 'averaging';
/** By field: a number, an amount, `item:<kind>` or `deduction:<kind>`. */
export type InputProblems = Record<string, InputProblem>;

function byKind(list: KindAmount[]): Record<string, string> {
  const sums: Record<string, string> = {};
  for (const { kind, amount } of list) sums[kind] = sumAmounts([sums[kind] ?? '', amount]);
  return sums;
}

/** The kinds the person agreed to; one of two entries without consent leaves the kind without it. */
function agreed(list: KindAmount[]): string[] {
  const without = new Set(list.filter((d) => !d.consent).map((d) => d.kind));
  return [...new Set(list.map((d) => d.kind))].filter((kind) => !without.has(kind));
}

export function inputDraft({ input }: ContractInput): InputDraft {
  const names = Object.keys(NUMBERS) as NumberName[];
  return {
    numbers: Object.fromEntries(names.map((name) => [name, String(input[name] ?? '')])) as Record<
      NumberName,
      string
    >,
    amounts: {
      insurableElsewhere: input.insurableElsewhere ?? '',
      garnishmentLimit: input.garnishmentLimit ?? '',
    },
    items: byKind(input.items ?? []),
    deductions: byKind(input.deductions ?? []),
    consent: agreed(input.deductions ?? []),
    changeExplained: input.changeExplained ?? false,
  };
}

const isNumber = (typed: string, most: number) =>
  typed === '' || (/^\d{1,3}$/.test(typed) && Number(typed) <= most);

export function inputProblems(draft: InputDraft): InputProblems {
  const found: InputProblems = {};
  for (const [name, most] of Object.entries(NUMBERS)) {
    if (!isNumber(draft.numbers[name as NumberName].trim(), most)) found[name] = 'number';
  }
  const amounts: [string, string][] = [
    ...Object.entries(draft.amounts),
    ...Object.entries(draft.items).map(([k, v]): [string, string] => [`item:${k}`, v]),
    ...Object.entries(draft.deductions).map(([k, v]): [string, string] => [`deduction:${k}`, v]),
  ];
  for (const [name, typed] of amounts) if (parseAmount(typed) === null) found[name] = 'amount';
  const months = draft.numbers.averagingMonths.trim();
  const order = draft.numbers.averagingOrder.trim();
  const both = (months === '') === (order === '');
  const known = 'averagingOrder' in found;
  if (!known && (!both || Number(order) > Number(months))) found.averagingOrder = 'averaging';
  return found;
}

const whole = (typed: string): number | null => (typed.trim() === '' ? null : Number(typed.trim()));

function kindAmounts(amounts: Record<string, string>): KindAmount[] {
  return Object.entries(amounts)
    .map(([kind, typed]) => ({ kind, amount: parseAmount(typed) ?? '' }))
    .filter(({ amount }) => amount !== '' && !isZero(amount));
}

/** The whole set of numbers of a contract, as the API replaces it. */
export const inputBody = (draft: InputDraft): InputValues => ({
  items: kindAmounts(draft.items),
  deductions: kindAmounts(draft.deductions).map((d) => ({
    ...d,
    consent: draft.consent.includes(d.kind),
  })),
  daysWorked: whole(draft.numbers.daysWorked),
  hoursWorked: whole(draft.numbers.hoursWorked),
  overtimeHours: whole(draft.numbers.overtimeHours),
  averagingMonths: whole(draft.numbers.averagingMonths),
  averagingOrder: whole(draft.numbers.averagingOrder),
  insurableElsewhere: parseAmount(draft.amounts.insurableElsewhere) || null,
  garnishmentLimit: parseAmount(draft.amounts.garnishmentLimit) || null,
  leaveBalance: whole(draft.numbers.leaveBalance),
  unpaidDaysBefore: whole(draft.numbers.unpaidDaysBefore) ?? 0,
  changeExplained: draft.changeExplained,
});

/** The kinds somebody has an amount of this month, so the table shows a column for each. */
export function usedKinds(inputs: ContractInput[], part: 'items' | 'deductions'): string[] {
  return [...new Set(inputs.flatMap((i) => (i.input[part] ?? []).map((a) => a.kind)))];
}
