import { filledAmounts, parseAmount, sumAmounts } from './amounts';
import type { Amounts, Ledger, VatColumn, VatEntry, VatEntryPatch, VatLayout } from './types';

/** One ledger row while a person types it: every field is text, as typed. */
export interface EntryDraft {
  documentType: string;
  documentNumber: string;
  documentDate: string;
  taxEventDate: string;
  partnerId: string;
  partnerName: string;
  subject: string;
  operationKind: string;
  expenseKind: string;
  branch: string;
  amounts: Record<string, string>;
}

type DraftProblem = 'required' | 'unknown_code' | 'date' | 'amount' | 'number';
/** The problems of a draft by field; an amount column is `amount:<column>`. */
export type DraftProblems = Record<string, DraftProblem>;

const EMPTY: EntryDraft = {
  documentType: '',
  documentNumber: '',
  documentDate: '',
  taxEventDate: '',
  partnerId: '',
  partnerName: '',
  subject: '',
  operationKind: '',
  expenseKind: '',
  branch: '',
  amounts: {},
};

export const emptyDraft = (): EntryDraft => ({ ...EMPTY, amounts: {} });

/** The next row after a saved one: the document type and the date stay, the rest is empty. */
export const nextDraft = (saved: EntryDraft): EntryDraft => ({
  ...emptyDraft(),
  documentType: saved.documentType,
  documentDate: saved.documentDate,
});

/** The columns of a ledger that hold an amount, as the rule pack lists them. */
export const amountColumns = (layout: VatLayout, ledger: Ledger): VatColumn[] =>
  layout[ledger].filter((c) => c.amount);

const inLedger = (ledger: Ledger) => (code: { ledgers: string[] }) =>
  code.ledgers.includes(ledger === 'sales' ? 'SALES' : 'PURCHASES');

export const documentTypesOf = (layout: VatLayout, ledger: Ledger) =>
  layout.documentTypes.filter(inLedger(ledger));

export const operationKindsOf = (layout: VatLayout, ledger: Ledger) =>
  layout.operationKinds.filter(inLedger(ledger));

/** A date typed as `5.11.2026`, `05/11/2026` or `2026-11-05` as `YYYY-MM-DD`; null when it is no calendar day. */
export function parseDay(typed: string): string | null {
  const text = typed.trim();
  const local = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  const day = local
    ? `${local[3] ?? ''}-${(local[2] ?? '').padStart(2, '0')}-${(local[1] ?? '').padStart(2, '0')}`
    : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}

const typedDay = (day: string | null | undefined) =>
  day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : '';

function typedAmounts(amounts: Amounts, lang: 'bg' | 'en'): Amounts {
  if (lang === 'en') return { ...amounts };
  return Object.fromEntries(Object.entries(amounts).map(([c, a]) => [c, a.replace('.', ',')]));
}

/** An entry as it is shown for editing; amounts carry the decimal sign of the language. */
export function draftOf(entry: VatEntry, lang: 'bg' | 'en' = 'en'): EntryDraft {
  const d = entry.data;
  return {
    documentType: d.documentType,
    documentNumber: d.documentNumber,
    documentDate: typedDay(d.documentDate),
    taxEventDate: typedDay(d.taxEventDate),
    partnerId: d.partnerId ?? '',
    partnerName: d.partnerName ?? '',
    subject: d.subject ?? '',
    operationKind: d.operationKind ?? '',
    expenseKind: d.expenseKind ?? '',
    branch: d.branch === null || d.branch === undefined ? '' : String(d.branch),
    amounts: typedAmounts(d.amounts, lang),
  };
}

/** The sum of the columns a total is made of; null while one of them is no amount yet. */
function partsOf(total: string, columns: VatColumn[], amounts: Amounts): string | null {
  const read = columns
    .filter((c) => c.inTotalOf === total)
    .map((c) => parseAmount(amounts[c.column] ?? ''));
  return read.some((amount) => amount === null) ? null : sumAmounts(read.map((a) => a ?? ''));
}

/**
 * The amounts after one was typed. The total column it belongs to (the rule pack names it) follows, as long as the
 * person has not written another total: the authority refuses a row whose total is not the sum of its columns.
 */
export function amountsWith(
  columns: VatColumn[],
  amounts: Amounts,
  [column, typed]: [string, string],
  lang: 'bg' | 'en',
): Amounts {
  const next = { ...amounts, [column]: typed };
  const total = columns.find((c) => c.column === column)?.inTotalOf;
  if (!total) return next;
  const before = partsOf(total, columns, amounts);
  const stands = parseAmount(amounts[total] ?? '');
  const own = stands !== '' && stands !== before;
  const sum = partsOf(total, columns, next);
  return own || sum === null ? next : { ...next, ...typedAmounts({ [total]: sum }, lang) };
}

function amountProblems(draft: EntryDraft): DraftProblems {
  const wrong = Object.entries(draft.amounts).filter(([, typed]) => parseAmount(typed) === null);
  return Object.fromEntries(wrong.map(([column]) => [`amount:${column}`, 'amount' as const]));
}

/** What stops a row from being saved. The checks of the law are the engine's; here only what cannot be stored at all. */
export function draftProblems(draft: EntryDraft, layout: VatLayout, ledger: Ledger): DraftProblems {
  const problems = amountProblems(draft);
  const type = draft.documentType.trim();
  if (type === '') problems.documentType = 'required';
  else if (!documentTypesOf(layout, ledger).some((t) => t.code === type)) {
    problems.documentType = 'unknown_code';
  }
  for (const field of ['documentDate', 'taxEventDate'] as const) {
    if (draft[field].trim() !== '' && parseDay(draft[field]) === null) problems[field] = 'date';
  }
  if (draft.branch.trim() !== '' && !/^\d{1,4}$/.test(draft.branch.trim())) {
    problems.branch = 'number';
  }
  return problems;
}

const orNull = (text: string) => text.trim() || null;

/** The draft as the API takes it (dates and amounts in their stored form); call it only without problems. */
export function draftBody(draft: EntryDraft): VatEntryPatch & { amounts: Amounts } {
  const amounts = Object.entries(draft.amounts).map(([c, typed]) => [c, parseAmount(typed) ?? '']);
  return {
    documentType: draft.documentType.trim(),
    documentNumber: draft.documentNumber.trim(),
    documentDate: parseDay(draft.documentDate),
    taxEventDate: parseDay(draft.taxEventDate),
    branch: draft.branch.trim() === '' ? null : Number(draft.branch.trim()),
    partnerId: orNull(draft.partnerId),
    partnerName: orNull(draft.partnerName),
    subject: orNull(draft.subject),
    operationKind: orNull(draft.operationKind),
    expenseKind: orNull(draft.expenseKind),
    amounts: filledAmounts(Object.fromEntries(amounts) as Amounts),
  };
}

/**
 * The change of an entry as a merge patch: only what differs, and an amount that was cleared as null (a merge patch
 * keeps what it does not name).
 */
export function draftPatch(draft: EntryDraft, entry: VatEntry): Record<string, unknown> {
  const before = draftBody(draftOf(entry)) as Record<string, unknown>;
  const after = draftBody(draft) as Record<string, unknown>;
  const patch = Object.fromEntries(
    Object.entries(after).filter(([key, value]) => key !== 'amounts' && value !== before[key]),
  );
  const was = entry.data.amounts;
  const now = after.amounts as Amounts;
  const changed = Object.entries(now).filter(([column, amount]) => was[column] !== amount);
  const cleared = Object.keys(was).filter((column) => !(column in now));
  if (changed.length === 0 && cleared.length === 0) return patch;
  const gone = cleared.map((column) => [column, null]);
  return { ...patch, amounts: Object.fromEntries([...changed, ...gone]) };
}
