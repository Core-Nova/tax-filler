import { parseAmount } from '../../accounting/model/amounts';
import { parseDay } from '../../accounting/model/days';
import { accountOf } from './chart';
import { typedAmount, typedDay } from './entryDraft';
import type { AssetBody, BookAccount, FixedAsset } from './types';

/** A fixed asset as it is typed. Months are `MM.YYYY`; an empty plan is none. */
export interface AssetDraft {
  inventoryNumber: string;
  name: string;
  acquiredOn: string;
  inUseFrom: string;
  cost: string;
  assetAccount: string;
  depreciationAccount: string;
  expenseAccount: string;
  depreciated: boolean;
  planFrom: string;
  planMonths: string;
  residual: string;
  taxed: boolean;
  taxCategory: string;
  taxValue: string;
  taxRate: string;
  taxFrom: string;
  taxBefore: string;
  depreciatedBefore: string;
}

export type AssetField = Exclude<keyof AssetDraft, 'depreciated' | 'taxed'>;
export type AssetProblem = 'required' | 'date' | 'month' | 'amount' | 'account' | 'months' | 'rate';
export type AssetProblems = Partial<Record<AssetField, AssetProblem>>;

export const EMPTY_ASSET: AssetDraft = {
  inventoryNumber: '',
  name: '',
  acquiredOn: '',
  inUseFrom: '',
  cost: '',
  assetAccount: '',
  depreciationAccount: '',
  expenseAccount: '',
  depreciated: true,
  planFrom: '',
  planMonths: '',
  residual: '',
  taxed: true,
  taxCategory: '',
  taxValue: '',
  taxRate: '',
  taxFrom: '',
  taxBefore: '',
  depreciatedBefore: '',
};

/** A month typed as `11.2026`, `11/2026` or `2026-11` as `YYYY-MM`; null when it is none. */
export function parseMonth(typed: string): string | null {
  const text = typed.trim();
  const local = /^(\d{1,2})[./](\d{4})$/.exec(text);
  const month = local ? `${local[2] ?? ''}-${(local[1] ?? '').padStart(2, '0')}` : text;
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null;
}

const typedMonth = (month: string): string => `${month.slice(5, 7)}.${month.slice(0, 4)}`;

const codeOf = (chart: BookAccount[], id: string): string =>
  chart.find((a) => a.id === id)?.data.code ?? '';
const idOf = (chart: BookAccount[], code: string): string => accountOf(chart, code)?.id ?? '';

/** An asset of the books as it is typed; its accounts are shown by their numbers. */
export function draftOfAsset(
  { data }: FixedAsset,
  chart: BookAccount[],
  lang: 'bg' | 'en',
): AssetDraft {
  const { accounting, tax } = data;
  return {
    inventoryNumber: data.inventoryNumber,
    name: data.name,
    acquiredOn: typedDay(data.acquiredOn),
    inUseFrom: typedDay(data.inUseFrom),
    cost: typedAmount(data.cost, lang),
    assetAccount: codeOf(chart, data.assetAccountId),
    depreciationAccount: codeOf(chart, data.depreciationAccountId),
    expenseAccount: codeOf(chart, data.expenseAccountId),
    depreciated: accounting !== null,
    planFrom: accounting ? typedMonth(accounting.from) : '',
    planMonths: accounting ? String(accounting.months) : '',
    residual: typedAmount(accounting?.residual, lang),
    taxed: tax !== null,
    taxCategory: tax?.category ?? '',
    taxValue: typedAmount(tax?.value, lang),
    taxRate: typedAmount(tax?.yearlyRate, lang),
    taxFrom: tax ? typedMonth(tax.from) : '',
    taxBefore: typedAmount(tax?.before, lang),
    depreciatedBefore: typedAmount(data.depreciatedBefore, lang),
  };
}

type Check = (typed: string, chart: BookAccount[]) => AssetProblem | null;

const amount = (typed: string): string | null => {
  const parsed = parseAmount(typed);
  return parsed === null || parsed.startsWith('-') ? null : parsed;
};
const required: Check = (typed) => (typed.trim() ? null : 'required');
const optionalAmount: Check = (typed) => (amount(typed) === null ? 'amount' : null);
const neededAmount: Check = (typed) => (amount(typed) ? null : 'amount');
const neededDay: Check = (typed) => (parseDay(typed) ? null : 'date');
const optionalDay: Check = (typed) => (!typed.trim() || parseDay(typed) ? null : 'date');
const month: Check = (typed) => (parseMonth(typed) ? null : 'month');
const account: Check = (typed, chart) => (accountOf(chart, typed) ? null : 'account');
const months: Check = (typed) => {
  const count = /^\d{1,4}$/.test(typed.trim()) ? Number(typed) : 0;
  return count >= 1 && count <= 1200 ? null : 'months';
};
const HUNDRED = 100n * 100n;
/** A yearly percent: over zero and at most a hundred, compared in hundredths. */
const rate: Check = (typed) => {
  const parsed = amount(typed);
  if (!parsed) return 'rate';
  const hundredths = BigInt(parsed.replace('.', ''));
  return hundredths > 0n && hundredths <= HUNDRED ? null : 'rate';
};

const ALWAYS: Partial<Record<AssetField, Check>> = {
  inventoryNumber: required,
  name: required,
  acquiredOn: neededDay,
  inUseFrom: optionalDay,
  cost: neededAmount,
  assetAccount: account,
  depreciationAccount: account,
  expenseAccount: account,
  depreciatedBefore: optionalAmount,
};
const PLAN: Partial<Record<AssetField, Check>> = {
  planFrom: month,
  planMonths: months,
  residual: optionalAmount,
};
const TAX: Partial<Record<AssetField, Check>> = {
  taxCategory: required,
  taxValue: neededAmount,
  taxRate: rate,
  taxFrom: month,
  taxBefore: optionalAmount,
};

/** What is wrong with the form, by field; the fields of a plan that is switched off are not looked at. */
export function assetProblems(draft: AssetDraft, chart: BookAccount[]): AssetProblems {
  const checks = { ...ALWAYS, ...(draft.depreciated ? PLAN : {}), ...(draft.taxed ? TAX : {}) };
  const found = Object.entries(checks).map(
    ([field, check]) => [field, check(draft[field as AssetField], chart)] as const,
  );
  return Object.fromEntries(found.filter(([, problem]) => problem !== null));
}

const sum = (typed: string): string => amount(typed) || '0.00';

/** The asset as the API takes it; call it only when `assetProblems` found nothing. */
export function assetBody(draft: AssetDraft, chart: BookAccount[]): AssetBody {
  return {
    inventoryNumber: draft.inventoryNumber.trim(),
    name: draft.name.trim(),
    acquiredOn: parseDay(draft.acquiredOn) ?? '',
    inUseFrom: parseDay(draft.inUseFrom),
    cost: sum(draft.cost),
    assetAccountId: idOf(chart, draft.assetAccount),
    depreciationAccountId: idOf(chart, draft.depreciationAccount),
    expenseAccountId: idOf(chart, draft.expenseAccount),
    accounting: draft.depreciated
      ? {
          from: parseMonth(draft.planFrom) ?? '',
          months: Number(draft.planMonths),
          residual: sum(draft.residual),
        }
      : null,
    tax: draft.taxed
      ? {
          category: draft.taxCategory,
          value: sum(draft.taxValue),
          yearlyRate: sum(draft.taxRate),
          from: parseMonth(draft.taxFrom) ?? '',
          before: sum(draft.taxBefore),
        }
      : null,
    depreciatedBefore: sum(draft.depreciatedBefore),
  };
}

/** The years of both plans in one list, so they stand side by side; a year only one of them has keeps its place. */
export function planYears<T extends { year: number }>(
  accounting: T[],
  tax: T[],
): { year: number; accounting: T | undefined; tax: T | undefined }[] {
  const years = [...new Set([...accounting, ...tax].map((row) => row.year))].sort((a, b) => a - b);
  return years.map((year) => ({
    year,
    accounting: accounting.find((row) => row.year === year),
    tax: tax.find((row) => row.year === year),
  }));
}
