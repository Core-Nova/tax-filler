// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { JournalImportCard } from '../src/features/firm/components/JournalImportCard';
import {
  type AccountMapping,
  type JournalImport,
  draftOf,
  draftProblem,
  journalFileProblem,
  journalNoticeKey,
  rowsOf,
  totalsText,
  withUnmapped,
} from '../src/features/firm/model/journal';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { fakeApi, renderFirm } from './firmFixtures';

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const IMPORT = '00000000-0000-4000-8000-0000000000d1';
const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string) => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const resolves = <T,>(value: T) => vi.fn(() => Promise.resolve(value));
const refusal = (status: number, code: string, details: Record<string, unknown> = {}) =>
  Object.assign(new ApiError(status, code), { details });
const refuses = (status: number, code: string, details: Record<string, unknown> = {}) =>
  vi.fn(() => Promise.reject(refusal(status, code, details)));

beforeEach(() => {
  setFlagOverride('firm.journal_import', true);
});
afterEach(() => {
  setFlagOverride('firm.journal_import', undefined);
});

const mapping = (over: Partial<AccountMapping> = {}): AccountMapping => ({
  clientId: CLIENT,
  entityId: null,
  version: 3,
  rows: [{ sourceAccount: '411', targetAccount: '702', label: 'Customers' }],
  updatedAt: '2026-12-01T10:00:00Z',
  ...over,
});

const preview = (over: Partial<JournalImport> = {}): JournalImport => ({
  id: IMPORT,
  clientId: CLIENT,
  entityId: null,
  status: 'preview',
  layout: 'taxfiller.journal.v1',
  sha256: 'a'.repeat(64),
  size: 120,
  lineCount: 2,
  accountCount: 3,
  totals: [{ currency: 'BGN', amount: '2481.25' }],
  dateFrom: '2026-01-02',
  dateTo: '2026-01-31',
  unmappedAccounts: ['501', '602'],
  mappingVersion: 3,
  createdAt: '2026-12-01T10:00:00Z',
  expiresAt: '2026-12-08T10:00:00Z',
  confirmedAt: null,
  ...over,
});

const line = (n: number) => ({
  line: n,
  row: n + 1,
  entryDate: '2026-01-02',
  documentNumber: `DOC-${String(n)}`,
  debitAccount: '411',
  creditAccount: '702',
  debitTarget: null,
  creditTarget: null,
  amount: '1200.50',
  currency: 'BGN',
  counterpartyEik: null,
  description: null,
});

const page = <T,>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });

function mount(
  over: Partial<FirmApi> = {},
  file = fakeFile('journal.csv', 'entry_date\n', 'text/csv'),
) {
  const platform = createFakePlatform();
  platform.next.pickedFile = file;
  const api = fakeApi({
    accountMapping: resolves(mapping()),
    journalImports: resolves(page<JournalImport>([])),
    journalLines: resolves(page([line(1)])),
    ...over,
  });
  renderFirm(
    <JournalImportCard clientId={CLIENT} entityId={undefined} />,
    api,
    undefined,
    platform,
  );
  return { api, platform };
}

async function pick(over: Partial<FirmApi>) {
  const ctx = mount(over);
  await waitFor(() => dom.getByTestId('journal-pick'));
  click('journal-pick');
  return ctx;
}

/** A preview with every account mapped, ready to confirm. */
async function readyToConfirm(confirmJournalImport: FirmApi['confirmJournalImport']) {
  await pick({
    previewJournalImport: resolves(preview({ unmappedAccounts: [] })),
    confirmJournalImport,
  });
  await waitFor(() => dom.getByTestId('journal-all-mapped'));
  click('journal-confirm');
}

describe('journal model (AF41)', () => {
  it('checks the mapping table and sends trimmed rows without empty ones', () => {
    const draft = draftOf(mapping());
    expect(draftProblem(draft)).toBeNull();
    expect(rowsOf(draft)).toEqual([
      { sourceAccount: '411', targetAccount: '702', label: 'Customers' },
    ]);
    expect(draftProblem([...draft, { key: 99, source: '501', target: '', label: '' }])).toBe(
      'firm.journal.map.incomplete',
    );
    expect(draftProblem([{ key: 1, source: '4 11', target: '702', label: '' }])).toBe(
      'firm.journal.map.codeInvalid',
    );
    const twice = [...draft, { key: 98, source: '411', target: '703', label: '' }];
    expect(draftProblem(twice)).toBe('firm.journal.map.duplicate');
    expect(rowsOf([{ key: 5, source: ' ', target: '', label: '' }])).toEqual([]);
  });

  it('adds unmapped accounts once and keeps decimal totals as text', () => {
    const draft = withUnmapped(draftOf(mapping()), ['411', '501']);
    expect(draft.map((r) => r.source)).toEqual(['411', '501']);
    expect(withUnmapped(draft, ['501'])).toBe(draft);
    const totals = [
      { currency: 'BGN', amount: '0.10' },
      { currency: 'EUR', amount: '5.00' },
    ];
    expect(totalsText(totals)).toBe('0.10 BGN, 5.00 EUR');
  });

  it('refuses a wrong, empty or oversized file on the device', () => {
    expect(journalFileProblem({ name: 'a.pdf', type: 'application/pdf', size: 5 })).toBe('type');
    expect(journalFileProblem({ name: 'a.csv', type: '', size: 0 })).toBe('empty');
    expect(journalFileProblem({ name: 'a.csv', type: '', size: 5 * 1024 * 1024 + 1 })).toBe('size');
    expect(journalFileProblem({ name: 'a.CSV', type: 'text/csv', size: 9 })).toBeNull();
  });

  it.each([
    [409, 'mapping_changed', 'firm.journal.refuse.mapping_changed'],
    [409, 'mapping_incomplete', 'firm.journal.refuse.mapping_incomplete'],
    [409, 'already_confirmed', 'firm.journal.refuse.already_confirmed'],
    [409, 'already_imported', 'firm.journal.refuse.already_imported'],
    [409, 'import_confirmed', 'firm.journal.refuse.import_confirmed'],
    [409, 'record_changed', 'firm.journal.map.changed'],
    [428, 'if_match_required', 'firm.journal.map.changed'],
    [413, 'file_too_large', 'firm.journal.refuse.file_too_large'],
    [415, 'unsupported_content_type', 'firm.journal.refuse.unsupported_content_type'],
    [422, 'journal_invalid', 'firm.journal.refuse.journal_invalid'],
    [404, 'not_found', 'firm.journal.refuse.not_found'],
    [500, 'x', 'firm.guard.failed'],
  ])('gives one sentence for %i %s', (status, code, key) => {
    expect(journalNoticeKey({ status, code })).toBe(key);
  });
});

describe('journal card mapping (AF41)', () => {
  it('is absent while the flag is off', () => {
    setFlagOverride('firm.journal_import', false);
    mount();
    expect(dom.queryByTestId('client-journal')).toBeNull();
  });

  it('names the layout and its columns in the help line', async () => {
    mount();
    await waitFor(() => dom.getByTestId('journal-mapping'));
    expect(text('client-journal')).toContain('taxfiller.journal.v1');
    expect(text('client-journal')).toContain('debit_account');
  });

  it('edits the mapping and saves it with the version read', async () => {
    const saveAccountMapping = resolves(mapping({ version: 4 }));
    const accountMapping = resolves(mapping());
    mount({ saveAccountMapping, accountMapping });
    await waitFor(() => dom.getByTestId('journal-source-0'));
    expect(dom.getByTestId<HTMLButtonElement>('journal-save').disabled).toBe(true);
    click('journal-add-row');
    await waitFor(() => dom.getByTestId('journal-source-1'));
    type('journal-source-1', '501');
    type('journal-target-1', '703');
    click('journal-save');
    await waitFor(() => {
      expect(saveAccountMapping).toHaveBeenCalledWith(
        CLIENT,
        undefined,
        [
          { sourceAccount: '411', targetAccount: '702', label: 'Customers' },
          { sourceAccount: '501', targetAccount: '703' },
        ],
        3,
      );
    });
    await waitFor(() => dom.getByTestId('journal-map-saved'));
    await waitFor(() => {
      expect(accountMapping).toHaveBeenCalledTimes(2);
    });
  });

  it('removes a row and shows a table problem without a call', async () => {
    const saveAccountMapping = resolves(mapping());
    mount({ saveAccountMapping });
    await waitFor(() => dom.getByTestId('journal-source-0'));
    click('journal-add-row');
    await waitFor(() => dom.getByTestId('journal-source-1'));
    type('journal-source-1', '501');
    expect(text('journal-map-problem')).toContain('Всеки ред');
    expect(dom.getByTestId<HTMLButtonElement>('journal-save').disabled).toBe(true);
    click('journal-remove-1');
    expect(dom.queryByTestId('journal-map-problem')).toBeNull();
    click('journal-remove-0');
    expect(dom.getByTestId('journal-map-empty')).toBeTruthy();
    expect(saveAccountMapping).not.toHaveBeenCalled();
  });

  it('tells the user a conflict changed the mapping and reads it again', async () => {
    const accountMapping = resolves(mapping());
    accountMapping.mockResolvedValueOnce(mapping());
    accountMapping.mockResolvedValue(mapping({ version: 5, rows: [] }));
    mount({ accountMapping, saveAccountMapping: refuses(409, 'record_changed') });
    await waitFor(() => dom.getByTestId('journal-source-0'));
    type('journal-target-0', '705');
    click('journal-save');
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain('Съответствието е променено от друг');
    await waitFor(() => {
      expect(accountMapping).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => dom.getByTestId('journal-map-empty'));
  });
});

describe('journal upload and preview (AF41)', () => {
  it('sends the picked file and shows counts, totals, period and unmapped accounts', async () => {
    const previewJournalImport = resolves(preview());
    await pick({ previewJournalImport });
    await waitFor(() => dom.getByTestId('journal-preview'));
    expect(previewJournalImport).toHaveBeenCalledWith(CLIENT, undefined, expect.any(Blob));
    expect(text('journal-counts')).toContain('2 реда');
    expect(text('journal-totals')).toContain('2481.25 BGN');
    expect(text('journal-range')).toContain('02.01.2026');
    expect(text('journal-unmapped')).toContain('501, 602');
  });

  it('adds the unmapped accounts to the table as empty rows', async () => {
    await pick({ previewJournalImport: resolves(preview()) });
    await waitFor(() => dom.getByTestId('journal-add-unmapped'));
    click('journal-add-unmapped');
    expect(dom.getByTestId<HTMLInputElement>('journal-source-1').value).toBe('501');
    expect(dom.getByTestId<HTMLInputElement>('journal-source-2').value).toBe('602');
    expect(dom.getByTestId<HTMLInputElement>('journal-target-1').value).toBe('');
    expect(dom.getByTestId('journal-added')).toBeTruthy();
  });

  it('keeps Confirm disabled while accounts are unmapped', async () => {
    const confirmJournalImport = resolves(preview());
    await pick({ previewJournalImport: resolves(preview()), confirmJournalImport });
    await waitFor(() => dom.getByTestId('journal-confirm'));
    expect(dom.getByTestId<HTMLButtonElement>('journal-confirm').disabled).toBe(true);
    expect(confirmJournalImport).not.toHaveBeenCalled();
  });

  it('discards a preview after a question', async () => {
    const discardJournalImport = resolves(undefined);
    await pick({ previewJournalImport: resolves(preview()), discardJournalImport });
    await waitFor(() => dom.getByTestId('journal-discard'));
    click('journal-discard');
    expect(discardJournalImport).not.toHaveBeenCalled();
    click('confirm-journal-discard-yes');
    await waitFor(() => {
      expect(discardJournalImport).toHaveBeenCalledWith(IMPORT);
    });
    await waitFor(() => {
      expect(dom.queryByTestId('journal-preview')).toBeNull();
    });
  });
});

describe('journal upload refusals (AF41)', () => {
  it('lists the first problems of a refused file without any cell text', async () => {
    const issues = [{ row: 3, column: 'amount', code: 'invalid_amount' }];
    await pick({ previewJournalImport: refuses(422, 'journal_invalid', { issues }) });
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain('отказан като цяло');
    expect(text('journal-issue-0')).toBe(
      'Ред 3, колона amount: сумата се пише с точка, без интервали и без знак, например 1234.56',
    );
  });

  it.each([
    [413, 'file_too_large', 'по-голям от 5 MB'],
    [415, 'unsupported_content_type', 'не е прието CSV'],
    [409, 'already_imported', 'вече е внесен'],
  ])('says why an upload is refused (%i)', async (status, code, words) => {
    await pick({ previewJournalImport: refuses(status, code) });
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain(words);
  });

  it('refuses a file that is not a CSV before any call', async () => {
    const previewJournalImport = resolves(preview());
    mount({ previewJournalImport }, fakeFile('page.pdf', 'x', 'application/pdf'));
    await waitFor(() => dom.getByTestId('journal-pick'));
    click('journal-pick');
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain('CSV');
    expect(previewJournalImport).not.toHaveBeenCalled();
  });
});

describe('journal confirm (AF41)', () => {
  it('asks before confirming a complete preview, then books it', async () => {
    const confirmed = preview({
      status: 'confirmed',
      unmappedAccounts: [],
      confirmedAt: '2026-12-02T09:00:00Z',
    });
    const confirmJournalImport = resolves(confirmed);
    await readyToConfirm(confirmJournalImport);
    expect(text('confirm-journal-confirm')).toContain('не може да се промени');
    expect(confirmJournalImport).not.toHaveBeenCalled();
    click('confirm-journal-confirm-yes');
    await waitFor(() => {
      expect(confirmJournalImport).toHaveBeenCalledWith(IMPORT);
    });
    await waitFor(() => {
      expect(text('journal-preview')).toContain('Потвърден на');
    });
    expect(dom.queryByTestId('journal-confirm')).toBeNull();
  });

  it.each([
    ['mapping_changed', 'след прегледа'],
    ['already_confirmed', 'вече е потвърден'],
    ['already_imported', 'Същият файл вече е внесен'],
  ])('says in a sentence why a confirm is refused (%s)', async (code, words) => {
    await readyToConfirm(refuses(409, code));
    click('confirm-journal-confirm-yes');
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain(words);
  });

  it('names the unmapped accounts when a confirm is refused as incomplete', async () => {
    await readyToConfirm(refuses(409, 'mapping_incomplete', { unmappedAccounts: ['501'] }));
    click('confirm-journal-confirm-yes');
    await waitFor(() => dom.getByTestId('journal-notice'));
    expect(text('journal-notice')).toContain('501');
  });
});

describe('earlier imports and their lines (AF41)', () => {
  const older = preview({
    id: 'i-older',
    createdAt: '2026-11-01T10:00:00Z',
    status: 'confirmed',
    lineCount: 7,
  });
  const newer = preview({ id: 'i-newer', createdAt: '2026-12-01T10:00:00Z', lineCount: 2 });

  it('lists imports in the order the service sent with status and date, and pages on', async () => {
    const journalImports = resolves(page([newer], 'c2'));
    journalImports.mockResolvedValueOnce(page([newer], 'c2'));
    journalImports.mockResolvedValueOnce(page([older], null));
    mount({ journalImports });
    await waitFor(() => dom.getByTestId('journal-item-i-newer'));
    expect(text('journal-item-i-newer')).toContain('01.12.2026');
    expect(text('journal-item-i-newer')).toContain('Преглед');
    click('journal-list-more');
    await waitFor(() => dom.getByTestId('journal-item-i-older'));
    expect(journalImports).toHaveBeenLastCalledWith(CLIENT, undefined, 'c2');
    expect(text('journal-item-i-older')).toContain('Потвърден');
    expect(dom.queryByTestId('journal-list-more')).toBeNull();
  });

  it('says so when there are no imports', async () => {
    mount();
    await waitFor(() => dom.getByTestId('journal-list-none'));
    expect(text('journal-list-none')).toContain('Още няма');
  });

  it('opens an import and pages its lines, amounts as text', async () => {
    const journalLines = resolves(page([line(1)], 'l2'));
    journalLines.mockResolvedValueOnce(page([line(1)], 'l2'));
    journalLines.mockResolvedValueOnce(page([line(2)], null));
    mount({ journalImports: resolves(page([older])), journalLines });
    await waitFor(() => dom.getByTestId('journal-open-i-older'));
    click('journal-open-i-older');
    await waitFor(() => dom.getByTestId('journal-line-1'));
    expect(text('journal-line-1')).toContain('1200.50 BGN');
    expect(text('journal-line-1')).toContain('DOC-1');
    expect(dom.queryByTestId('journal-confirm')).toBeNull();
    click('journal-lines-more');
    await waitFor(() => dom.getByTestId('journal-line-2'));
    expect(journalLines).toHaveBeenLastCalledWith('i-older', 'l2');
    expect(dom.queryByTestId('journal-lines-more')).toBeNull();
  });
});
