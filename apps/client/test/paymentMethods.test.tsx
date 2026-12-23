// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AppState } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { BillingSettingsView } from '../src/features/firm/components/BillingSettingsCard';
import {
  type MethodKind,
  type PaymentMethodsApi,
  PaymentMethodsApiContext,
  type SavedMethod,
} from '../src/features/portal/api/paymentMethodsApi';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { InvoiceScreen } from '../src/features/portal/components/InvoicesScreen';
import {
  attemptNote,
  cardOf,
  kindsToAdd,
  methodRow,
  paymentOnItsWay,
  withAnswer,
} from '../src/features/portal/model/paymentMethods';
import { openCheckout } from '../src/features/portal/model/open';
import type { RelayedAttempt } from '../src/features/portal/model/relayedAttempt';
import { copy } from '../src/i18n/copy';
import { Providers } from '../src/providers';
import { renderDom } from './dom';
import {
  CLIENT_A,
  CLIENT_B,
  entity,
  envelope,
  fakePortalApi,
  renderPortal,
} from './portalFixtures';

vi.mock('expo-router', () => ({
  useNavigation: () => ({ setParams: vi.fn() }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));
vi.mock('../src/features/portal/model/open', () => ({ openCheckout: vi.fn(async () => true) }));

beforeEach(() => vi.mocked(openCheckout).mockClear());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
const offer = (...kinds: MethodKind[]) => kinds;
const never = () => vi.fn(() => Promise.reject(new ApiError(404, 'not_found')));

const card: SavedMethod = {
  id: '00000000-0000-4000-8000-0000000000a1',
  clientId: CLIENT_A,
  kind: 'card',
  status: 'active',
  brand: 'visa',
  last4: '4242',
  expMonth: 3,
  expYear: 2029,
  createdAt: '2026-12-01T10:00:00Z',
};
const mandate: SavedMethod = {
  id: '00000000-0000-4000-8000-0000000000a2',
  clientId: CLIENT_A,
  kind: 'direct_debit',
  status: 'active',
  last4: '0001',
  mandateReference: 'MANDATE-0001',
  createdAt: '2026-12-01T10:00:00Z',
};
const attempt = (over: Partial<RelayedAttempt>): RelayedAttempt => ({
  id: '00000000-0000-4000-8000-0000000000b1',
  invoiceId: 'inv',
  paymentMethodId: card.id,
  kind: 'charge',
  status: 'pending',
  amount: { amount: '240.00', currency: 'EUR' },
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  ...over,
});

function fakeMethodsApi(over: Partial<PaymentMethodsApi> = {}): PaymentMethodsApi {
  return {
    list: never(),
    save: never(),
    remove: never(),
    charge: never(),
    attempts: ok({ items: [] }),
    ...over,
  };
}

const withMethods = (methods: PaymentMethodsApi, ui: ReactElement) => (
  <PaymentMethodsApiContext.Provider value={methods}>{ui}</PaymentMethodsApiContext.Provider>
);

describe('saved methods model (AF40)', () => {
  it('reads a card and a mandate as display hints only, and offers only kinds the group has none of', () => {
    expect(methodRow(card)).toMatchObject({
      titleKey: 'portal.methods.card',
      values: { brand: 'Visa', last4: '4242' },
      expiry: '03/2029',
    });
    expect(methodRow(mandate)).toMatchObject({
      titleKey: 'portal.methods.mandate',
      values: { last4: '0001', reference: 'MANDATE-0001' },
    });
    expect(cardOf([mandate, card], CLIENT_A)).toBe(card);
    expect(cardOf([card], CLIENT_B)).toBeUndefined();
    expect(cardOf([{ ...card, status: 'pending' }], CLIENT_A)).toBeUndefined();
    expect(kindsToAdd(['card', 'direct_debit'], [card], CLIENT_A)).toEqual(['direct_debit']);
    expect(kindsToAdd(['card'], [card], CLIENT_B)).toEqual(['card']);
  });

  it('says how the latest attempt went; a cancelled one says nothing', () => {
    expect(attemptNote([], 'en')).toBeNull();
    expect(attemptNote([attempt({ status: 'cancelled' })], 'en')).toBeNull();
    expect(attemptNote([attempt({ status: 'pending' })], 'en')?.key).toBe('portal.attempt.pending');
    const scheduled = attemptNote(
      [attempt({ status: 'scheduled', kind: 'collection', collectOn: '2027-01-15' })],
      'en',
    );
    expect(scheduled?.key).toBe('portal.attempt.scheduled');
    expect(scheduled?.values.date).not.toBe('');
    const failed = attemptNote(
      [attempt({ status: 'failed', failureReason: 'insufficient_funds' })],
      'bg',
    );
    expect(failed).toMatchObject({
      key: 'portal.attempt.failed.insufficient_funds',
      tone: 'error',
    });
    expect(attemptNote([attempt({ status: 'failed' })], 'en')?.key).toBe(
      'portal.attempt.failed.other',
    );
    expect(paymentOnItsWay([attempt({ status: 'scheduled' })])).toBe(true);
    expect(paymentOnItsWay([attempt({ status: 'failed' })])).toBe(false);
  });
});

describe('Account: saved payment methods (AF40)', () => {
  const account = ok({ displayName: 'Sample Contact', firmName: 'Sample Firm' });
  const entities = [entity('Sample Trade EOOD')];

  it('lists the group methods, saves a new kind on the provider page and removes one', async () => {
    const save = ok({
      method: { ...card, status: 'pending' as const },
      setupUrl: 'https://pay.example.test/s/1',
    });
    const remove = ok(undefined);
    const list = ok({ items: [card], offered: offer('card', 'direct_debit') });
    const methods = fakeMethodsApi({ list, save, remove });
    renderPortal(withMethods(methods, <AccountScreen />), fakePortalApi({ account }), entities);
    await waitFor(() => dom.getByTestId('payment-methods'));
    expect(text(`method-${card.id}`)).toContain('4242');
    expect(dom.queryByTestId('method-add-card')).toBeNull();
    click('method-add-direct_debit');
    await waitFor(() => expect(openCheckout).toHaveBeenCalledWith('https://pay.example.test/s/1'));
    expect(save).toHaveBeenCalledWith(CLIENT_A, 'direct_debit');
    click(`method-remove-${card.id}`);
    click(`confirm-method-remove-${card.id}-yes`);
    await waitFor(() => expect(remove).toHaveBeenCalledWith(card.id));
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

  it('shows nothing when the firm offers no saved methods (404), and says so when saving fails', async () => {
    const { unmount } = renderPortal(
      withMethods(fakeMethodsApi(), <AccountScreen />),
      fakePortalApi({ account }),
      entities,
    );
    await waitFor(() => dom.getByTestId('account'));
    expect(dom.queryByTestId('payment-methods')).toBeNull();
    unmount();
    const methods = fakeMethodsApi({
      list: ok({ items: [], offered: offer('card') }),
      save: vi.fn().mockRejectedValue(new ApiError(503, 'provider_unavailable')),
    });
    renderPortal(withMethods(methods, <AccountScreen />), fakePortalApi({ account }), entities);
    await waitFor(() => dom.getByTestId('payment-methods-empty'));
    click('method-add-card');
    await waitFor(() => dom.getByTestId('payment-methods-problem'));
    expect(openCheckout).not.toHaveBeenCalled();
  });
});

describe('Invoice: pay with the saved card (AF40)', () => {
  const issued = envelope('invoice', {
    number: '0000000007',
    clientId: CLIENT_A,
    total: { amount: '240.00', currency: 'EUR' },
  });

  it('charges the saved card with one idempotency key and shows the pending attempt', async () => {
    const charge = ok(attempt({ invoiceId: issued.id }));
    const attempts = vi
      .fn()
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValue({ items: [attempt({ invoiceId: issued.id })] });
    const methods = fakeMethodsApi({
      list: ok({ items: [card], offered: offer('card') }),
      charge,
      attempts,
    });
    renderPortal(
      withMethods(methods, <InvoiceScreen id={issued.id} />),
      fakePortalApi({ invoice: ok(issued) }),
    );
    await waitFor(() => dom.getByTestId('pay-saved'));
    expect(text('pay-saved')).toContain('4242');
    click('pay-saved');
    await waitFor(() => dom.getByTestId('attempt-note'));
    expect(charge).toHaveBeenCalledWith(
      issued.id,
      card.id,
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(dom.queryByTestId('pay-saved')).toBeNull();
  });

  it('a refused charge says so and keeps the button; a failed collection shows its reason', async () => {
    const methods = fakeMethodsApi({
      list: ok({ items: [card], offered: offer('card') }),
      charge: vi.fn().mockRejectedValue(new ApiError(409, 'payment_in_progress')),
      attempts: ok({ items: [attempt({ status: 'failed', failureReason: 'card_declined' })] }),
    });
    renderPortal(
      withMethods(methods, <InvoiceScreen id={issued.id} />),
      fakePortalApi({ invoice: ok(issued) }),
    );
    await waitFor(() => dom.getByTestId('attempt-note'));
    click('pay-saved');
    await waitFor(() => dom.getByTestId('charge-failed'));
    expect(dom.getByTestId('pay-saved')).toBeTruthy();
  });

  it('without a saved card or the feature there is only the usual Pay', async () => {
    renderPortal(
      withMethods(fakeMethodsApi(), <InvoiceScreen id={issued.id} />),
      fakePortalApi({ invoice: ok(issued) }),
    );
    await waitFor(() => dom.getByTestId('pay'));
    expect(dom.queryByTestId('saved-payment')).toBeNull();
  });
});

function showInvoice(methods: PaymentMethodsApi, invoice: ReturnType<typeof envelope>) {
  return renderPortal(
    withMethods(methods, <InvoiceScreen id={invoice.id} />),
    fakePortalApi({ invoice: ok(invoice) }),
  );
}

const withCard = (over: Partial<PaymentMethodsApi>) =>
  fakeMethodsApi({ list: ok({ items: [card], offered: offer('card') }), ...over });

describe('Payment attempts and the customer step (OP14)', () => {
  const issued = envelope('invoice', {
    number: '0000000008',
    clientId: CLIENT_A,
    total: { amount: '240.00', currency: 'EUR' },
  });
  const bank = 'https://bank.example.test/step/1';

  it('reads every state of the newest attempt; an unknown reason reads as the generic text', () => {
    const open = attemptNote([attempt({ status: 'requires_action', actionUrl: bank })], 'en');
    expect(open).toMatchObject({ key: 'portal.attempt.requiresAction', actionUrl: bank });
    const later = attemptNote([attempt({ status: 'requires_action' })], 'en');
    expect(later?.key).toBe('portal.attempt.requiresActionLater');
    expect(later?.actionUrl).toBeUndefined();
    const auth = attemptNote(
      [attempt({ status: 'failed', failureReason: 'authentication_failed' })],
      'bg',
    );
    expect(auth?.key).toBe('portal.attempt.failed.authentication_failed');
    const odd = attemptNote(
      [{ ...attempt({ status: 'failed' }), failureReason: 'brand_new' as never }],
      'en',
    );
    expect(odd?.key).toBe('portal.attempt.failed.other');
    expect(paymentOnItsWay([attempt({ status: 'requires_action' })])).toBe(true);
  });

  it('puts the charge answer before a list that does not hold it yet, and never over a newer one', () => {
    const old = attempt({ id: 'old', createdAt: '2026-12-01T10:00:00Z' });
    const fresh = attempt({ id: 'new', createdAt: '2026-12-02T10:00:00Z' });
    expect(withAnswer([old], fresh)).toEqual([fresh, old]);
    expect(withAnswer([fresh], old)).toEqual([fresh]);
    expect(withAnswer([fresh], fresh)).toEqual([fresh]);
    expect(withAnswer([old], null)).toEqual([old]);
  });

  it('shows a decline at once, with the text of its reason', async () => {
    const declined = attempt({
      id: 'd1',
      status: 'failed',
      failureReason: 'card_declined',
      createdAt: '2026-12-03T10:00:00Z',
    });
    const charge = ok(declined);
    showInvoice(withCard({ charge, attempts: ok({ items: [] }) }), issued);
    await waitFor(() => dom.getByTestId('pay-saved'));
    click('pay-saved');
    await waitFor(() =>
      expect(text('attempt-note')).toContain(
        copy('bg', 'portal.attempt.failed.card_declined').slice(0, 20),
      ),
    );
    expect(dom.queryByTestId('pay-action')).toBeNull();
    expect(dom.getByTestId('pay-saved')).toBeTruthy();
  });

  it('opens the bank step from the button and hides Pay while it is open', async () => {
    const waiting = attempt({ status: 'requires_action', actionUrl: bank });
    const attempts = ok({ items: [waiting] });
    showInvoice(withCard({ attempts }), issued);
    await waitFor(() => dom.getByTestId('pay-action'));
    expect(text('attempt-note')).toContain('още една стъпка');
    expect(dom.queryByTestId('pay-saved')).toBeNull();
    click('pay-action');
    expect(openCheckout).toHaveBeenCalledWith(bank);
  });

  it('without an address it says to try later and has no button', async () => {
    showInvoice(
      withCard({ attempts: ok({ items: [attempt({ status: 'requires_action' })] }) }),
      issued,
    );
    await waitFor(() => dom.getByTestId('attempt-note'));
    expect(text('attempt-note')).toContain('Опитай пак по-късно');
    expect(dom.queryByTestId('pay-action')).toBeNull();
    expect(dom.queryByTestId('pay-saved')).toBeNull();
  });

  it('a 409 payment_in_progress says so, asks again and starts no second charge', async () => {
    const charge = vi.fn().mockRejectedValue(new ApiError(409, 'payment_in_progress'));
    const attempts = vi
      .fn()
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValue({ items: [attempt({ status: 'requires_action' })] });
    showInvoice(withCard({ charge, attempts }), issued);
    await waitFor(() => dom.getByTestId('pay-saved'));
    click('pay-saved');
    await waitFor(() =>
      expect(text('charge-failed')).toContain(copy('bg', 'portal.methods.inProgress')),
    );
    await waitFor(() => expect(dom.queryByTestId('pay-saved')).toBeNull());
    expect(charge).toHaveBeenCalledTimes(1);
  });

  it('asks the attempts again when the app comes back to the front while a payment is open', async () => {
    const handlers: ((state: string) => void)[] = [];
    const spy = vi.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      handler: (state: string) => void,
    ) => {
      handlers.push(handler);
      return { remove: vi.fn() };
    }) as never);
    const attempts = ok({ items: [attempt({ status: 'requires_action', actionUrl: bank })] });
    showInvoice(withCard({ attempts }), issued);
    await waitFor(() => dom.getByTestId('pay-action'));
    const before = attempts.mock.calls.length;
    handlers.forEach((handler) => handler('background'));
    handlers.forEach((handler) => handler('active'));
    await waitFor(() => expect(attempts.mock.calls.length).toBe(before + 1));
    spy.mockRestore();
  });
});

describe('Firm billing settings (AF40)', () => {
  it('turns the pause on overdue clients on and picks the days', () => {
    const onChange = vi.fn();
    const { rerender } = renderDom(
      <BillingSettingsView
        settings={{ pauseOnOverdue: false, overdueDays: 0 }}
        saving={false}
        problem={null}
        onChange={onChange}
      />,
    );
    expect(dom.queryByTestId('overdue-days-7')).toBeNull();
    click('pause-on-overdue-on');
    expect(onChange).toHaveBeenCalledWith({ pauseOnOverdue: true });
    rerender(
      <Providers>
        <BillingSettingsView
          settings={{ pauseOnOverdue: true, overdueDays: 0 }}
          saving={false}
          problem="forbidden"
          onChange={onChange}
        />
      </Providers>,
    );
    click('overdue-days-14');
    expect(onChange).toHaveBeenLastCalledWith({ overdueDays: 14 });
    expect(dom.getByTestId('billing-settings-problem')).toBeTruthy();
  });
});
