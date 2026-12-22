import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

/** AF41 (flag `firm.journal_import`): the account mapping of a client and the two-step journal import. */
export type AccountMapping = Schemas['AccountMapping'];
export type AccountMappingRow = Schemas['AccountMappingRow'];
export type JournalImport = Schemas['JournalImport'];
export type JournalImportPage = Schemas['JournalImportPage'];
export type JournalLine = Schemas['JournalLine'];
export type JournalLinePage = Schemas['JournalLinePage'];

/** The layout the import reads and its columns, shown in the card's help line. */
export const JOURNAL_LAYOUT = 'taxfiller.journal.v1';
export const JOURNAL_COLUMNS =
  'entry_date, document_number, debit_account, credit_account, amount, currency, counterparty_eik, description';

/** document-service's limit for a journal file; a larger one never leaves the device. */
export const MAX_JOURNAL_BYTES = 5 * 1024 * 1024;

const ACCOUNT_CODE = /^[A-Za-z0-9][A-Za-z0-9./-]{0,31}$/;

/** One row of the mapping table as typed; `key` keeps a row's place while it is edited. */
export interface DraftRow {
  key: number;
  source: string;
  target: string;
  label: string;
}

let nextKey = 1;
const freshRow = (source = '', target = '', label = ''): DraftRow => ({
  key: nextKey++,
  source,
  target,
  label,
});

export const newRow = (): DraftRow => freshRow();

/** The table's rows for a saved mapping. */
export function draftOf(mapping: AccountMapping): DraftRow[] {
  return mapping.rows.map((r) => freshRow(r.sourceAccount, r.targetAccount, r.label ?? ''));
}

const blank = (row: DraftRow) => row.source.trim() === '' && row.target.trim() === '';

/** The message key of what is wrong with the table, or null. Rows left wholly empty are ignored. */
export function draftProblem(draft: DraftRow[]): string | null {
  const used = draft.filter((r) => !blank(r));
  const seen = new Set<string>();
  for (const row of used) {
    const source = row.source.trim();
    const target = row.target.trim();
    if (source === '' || target === '') return 'firm.journal.map.incomplete';
    if (!ACCOUNT_CODE.test(source) || !ACCOUNT_CODE.test(target))
      return 'firm.journal.map.codeInvalid';
    if (row.label.length > 100) return 'firm.journal.map.labelInvalid';
    if (seen.has(source)) return 'firm.journal.map.duplicate';
    seen.add(source);
  }
  return null;
}

/** The rows to send: trimmed, empty rows dropped, an empty label left out. */
export function rowsOf(draft: DraftRow[]): AccountMappingRow[] {
  return draft
    .filter((r) => !blank(r))
    .map((r) => ({
      sourceAccount: r.source.trim(),
      targetAccount: r.target.trim(),
      ...(r.label.trim() ? { label: r.label.trim() } : {}),
    }));
}

/** True when the table differs from the saved mapping (what a save would change). */
export function isDirty(draft: DraftRow[], mapping: AccountMapping): boolean {
  return JSON.stringify(rowsOf(draft)) !== JSON.stringify(rowsOf(draftOf(mapping)));
}

/** The table with the accounts the preview could not map added as rows with no target (never twice). */
export function withUnmapped(draft: DraftRow[], accounts: readonly string[]): DraftRow[] {
  const have = new Set(draft.map((r) => r.source.trim()));
  const added = accounts.filter((a) => !have.has(a)).map((a) => freshRow(a));
  return added.length === 0 ? draft : [...draft.filter((r) => !blank(r)), ...added];
}

/** Totals as the service sent them (decimal strings, never a number): `2481.25 BGN, 10.00 EUR`. */
export function totalsText(totals: JournalImport['totals']): string {
  return totals.map((t) => `${t.amount} ${t.currency}`).join(', ');
}

/** Why a picked file never leaves the device, or null. */
export function journalFileProblem(file: {
  name: string;
  type: string;
  size: number;
}): 'type' | 'size' | 'empty' | null {
  const csv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  if (!csv) return 'type';
  if (file.size === 0) return 'empty';
  return file.size > MAX_JOURNAL_BYTES ? 'size' : null;
}

/** What the card knows of a refused call: its status and code, and what the service listed with it. */
export interface JournalProblem {
  status: number;
  code: string;
  issues: Array<{ row: number; column: string; code: string }>;
}

/** The message key of a refused call: one plain sentence per code the service answers with. */
export function journalNoticeKey(problem: { status: number; code: string }): string {
  const { status, code } = problem;
  if (status === 404) return 'firm.journal.refuse.not_found';
  if (status === 403) return 'firm.guard.forbidden';
  if (code === 'record_changed' || code === 'if_match_required') return 'firm.journal.map.changed';
  if (
    [
      'mapping_changed',
      'mapping_incomplete',
      'already_confirmed',
      'already_imported',
      'import_confirmed',
    ].includes(code)
  )
    return `firm.journal.refuse.${code}`;
  if (status === 413) return 'firm.journal.refuse.file_too_large';
  if (status === 415) return 'firm.journal.refuse.unsupported_content_type';
  if (code === 'journal_invalid') return 'firm.journal.refuse.journal_invalid';
  if (code === 'invalid_account') return 'firm.journal.map.codeInvalid';
  if (code === 'duplicate_source_account') return 'firm.journal.map.duplicate';
  if (code === 'invalid_label') return 'firm.journal.map.labelInvalid';
  if (status === 400 || status === 422) return 'firm.eng.invalid';
  return 'firm.guard.failed';
}
