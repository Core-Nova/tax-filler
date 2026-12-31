/** The lines a list or a record shows about what a document holds: credit, the invoice a note changes, conversion. */
import type { RecordEnvelope } from '@taxfiller/api-types';
import { formatDate } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { toCents } from '../../../i18n/cents';
import { creditable, dataOf } from './invoiceDocs';

type Copy = (key: string, values?: Record<string, string>) => string;

export function invoiceFacts(record: RecordEnvelope, copyOf: Copy, lang: Language): string[] {
  const data = dataOf(record);
  const { credited, invoiceRef, noteReason, original, total } = data;
  const lines: string[] = [];
  if (credited?.amount && toCents(credited.amount) !== 0n) {
    lines.push(
      copyOf('firm.bill.creditedSoFar', {
        credited: `${credited.amount} ${credited.currency}`,
        rest: `${creditable(data)} ${total?.currency ?? ''}`,
      }),
    );
  }
  if (invoiceRef?.number) {
    lines.push(
      copyOf('firm.bill.toInvoice', {
        number: invoiceRef.number,
        date: invoiceRef.issueDate ? formatDate(invoiceRef.issueDate, lang) : '',
      }),
    );
  }
  if (noteReason) lines.push(copyOf('firm.bill.noteReason', { reason: noteReason }));
  if (original?.total) {
    lines.push(
      copyOf('firm.bill.original', {
        net: original.net ?? '',
        vat: original.vat ?? '',
        total: original.total,
        currency: original.currency ?? '',
        rate: original.rate ?? '',
      }),
    );
  }
  return lines;
}

/** Issued later after the tax event than the law allows: said on the document for the firm. */
export const issuedLate = (record: RecordEnvelope): boolean =>
  dataOf(record).warnings?.includes('issued_late') ?? false;

export const noteIds = (record: RecordEnvelope): string[] => {
  const data = dataOf(record);
  return [...(data.creditNoteIds ?? []), ...(data.debitNoteIds ?? [])];
};
