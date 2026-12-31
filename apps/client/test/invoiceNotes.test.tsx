// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { BillingScreen } from '../src/features/firm/components/BillingScreen';
import { BillingSettingsCard } from '../src/features/firm/components/BillingSettingsCard';
import { openAmount } from '../src/features/firm/model/billing';
import { netCents, grossCents } from '../src/i18n/cents';
import {
  billingRefusal,
  creditBody,
  creditProblem,
  creditableLines,
  CREDIT_START,
} from '../src/features/firm/model/invoiceDocs';
import { invoiceRow as portalRow } from '../src/features/portal/model/invoices';
import { fakeBff, renderFirmOverBff } from './firmBff';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
}));

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const move = (key: string, to: string): RecordAction => ({ key, kind: 'transition', to });
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const money = (amount: string) => ({ amount, currency: 'EUR' });

const line = {
  id: 'l1',
  description: 'Bookkeeping',
  quantity: '1',
  unitPrice: '200.00',
  vatRate: '20',
  net: '200.00',
  vat: '40.00',
};
const paid = record({
  id: 'p1',
  data: {
    number: '0000000007',
    clientId: 'c1',
    period: '2020-01',
    lines: [line],
    total: money('240.00'),
    paid: money('240.00'),
    credited: money('60.00'),
    creditedLines: [{ lineId: 'l1', net: '50.00', vat: '10.00' }],
    recipient: { name: 'Example Client Ltd' },
  },
  status: status('paid'),
  actions: [move('credit', 'credited')],
});
const draft = record({
  id: 'd1',
  data: {
    clientId: 'c1',
    period: '2020-01',
    total: money('100.00'),
    lines: [{ id: 'l2', description: 'Advice', quantity: '1', unitPrice: '100.00', vatRate: '0' }],
  },
  status: status('draft'),
  actions: [move('issue', 'issued')],
});
const company = record({
  id: 'e1',
  data: { name: 'Example Client Ltd', registerId: '000000000', entityKind: 'company' },
  status: status('active'),
});

function billing(invoices: RecordEnvelope[], over: Partial<FirmApi> = {}) {
  const byKind: Record<string, RecordEnvelope[]> = { invoices, entities: [company] };
  const list = vi.fn((kind: string) =>
    Promise.resolve({ items: byKind[kind] ?? [], nextCursor: null }),
  );
  renderFirm(
    <BillingScreen onOpen={vi.fn()} />,
    fakeApi({ list: list as unknown as FirmApi['list'], ...over }),
    me({ permissions: ['firm.read', 'invoice.read', 'invoice.issue'] }),
  );
}

function refused(status: number, code: string, details: Record<string, unknown>) {
  const error = new ApiError(status, code);
  error.details = details;
  return billingRefusal(error);
}

describe('money of a credited invoice (V50)', () => {
  it('is what is left after credit notes and payments, in exact cents', () => {
    expect(openAmount('240.00', '100.00', '60.00')).toBe('80.00');
    expect(openAmount('0.30', '0.10', '0.20')).toBe('0.00');
    expect(netCents('3', '0.35')).toBe(105n);
    expect(netCents('0.5', '-0.01')).toBe(-1n);
    expect(grossCents(105n, '20')).toBe(126n);
    expect(creditableLines(paid.data)).toEqual([
      { id: 'l1', description: 'Bookkeeping', left: '150.00' },
    ]);
  });

  it('shapes a credit note by amount or by lines and refuses more than is left', () => {
    const form = { ...CREDIT_START, reason: 'Discount' };
    expect(creditBody({ ...form, mode: 'amount', amount: '12,5' }, paid.data)).toEqual({
      reason: 'Discount',
      amount: { amount: '12.50', currency: 'EUR' },
    });
    expect(creditBody({ ...form, mode: 'lines', lines: { l1: '' } }, paid.data)).toEqual({
      reason: 'Discount',
      lines: [{ lineId: 'l1' }],
    });
    expect(creditProblem({ ...form, mode: 'amount', amount: '180.01' }, paid.data)).toBe('tooMuch');
    expect(creditProblem({ ...form, mode: 'lines' }, paid.data)).toBe('lines');
    expect(creditProblem(CREDIT_START, paid.data)).toBe('reason');
  });

  it('words the refusals: missing details, lines from 1, what is left, field codes', () => {
    expect(refused(422, 'issuer_details_missing', { missing: ['address'] })).toMatchObject({
      missing: ['address'],
    });
    expect(refused(422, 'vat_not_registered', { lines: [0, 2] })).toMatchObject({ lines: '1, 3' });
    expect(refused(422, 'credit_too_high', { creditable: '30.00' })).toMatchObject({
      amount: '30.00',
    });
    const invalid = new ApiError(400, 'validation_failed', undefined, [
      { field: 'lines[0].vatRate', code: 'vat_not_registered' },
    ]);
    expect(billingRefusal(invalid).fields).toEqual([
      { field: 'vatRate', code: 'vat_not_registered' },
    ]);
  });

  it('the portal names a debit note, shows what was credited, and takes no payment of a credit note', () => {
    const open = record({
      id: 'x',
      data: {
        kind: 'debit_note',
        number: '9',
        total: money('100.00'),
        credited: money('20.00'),
        invoiceRef: { number: '7', issueDate: '2026-01-02' },
      },
      status: status('issued'),
    });
    expect(portalRow(open, 'en')).toMatchObject({ kind: 'debit_note', payable: true });
    expect(portalRow(open, 'en').open).toContain('80');
    const note = record({
      id: 'y',
      data: { kind: 'credit_note', number: '10', total: money('-20.00') },
      status: status('issued'),
    });
    expect(portalRow(note, 'en').payable).toBe(false);
  });
});

describe('issuing and crediting on screen (V50)', () => {
  it('asks the ground for 0% and the tax event date, prefills the client, and sends them', async () => {
    const edit = vi.fn(() => Promise.resolve({ ...draft, version: 4 }));
    const transition = vi.fn(() => Promise.resolve(draft));
    billing([draft], { edit, transition });
    await waitFor(() => dom.getByTestId('issue-toggle-d1'));
    click('issue-toggle-d1');
    await waitFor(() => {
      expect(dom.getByTestId('issue-d1-name')).toHaveProperty('value', 'Example Client Ltd');
    });
    click('issue-save-d1');
    expect(transition).not.toHaveBeenCalled();
    type('issue-d1-address', '2 Example Street');
    type('issue-date-d1', '2020-01-31');
    type('issue-ground-d1-0', 'Test ground');
    click('issue-save-d1');
    await waitFor(() => {
      expect(transition).toHaveBeenCalledWith('invoices', 'd1', 4, {
        to: 'issued',
        input: {
          recipient: {
            name: 'Example Client Ltd',
            address: '2 Example Street',
            identificationNumber: '000000000',
          },
          taxEventDate: '2020-01-31',
        },
      });
    });
    expect(edit).toHaveBeenCalledWith(
      'invoices',
      'd1',
      { lines: [expect.objectContaining({ id: 'l2', noVatReason: 'Test ground' })] },
      draft.version,
    );
  });

  it('credits part of a paid invoice, keeps the key on a repeat and says what is left', async () => {
    const refusal = new ApiError(422, 'credit_too_high');
    refusal.details = { creditable: '180.00' };
    const addInvoiceNote = vi.fn().mockRejectedValue(refusal);
    billing([paid], { addInvoiceNote });
    await waitFor(() => dom.getByTestId('credit-toggle-p1'));
    expect(text('invoices-p1')).toContain('Кредитирано');
    click('credit-toggle-p1');
    expect(text('creditable-p1')).toContain('180.00 EUR');
    click('credit-mode-p1-amount');
    type('credit-amount-p1', '60');
    type('credit-reason-p1', 'Discount');
    click('credit-save-p1');
    click('credit-confirm-p1');
    await waitFor(() => {
      expect(text('credit-refused-p1')).toContain('180.00 EUR');
    });
    click('credit-save-p1');
    click('credit-confirm-p1');
    await waitFor(() => {
      expect(addInvoiceNote).toHaveBeenCalledTimes(2);
    });
    const [first, second] = addInvoiceNote.mock.calls;
    expect(first?.[2]).toEqual({
      kind: 'credit',
      body: { reason: 'Discount', amount: { amount: '60.00', currency: 'EUR' } },
    });
    expect(second?.[3]).toBe(first?.[3]);
  });

  it('issues a debit note with lines above zero and a reason', async () => {
    const addInvoiceNote = vi.fn(() => Promise.resolve(paid));
    billing([paid], { addInvoiceNote });
    await waitFor(() => dom.getByTestId('debit-toggle-p1'));
    click('debit-toggle-p1');
    type('debit-reason-p1', 'Extra work');
    click('debit-save-p1');
    click('debit-confirm-p1');
    expect(addInvoiceNote).not.toHaveBeenCalled();
    type('debit-p1-description', 'Advice');
    type('debit-p1-price', '10');
    click('debit-p1-add');
    expect(text('debit-total-p1')).toContain('12.00 EUR');
    click('debit-save-p1');
    click('debit-confirm-p1');
    await waitFor(() => {
      expect(addInvoiceNote).toHaveBeenCalledWith(
        'p1',
        paid.version,
        {
          kind: 'debit',
          body: {
            reason: 'Extra work',
            lines: [
              {
                description: 'Advice',
                quantity: '1',
                unitPrice: '10.00',
                vatRate: '20',
              },
            ],
          },
        },
        expect.any(String),
      );
    });
  });
});

describe("the firm's details for invoices (V50)", () => {
  const path = '/api/firm/v1/billing-settings';

  it('a partner states them and they are saved as typed', async () => {
    const calls = fakeBff({ [`GET ${path}`]: { vatRegistered: true }, [`PUT ${path}`]: {} });
    renderFirmOverBff(<BillingSettingsCard />, fakeApi(), me({ permissions: ['firm.manage'] }));
    await waitFor(() => dom.getByTestId('issuer-settings'));
    type('issuer-name', 'Example Firm Ltd');
    type('issuer-address', '1 Example Street');
    type('issuer-identificationNumber', '000000000');
    type('issuer-vatNumber', 'bg 000000000');
    click('issuer-save');
    await waitFor(() => dom.getByTestId('issuer-saved'));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      issuer: {
        name: 'Example Firm Ltd',
        address: '1 Example Street',
        identificationNumber: '000000000',
        vatNumber: 'BG000000000',
      },
      vatRegistered: true,
      noVatReason: '',
    });
  });

  it('a member who does not manage the firm has no form for them', async () => {
    fakeBff({ [`GET ${path}`]: {} });
    renderFirmOverBff(<BillingSettingsCard />, fakeApi(), me({ permissions: ['invoice.read'] }));
    await waitFor(() => dom.getByTestId('billing-settings'));
    expect(dom.queryByTestId('issuer-settings')).toBeNull();
  });
});
