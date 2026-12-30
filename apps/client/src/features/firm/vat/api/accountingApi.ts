import type { HistoryPage } from '@taxfiller/api-types';
import {
  BASE,
  type Caller,
  MERGE_PATCH,
  read,
  type Requester,
  seg,
  SLOW_MS,
  tag,
  write,
} from '../../accounting/api/requests';
import type {
  AccountingProfile,
  AccountingSettings,
  EntryFilter,
  Ledger,
  ProfilePatch,
  VatBulkAction,
  VatBulkResult,
  VatDue,
  VatEntry,
  VatEntryData,
  VatEntryPage,
  VatEntryPatch,
  VatFirmMonth,
  VatImport,
  VatImportPreview,
  VatLayout,
  VatMonthList,
  VatMonthView,
  VatPeriod,
  VatPostedDocument,
  VatPostingRequest,
  VatSnapshot,
  VatSourceFile,
} from '../model/types';

/** Entries read at a time; the table asks for more as the person scrolls. */
const ENTRY_PAGE = 200;

function entryQuery(period: string, ledger: Ledger, filter: EntryFilter, cursor?: string): string {
  const query = new URLSearchParams({ period, ledger, limit: String(ENTRY_PAGE) });
  if (filter.status) query.set('status', filter.status);
  if (filter.source) query.set('source', filter.source);
  if (filter.q.trim()) query.set('q', filter.q.trim());
  if (filter.duplicates) query.set('duplicates', 'true');
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

const periodPath = (id: string) => `/vat/periods/${seg(id)}`;
const entryPath = (id: string) => `/vat/entries/${seg(id)}`;
const profilePath = (id: string) => `/accounting-profiles/${seg(id)}`;

function monthsPath(entityId: string, cursor?: string): string {
  const query = new URLSearchParams({ entity: entityId, ...(cursor ? { cursor } : {}) });
  return `/vat/months?${query.toString()}`;
}

/**
 * The accounting part of the firm API (TX15, `/api/firm/v1`): the accounting profile of a company, its VAT months, the
 * ledger entries and the files of a close. 404 while `firm.accounting` is off. Texts come in the member's language.
 */
export function accountingCalls(api: Requester, language: () => 'bg' | 'en') {
  const via: Caller = { api, language };
  return {
    profileOf: async (entityId: string): Promise<AccountingProfile | null> => {
      const page = await read<{ items: AccountingProfile[] }>(
        via,
        `/accounting-profiles?entity=${seg(entityId)}&status=active&limit=1`,
      );
      return page.items[0] ?? null;
    },
    createProfile: (body: ProfilePatch & { entityId: string }, key: string) =>
      write<AccountingProfile>(via, ['POST', '/accounting-profiles'], body, {
        idempotencyKey: key,
      }),
    editProfile: (id: string, patch: ProfilePatch, version: number) =>
      write<AccountingProfile>(via, ['PATCH', profilePath(id)], patch, {
        ...tag(version),
        contentType: MERGE_PATCH,
      }),
    settings: () => read<AccountingSettings>(via, '/accounting-settings'),
    saveSettings: (version: number, requireApproval: boolean) =>
      write<AccountingSettings>(
        via,
        ['PUT', '/accounting-settings'],
        { version, requireApproval },
        {},
      ),
    layout: (year: string) => read<VatLayout>(via, `/vat/layout?year=${seg(year)}`, true),
    months: (entityId: string, cursor?: string) =>
      read<VatMonthList>(via, monthsPath(entityId, cursor), true),
    due: (month: string) =>
      read<{ period: string; due: VatDue | null }>(via, `/vat/due/${seg(month)}`),
    firmMonth: (month: string) => read<VatFirmMonth>(via, `/vat/months/${seg(month)}`, true),
    openPeriod: (entityId: string, month: string, key: string) =>
      write<VatPeriod>(
        via,
        ['POST', '/vat/periods'],
        { entityId, period: month },
        { idempotencyKey: key },
      ),
    editPeriod: (
      id: string,
      patch: {
        enteredCells?: Record<string, string>;
        carriedCredit?: string | null;
        carriedCreditMonth?: string | null;
      },
      version: number,
    ) =>
      write<VatPeriod>(via, ['PATCH', periodPath(id)], patch, {
        ...tag(version),
        contentType: MERGE_PATCH,
      }),
    movePeriod: (id: string, to: string, input: Record<string, string>, version: number) =>
      write<VatPeriod>(
        via,
        ['POST', `${periodPath(id)}/transitions`],
        Object.keys(input).length > 0 ? { to, input } : { to },
        { ...tag(version), timeoutMs: SLOW_MS },
      ),
    view: (id: string) => read<VatMonthView>(via, `${periodPath(id)}/view`, true),
    history: (id: string) => read<HistoryPage>(via, `${periodPath(id)}/history`),
    snapshots: (id: string) => read<{ items: VatSnapshot[] }>(via, `${periodPath(id)}/snapshots`),
    snapshotFile: (id: string, revision: number, name: string) =>
      api.downloadBlob(
        `${BASE}${periodPath(id)}/snapshots/${String(revision)}/files/${seg(name)}`,
        name,
      ),
    previewImport: (id: string, files: VatSourceFile[]) =>
      write<VatImportPreview>(
        via,
        ['POST', `${periodPath(id)}/imports/preview`],
        { files },
        {
          timeoutMs: SLOW_MS,
        },
      ),
    importFiles: (id: string, files: VatSourceFile[]) =>
      write<VatImport>(
        via,
        ['POST', `${periodPath(id)}/imports`],
        { files },
        { timeoutMs: SLOW_MS },
      ),
    /** Without a key the document is only shown as rows (`dryRun`); with one the rows are stored as drafts. */
    post: (id: string, body: VatPostingRequest, key?: string) =>
      write<VatPostedDocument>(
        via,
        ['POST', `${periodPath(id)}/postings`],
        { ...body, dryRun: key === undefined },
        { timeoutMs: SLOW_MS, ...(key ? { idempotencyKey: key } : {}) },
      ),
    entries: (id: string, ledger: Ledger, filter: EntryFilter, cursor?: string) =>
      read<VatEntryPage>(via, `/vat/entries?${entryQuery(id, ledger, filter, cursor)}`),
    entry: (id: string) => read<VatEntry>(via, entryPath(id)),
    createEntry: (body: VatEntryPatch & { periodId: string; ledger: Ledger }, key: string) =>
      write<VatEntry>(via, ['POST', '/vat/entries'], body, { idempotencyKey: key }),
    editEntry: (id: string, patch: Partial<VatEntryData>, version: number) =>
      write<VatEntry>(via, ['PATCH', entryPath(id)], patch, {
        ...tag(version),
        contentType: MERGE_PATCH,
      }),
    moveEntry: (id: string, to: string, version: number) =>
      write<VatEntry>(via, ['POST', `${entryPath(id)}/transitions`], { to }, tag(version)),
    removeEntry: (id: string, version: number) =>
      write<undefined>(via, ['DELETE', entryPath(id)], undefined, tag(version)),
    bulk: (id: string, action: VatBulkAction, ids: string[]) =>
      write<VatBulkResult>(via, ['POST', `${periodPath(id)}/entries/bulk`], { action, ids }, {}),
  };
}

export type AccountingCalls = ReturnType<typeof accountingCalls>;
