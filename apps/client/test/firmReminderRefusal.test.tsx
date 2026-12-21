// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { BillingScreen } from '../src/features/firm/components/BillingScreen';
import { reminderRefusal } from '../src/features/firm/model/billing';
import { copy } from '../src/i18n/copy';
import { formatDateTime } from '../src/i18n/dates';
import { fakeApi, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const status = { key: 'issued', label: 'issued', tone: 'info' as const };
const client = record({ id: 'c1', data: { name: 'Client One' }, status });
const invoice = record({
  id: 'v1',
  data: {
    number: '0000000012',
    clientId: 'c1',
    period: '2026-11',
    total: { amount: '120.00', currency: 'EUR' },
    paid: { amount: '20.00', currency: 'EUR' },
    dueDate: '2020-01-01',
    lines: [{}],
  },
  status,
});

const AT = '2026-12-22T09:30:00Z';
const refused = (details: Record<string, unknown>) => {
  const error = new ApiError(429, 'reminder_rate_limited');
  error.details = details;
  return error;
};

/** A billing list with one issued invoice; `remindInvoice` answers as given. */
function screen(remindInvoice: FirmApi['remindInvoice']) {
  const byType: Record<string, unknown[]> = { invoices: [invoice], clients: [client] };
  const list = vi.fn((kind: string) =>
    Promise.resolve({ items: byType[kind] ?? [], nextCursor: null }),
  );
  renderFirm(
    <BillingScreen onOpen={vi.fn()} />,
    fakeApi({ list: list as unknown as FirmApi['list'], remindInvoice }),
  );
}

const press = async () => {
  await waitFor(() => dom.getByTestId('remind-v1'));
  fireEvent.click(dom.getByTestId('remind-v1'));
};

describe('a refused invoice reminder (rate limit)', () => {
  it('reads the refusal and falls back to the generic sentence for a missing or unreadable time', () => {
    expect(reminderRefusal(refused({ nextAllowedAt: AT, reason: 'interval' }))).toEqual({
      key: 'firm.bill.remindInterval',
      at: AT,
    });
    expect(reminderRefusal(refused({ nextAllowedAt: AT, reason: 'cap' }))?.key).toBe(
      'firm.bill.remindCap',
    );
    expect(reminderRefusal(refused({ reason: 'cap' }))).toEqual({
      key: 'firm.bill.remindLater',
      at: undefined,
    });
    expect(reminderRefusal(refused({ nextAllowedAt: 'soon', reason: 'interval' }))?.key).toBe(
      'firm.bill.remindLater',
    );
    expect(reminderRefusal(refused({ nextAllowedAt: AT, reason: 'other' }))?.key).toBe(
      'firm.bill.remindLater',
    );
    expect(reminderRefusal(new ApiError(429, 'rate_limited'))).toBeNull();
    expect(reminderRefusal(new ApiError(409, 'reminder_rate_limited'))).toBeNull();
    expect(reminderRefusal(new Error('x'))).toBeNull();
  });

  it('keeps the members of the 429 answer on the error', async () => {
    const body = {
      code: 'reminder_rate_limited',
      nextAllowedAt: AT,
      retryAfterSeconds: 60,
      reason: 'cap',
    };
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 429,
          headers: { 'content-type': 'application/problem+json' },
        }),
      ),
    );
    const api = new Api({
      baseUrl: 'http://bff.test',
      fetchImpl,
    });
    const error = await api
      .request('POST', '/api/firm/v1/invoices/v1/remind')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(reminderRefusal(error)).toEqual({ key: 'firm.bill.remindCap', at: AT });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('formats the moment in Sofia time in both languages', () => {
    expect(formatDateTime(AT, 'bg')).toBe('22.12.2026 11:30');
    expect(formatDateTime(AT, 'en')).toBe('22/12/2026 11:30');
    expect(formatDateTime('soon', 'en')).toBe('');
  });

  it('has the sentences in both languages', () => {
    const at = formatDateTime(AT, 'en');
    expect(copy('en', 'firm.bill.remindInterval', { at })).toBe(
      'A reminder was already sent. The next one can go out after 22/12/2026 11:30.',
    );
    expect(copy('en', 'firm.bill.remindCap', { at })).toContain('the most reminders allowed');
    expect(copy('bg', 'firm.bill.remindInterval', { at })).toContain('22/12/2026 11:30');
    expect(copy('bg', 'firm.bill.remindCap', { at })).toContain('22/12/2026 11:30');
  });

  it('shows the refusal near the invoice, with no notice, and clears it when a reminder goes out', async () => {
    const remindInvoice = vi
      .fn()
      .mockRejectedValueOnce(refused({ nextAllowedAt: AT, reason: 'interval' }))
      .mockResolvedValueOnce(undefined);
    screen(remindInvoice);
    await press();
    await waitFor(() => dom.getByTestId('remind-limited-v1'));
    expect(dom.getByTestId('remind-limited-v1').textContent).toBe(
      copy('bg', 'firm.bill.remindInterval', { at: formatDateTime(AT, 'bg') }),
    );
    expect(dom.queryByTestId('invoices-notice')).toBeNull();
    await waitFor(() => {
      expect(dom.getByTestId('remind-v1').hasAttribute('disabled')).toBe(false);
    });
    fireEvent.click(dom.getByTestId('remind-v1'));
    await waitFor(() => {
      expect(dom.queryByTestId('remind-limited-v1')).toBeNull();
    });
  });

  it('shows the generic sentence when the answer has no time', async () => {
    const remindInvoice = vi.fn().mockRejectedValue(refused({ reason: 'cap' }));
    screen(remindInvoice);
    await press();
    await waitFor(() => dom.getByTestId('remind-limited-v1'));
    expect(dom.getByTestId('remind-limited-v1').textContent).toBe(
      copy('bg', 'firm.bill.remindLater'),
    );
  });

  it('keeps the screen notice for any other failure', async () => {
    screen(vi.fn().mockRejectedValue(new ApiError(403, 'permission_missing')));
    await press();
    await waitFor(() => {
      expect(remindedNotice()).not.toBeNull();
    });
    expect(dom.queryByTestId('remind-limited-v1')).toBeNull();
  });
});

const remindedNotice = () => dom.queryByTestId('invoices-notice');
