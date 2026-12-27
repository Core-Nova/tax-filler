import { isZero, parseAmount, sumAmounts } from '../../accounting/model/amounts';
import { parseDay } from '../../accounting/model/days';
import { accountOf } from './chart';
import type { BookAccount, EntryBody, JournalEntry, JournalLine, JournalLineInput } from './types';

/** One line as it is typed: the account by its number, amounts and days as text. */
export interface LineDraft {
  key: number;
  account: string;
  debit: string;
  credit: string;
  partnerName: string;
  partnerId: string;
  dueOn: string;
  note: string;
  /** The amount in another currency, which this form shows nowhere and must not lose. */
  kept: Pick<JournalLineInput, 'currency' | 'currencyAmount'>;
}

export interface EntryDraft {
  entryDate: string;
  description: string;
  documentType: string;
  documentNumber: string;
  documentDate: string;
  documentId: string | null;
  lines: LineDraft[];
}

export type LineField = 'account' | 'debit' | 'credit' | 'dueOn';
export type LineProblem = 'account' | 'amount' | 'side' | 'date';
export interface EntryProblems {
  entryDate: boolean;
  description: boolean;
  documentDate: boolean;
  /** What is wrong with a line, by its key and field. */
  lines: Record<number, Partial<Record<LineField, LineProblem>>>;
  unbalanced: boolean;
}

export const LINES_MIN = 2;

export const typedDay = (day: string | null | undefined): string =>
  day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : '';

export const typedAmount = (amount: string | null | undefined, lang: 'bg' | 'en'): string => {
  if (!amount || isZero(amount)) return '';
  return lang === 'bg' ? amount.replace('.', ',') : amount;
};

export const emptyLine = (key: number): LineDraft => ({
  key,
  account: '',
  debit: '',
  credit: '',
  partnerName: '',
  partnerId: '',
  dueOn: '',
  note: '',
  kept: {},
});

export const emptyEntry = (today: string): EntryDraft => ({
  entryDate: typedDay(today),
  description: '',
  documentType: '',
  documentNumber: '',
  documentDate: '',
  documentId: null,
  lines: [emptyLine(0), emptyLine(1)],
});

const lineDraft = (line: JournalLine, key: number, lang: 'bg' | 'en'): LineDraft => ({
  key,
  account: line.accountCode,
  debit: typedAmount(line.debit, lang),
  credit: typedAmount(line.credit, lang),
  partnerName: line.partnerName ?? '',
  partnerId: line.partnerId ?? '',
  dueOn: typedDay(line.dueOn),
  note: line.note ?? '',
  kept: { currency: line.currency, currencyAmount: line.currencyAmount },
});

/** A draft of the books as it is typed; amounts carry the decimal sign of the language. */
export function draftOfEntry({ data }: JournalEntry, lang: 'bg' | 'en'): EntryDraft {
  return {
    entryDate: typedDay(data.entryDate),
    description: data.description,
    documentType: data.document?.type ?? '',
    documentNumber: data.document?.number ?? '',
    documentDate: typedDay(data.document?.date),
    documentId: data.document?.id ?? null,
    lines: data.lines.map((line, i) => lineDraft(line, i, lang)),
  };
}

export const nextKey = (lines: LineDraft[]): number =>
  Math.max(-1, ...lines.map((line) => line.key)) + 1;

const TYPED = ['account', 'debit', 'credit', 'partnerName', 'partnerId', 'dueOn', 'note'] as const;

/** A line nobody typed in; it is left out when the entry is stored. */
export const isBlank = (line: LineDraft): boolean => TYPED.every((name) => !line[name].trim());

const amounts = (lines: LineDraft[], side: 'debit' | 'credit'): string =>
  sumAmounts(lines.map((line) => parseAmount(line[side]) ?? '')) || '0.00';

const negated = (amount: string): string =>
  amount.startsWith('-') ? amount.slice(1) : `-${amount}`;

/** The two sums and what is missing: over zero there is more debit, under zero more credit. */
export function totalsOf(lines: LineDraft[]): {
  debit: string;
  credit: string;
  difference: string;
} {
  const debit = amounts(lines, 'debit');
  const credit = amounts(lines, 'credit');
  return { debit, credit, difference: sumAmounts([debit, negated(credit)]) || '0.00' };
}

/** The amount that would make the entry balance, for the side of the line it is offered on; empty when it does. */
export function missingAmount(
  lines: LineDraft[],
): { side: 'debit' | 'credit'; amount: string } | null {
  const { difference } = totalsOf(lines);
  if (isZero(difference)) return null;
  const more = difference.startsWith('-');
  return { side: more ? 'debit' : 'credit', amount: more ? difference.slice(1) : difference };
}

const badAmount = (typed: string): boolean => {
  const amount = parseAmount(typed);
  return amount === null || amount.startsWith('-');
};

function lineProblems(
  line: LineDraft,
  chart: BookAccount[],
): Partial<Record<LineField, LineProblem>> {
  const wrong: Partial<Record<LineField, LineProblem>> = {};
  if (!accountOf(chart, line.account)) wrong.account = 'account';
  if (badAmount(line.debit)) wrong.debit = 'amount';
  if (badAmount(line.credit)) wrong.credit = 'amount';
  if (line.dueOn.trim() && !parseDay(line.dueOn)) wrong.dueOn = 'date';
  const sides = [line.debit, line.credit].filter((typed) => !isZero(parseAmount(typed) ?? ''));
  if (!wrong.debit && !wrong.credit && sides.length !== 1) wrong.debit = 'side';
  return wrong;
}

/** What stops the entry from being stored; blank lines do not count, two filled ones are the least. */
export function entryProblems(draft: EntryDraft, chart: BookAccount[]): EntryProblems {
  const used = draft.lines.filter((line) => !isBlank(line));
  const checked = used.length < LINES_MIN ? draft.lines.slice(0, LINES_MIN) : used;
  const lines = checked
    .map((line) => [line.key, lineProblems(line, chart)] as const)
    .filter(([, wrong]) => Object.keys(wrong).length > 0);
  return {
    entryDate: !parseDay(draft.entryDate),
    description: !draft.description.trim(),
    documentDate: Boolean(draft.documentDate.trim()) && !parseDay(draft.documentDate),
    lines: Object.fromEntries(lines),
    unbalanced: !isZero(totalsOf(draft.lines).difference),
  };
}

export const hasProblem = (p: EntryProblems): boolean =>
  p.entryDate || p.description || p.documentDate || p.unbalanced || Object.keys(p.lines).length > 0;

const orNull = (typed: string): string | null => typed.trim() || null;

function documentOf(draft: EntryDraft): EntryBody['document'] {
  const document = {
    type: orNull(draft.documentType),
    number: orNull(draft.documentNumber),
    date: parseDay(draft.documentDate),
    id: draft.documentId,
  };
  return Object.values(document).some(Boolean) ? document : null;
}

const lineBody = (line: LineDraft, chart: BookAccount[]): JournalLineInput => ({
  accountId: accountOf(chart, line.account)?.id ?? '',
  debit: parseAmount(line.debit) || '0.00',
  credit: parseAmount(line.credit) || '0.00',
  partnerId: orNull(line.partnerId),
  partnerName: orNull(line.partnerName),
  dueOn: parseDay(line.dueOn),
  note: orNull(line.note),
  ...line.kept,
});

/** The entry as the API takes it; call it only when `entryProblems` found nothing. */
export const entryBody = (draft: EntryDraft, chart: BookAccount[]): EntryBody => ({
  entryDate: parseDay(draft.entryDate) ?? '',
  description: draft.description.trim(),
  document: documentOf(draft),
  lines: draft.lines.filter((line) => !isBlank(line)).map((line) => lineBody(line, chart)),
});
