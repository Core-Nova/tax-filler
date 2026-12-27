import { parseAmount } from '../../accounting/model/amounts';
import { parseDay } from '../../accounting/model/days';
import type { Ledger, VatLayout, VatPostingRequest } from './types';

/** The kinds of document tax-engine's `VatPostingRequest` takes that a person meets as a file. */
export const POSTING_KINDS = [
  'INVOICE',
  'DEBIT_NOTE',
  'CREDIT_NOTE',
  'PROTOCOL',
  'CUSTOMS_DECLARATION',
  'SALES_REPORT',
] as const;
export const SUPPLIES = ['GOODS', 'SERVICES'] as const;
export const CREDITS = ['FULL', 'PARTIAL', 'NONE'] as const;

interface PostingLine {
  rate: string;
  base: string;
  vat: string;
  noVatReason: string;
}

/** The facts of a document as a person reads them off it, all as typed. */
export interface PostingDraft {
  documentId: string;
  kind: string;
  documentNumber: string;
  documentDate: string;
  taxEventDate: string;
  country: string;
  vatNumber: string;
  identifier: string;
  name: string;
  subject: string;
  supply: string;
  credit: string;
  expenseKind: string;
  protocolNumber: string;
  protocolDate: string;
  lines: PostingLine[];
}

export const emptyLine = (): PostingLine => ({ rate: '', base: '', vat: '', noVatReason: '' });

export const emptyPosting = (): PostingDraft => ({
  documentId: '',
  kind: 'INVOICE',
  documentNumber: '',
  documentDate: '',
  taxEventDate: '',
  country: 'BG',
  vatNumber: '',
  identifier: '',
  name: '',
  subject: '',
  supply: '',
  credit: '',
  expenseKind: '',
  protocolNumber: '',
  protocolDate: '',
  lines: [emptyLine()],
});

export type PostingProblem = 'document' | 'documentNumber' | 'documentDate' | 'lines';

/** What is missing before the rules can propose rows. Whether the numbers agree is the engine's to say. */
export function postingProblem(draft: PostingDraft): PostingProblem | null {
  if (!draft.documentId) return 'document';
  if (!draft.documentNumber.trim()) return 'documentNumber';
  if (parseDay(draft.documentDate) === null) return 'documentDate';
  const wrong = draft.lines.some(
    (line) => !parseAmount(line.base) || parseAmount(line.vat) === null,
  );
  return wrong ? 'lines' : null;
}

const orNull = (text: string) => text.trim() || null;

/** The request of a proposal; call it only without a problem. The side is the ledger the person is in. */
export function postingBody(
  draft: PostingDraft,
  ledger: Ledger,
  documentVersion: number,
): VatPostingRequest {
  return {
    documentId: draft.documentId,
    documentVersion,
    kind: draft.kind,
    side: ledger === 'sales' ? 'SELLER' : 'BUYER',
    documentNumber: draft.documentNumber.trim(),
    documentDate: parseDay(draft.documentDate) ?? '',
    taxEventDate: parseDay(draft.taxEventDate),
    partner: {
      country: orNull(draft.country.toUpperCase()),
      vatNumber: orNull(draft.vatNumber),
      identifier: orNull(draft.identifier),
      name: orNull(draft.name),
    },
    subject: orNull(draft.subject),
    supply: orNull(draft.supply),
    credit: ledger === 'purchases' ? orNull(draft.credit) : null,
    expenseKind: ledger === 'purchases' ? orNull(draft.expenseKind) : null,
    protocolNumber: orNull(draft.protocolNumber),
    protocolDate: parseDay(draft.protocolDate),
    lines: draft.lines.map((line) => ({
      rate: orNull(line.rate),
      base: parseAmount(line.base) ?? '',
      vat: parseAmount(line.vat) || null,
      noVatReason: orNull(line.noVatReason),
    })),
  };
}

/** The rates of the year as choices; the number comes from the rule pack. */
export const rateChoices = (layout: VatLayout, lang: 'bg' | 'en') =>
  layout.rates.map((r) => ({ value: r.rate, label: r.name[lang] }));
