// @vitest-environment jsdom
import type { FileStatement, SaftReadiness } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ApiError } from '../src/api/client';
import { BridgesCard } from '../src/features/firm/components/BridgesCard';
import { FileRowTools } from '../src/features/firm/components/FileRowTools';
import { StatementPanel } from '../src/features/firm/components/StatementPanel';
import {
  amountOf,
  needsVerify,
  saftBody,
  saftProblem,
  EMPTY_SAFT_FORM,
} from '../src/features/firm/model/bridges';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { createFakePlatform } from '../src/platform/testing';
import { fakeApi, record, renderFirm } from './firmFixtures';

const FILE = '00000000-0000-4000-8000-0000000000f1';
const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';

beforeEach(() => {
  vi.useRealTimers();
  setFlagOverride('firm.bank_import', true);
  setFlagOverride('firm.bookkeeping_bridges', true);
});
afterEach(() => {
  setFlagOverride('firm.bank_import', undefined);
  setFlagOverride('firm.bookkeeping_bridges', undefined);
});

// test-quality: synthetic placeholder account, not a real IBAN (fails the mod 97 check)
const OWN_ACCOUNT = 'BG00TEST00000000000001';

const statement: FileStatement = {
  fileId: FILE,
  importedAt: '2026-12-01T10:00:00Z',
  format: 'camt.053',
  parserVersion: '1',
  statements: [
    {
      iban: OWN_ACCOUNT,
      currency: 'EUR',
      periodFrom: '2026-11-01',
      periodTo: '2026-11-30',
      openingBalance: '1250.40',
      closingBalance: '1190.15',
      transactions: [
        {
          bookingDate: '2026-11-05',
          amount: '-60.25',
          currency: 'EUR',
          counterpartyName: 'Example Supplier Ltd',
          reference: 'INV-0001',
        },
        { bookingDate: '2026-11-20', amount: '0.00', currency: 'EUR' },
      ],
    },
  ],
};

const fileRecord = (kind: string) =>
  record({ id: FILE, type: 'file', data: { name: 'november.xml', kind, year: 2026 } });

describe('bridges model (AF41)', () => {
  it('reads an amount with a comma or a point and refuses the rest', () => {
    expect(amountOf('1250,5')).toBe('1250.5');
    expect(amountOf(' 82000.00 ')).toBe('82000.00');
    expect(amountOf('1e9')).toBeUndefined();
    expect(amountOf('12.345')).toBeUndefined();
    expect(amountOf('-1')).toBeUndefined();
  });

  it('needs a size class, allows unknown amounts, and sends the currency only with an amount', () => {
    expect(saftProblem(EMPTY_SAFT_FORM)).toBe('firm.bridge.saft.sizeMissing');
    expect(saftProblem({ ...EMPTY_SAFT_FORM, sizeClass: 'large', netSalesRevenue: 'lots' })).toBe(
      'firm.bridge.saft.amountInvalid',
    );
    const form = { ...EMPTY_SAFT_FORM, sizeClass: 'large' as const };
    expect(saftBody(CLIENT, undefined, form)).toEqual({ clientId: CLIENT, sizeClass: 'large' });
    expect(
      saftBody(CLIENT, 'e1', { ...form, vat: 'no', netSalesRevenue: '10,5', currency: 'EUR' }),
    ).toEqual({
      clientId: CLIENT,
      entityId: 'e1',
      sizeClass: 'large',
      vatRegistered: false,
      netSalesRevenue: '10.5',
      currency: 'EUR',
    });
  });

  it('asks for the caveat whenever a date is unconfirmed or only candidates exist', () => {
    const base = {
      clientId: CLIENT,
      entityId: null,
      asOf: '2026-12-01',
      table: 'BG-2026',
      currency: 'BGN',
    };
    expect(needsVerify({ ...base, status: 'phase_found', verify: false } as SaftReadiness)).toBe(
      false,
    );
    expect(needsVerify({ ...base, status: 'phase_found', verify: true } as SaftReadiness)).toBe(
      true,
    );
    expect(
      needsVerify({
        ...base,
        status: 'undetermined',
        candidates: [{}],
      } as unknown as SaftReadiness),
    ).toBe(true);
  });
});

describe('Bank statement panel (AF41)', () => {
  it('shows period, balances and lines with money formatted, and exports the CSV', async () => {
    const fileStatement = vi.fn(async () => statement);
    const exportStatement = vi.fn(async () => ({ blob: new Blob(['x']), fileName: 'st.csv' }));
    const platform = createFakePlatform();
    renderFirm(
      <StatementPanel fileId={FILE} />,
      fakeApi({ fileStatement, exportStatement }),
      undefined,
      platform,
    );
    await waitFor(() => dom.getByTestId('statement-0'));
    expect(text('statement-0-period')).toContain('01.11.2026');
    expect(text('statement-0-period')).toContain('30.11.2026');
    expect(text('statement-0-opening')).toContain('1 250,40 €');
    expect(text('statement-0-closing')).toContain('1 190,15 €');
    expect(text('statement-0-line-0')).toContain('Example Supplier Ltd');
    expect(text('statement-0-line-0')).toContain('INV-0001');
    expect(text('statement-0-line-0-amount')).toBe('-60,25 €');
    click(`statement-export-${FILE}`);
    await waitFor(() => expect(exportStatement).toHaveBeenCalledWith(FILE, 'comma'));
    await waitFor(() => expect(platform.calls).toContain('files.saveBlob:st.csv'));
    click(`statement-export-semicolon-${FILE}`);
    await waitFor(() => expect(exportStatement).toHaveBeenCalledWith(FILE, 'semicolon'));
  });

  it('hides the export while the bridges flag is off', async () => {
    setFlagOverride('firm.bookkeeping_bridges', false);
    renderFirm(
      <StatementPanel fileId={FILE} />,
      fakeApi({ fileStatement: vi.fn(async () => statement) }),
    );
    await waitFor(() => dom.getByTestId('statement-0'));
    expect(dom.queryByTestId(`statement-export-${FILE}`)).toBeNull();
  });

  it('says so when the file holds no statement (404)', async () => {
    const fileStatement = vi.fn(async () => {
      throw new ApiError(404, 'not_found');
    });
    renderFirm(<StatementPanel fileId={FILE} />, fakeApi({ fileStatement }));
    await waitFor(() => dom.getByTestId(`statement-none-${FILE}`));
    expect(text(`statement-none-${FILE}`)).toContain('няма прочетено извлечение');
  });

  it('is offered under a bank statement file only, and only while firm.bank_import is on', async () => {
    const ctx = { busy: false, calls: { run: vi.fn() }, writes: {} } as never;
    const api = fakeApi({ fileStatement: vi.fn(async () => statement) });
    const { unmount } = renderFirm(
      <FileRowTools record={fileRecord('bank_statements')} ctx={ctx} bin={false} />,
      api,
    );
    click(`file-statement-${FILE}`);
    await waitFor(() => dom.getByTestId('statement-0'));
    unmount();
    renderFirm(<FileRowTools record={fileRecord('payroll')} ctx={ctx} bin={false} />, api);
    expect(dom.queryByTestId(`file-statement-${FILE}`)).toBeNull();
  });

  it('is not offered while firm.bank_import is off', () => {
    setFlagOverride('firm.bank_import', false);
    const ctx = { busy: false, calls: { run: vi.fn() }, writes: {} } as never;
    renderFirm(
      <FileRowTools record={fileRecord('bank_statements')} ctx={ctx} bin={false} />,
      fakeApi(),
    );
    expect(dom.queryByTestId(`file-statement-${FILE}`)).toBeNull();
  });
});

describe('Bridges card on the client file (AF41)', () => {
  const found = {
    clientId: CLIENT,
    entityId: null,
    asOf: '2026-12-01',
    table: 'BG-2026',
    currency: 'BGN',
    status: 'phase_found',
    verify: true,
    phase: {
      key: 'wave_1',
      title: { bg: 'Първа вълна', en: 'Wave 1' },
      firstPeriod: '2026-01',
      verify: true,
      sources: [],
    },
  } as SaftReadiness;

  it('is absent while the flag is off', () => {
    setFlagOverride('firm.bookkeeping_bridges', false);
    renderFirm(<BridgesCard clientId={CLIENT} entityId={undefined} />, fakeApi());
    expect(dom.queryByTestId('client-bridges')).toBeNull();
  });

  it('checks the form, sends the facts and shows the phase with the [verify] caveat', async () => {
    const saftReadiness = vi.fn(async () => found);
    renderFirm(<BridgesCard clientId={CLIENT} entityId={undefined} />, fakeApi({ saftReadiness }));
    click('saft-check');
    expect(text('saft-problem')).toContain('размер');
    expect(saftReadiness).not.toHaveBeenCalled();
    click('saft-size-large');
    click('saft-vat-yes');
    click('saft-check');
    await waitFor(() => dom.getByTestId('saft-result'));
    expect(saftReadiness).toHaveBeenCalledWith({
      clientId: CLIENT,
      sizeClass: 'large',
      vatRegistered: true,
    });
    expect(text('saft-status')).toContain('Първа вълна');
    expect(text('saft-status')).toContain('2026-01');
    expect(text('saft-verify')).toContain('[verify]');
    expect(text('saft-verify')).toContain('nra.bg');
  });

  it('names the missing facts and the candidate sources when the facts do not settle it', async () => {
    const saftReadiness = vi.fn(async () => ({
      ...found,
      status: 'facts_missing',
      phase: undefined,
      couldBe: found.phase,
      missing: ['netSalesRevenue'],
      candidates: [
        {
          firstPeriod: '2029-01',
          says: { en: 'Later', bg: 'По-късно' },
          source: 'https://example.test/a',
          verify: true,
        },
      ],
    })) as unknown as FirmApi['saftReadiness'];
    renderFirm(<BridgesCard clientId={CLIENT} entityId={undefined} />, fakeApi({ saftReadiness }));
    click('saft-size-small');
    click('saft-check');
    await waitFor(() => dom.getByTestId('saft-result'));
    expect(text('saft-status')).toContain('нетни приходи от продажби');
    expect(text('saft-candidates')).toContain('По-късно');
  });

  it('explains a currency mismatch and exports the documents index', async () => {
    const saftReadiness = vi.fn(async () => {
      throw new ApiError(422, 'currency_mismatch');
    });
    const exportFilesIndex = vi.fn(async () => ({ blob: new Blob(['x']), fileName: 'idx.csv' }));
    const platform = createFakePlatform();
    renderFirm(
      <BridgesCard clientId={CLIENT} entityId={undefined} />,
      fakeApi({ saftReadiness, exportFilesIndex }),
      undefined,
      platform,
    );
    click('saft-size-small');
    fireEvent.change(dom.getByTestId('saft-revenue'), { target: { value: '1000' } });
    click('saft-currency-EUR');
    click('saft-check');
    await waitFor(() => dom.getByTestId('saft-notice'));
    expect(text('saft-notice')).toContain('Валутата');
    click('files-index-export');
    await waitFor(() => expect(exportFilesIndex).toHaveBeenCalledWith(CLIENT, 'semicolon'));
    await waitFor(() => expect(platform.calls).toContain('files.saveBlob:idx.csv'));
  });
});
