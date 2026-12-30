// @vitest-environment jsdom
// V14: "Paid plans" on the account screen, the withdrawal function and the purchase consent.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  NO_CONSENT,
  PLAN_TEXT_VERSIONS,
  PurchaseConsent,
  purchaseBody,
} from '../src/features/plans';
import { isCheckoutUrl } from '../src/features/plans/api/openCheckout';
import type { PlanPurchase } from '../src/features/plans/model/plans';
import {
  consentIsComplete,
  isPaymentDue,
  paymentReturnOf,
  lastWithdrawalDay,
  nameProblem,
  sofiaDay,
  withdrawalBody,
  withdrawalErrorKey,
} from '../src/features/plans/model/plans';
import { messages } from '../src/i18n/messages';
import { planMessages } from '../src/i18n/planMessages';
import { renderDom } from './dom';
import type * as OpenCheckout from '../src/features/plans/api/openCheckout';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
const routeParams = vi.hoisted((): { value: Record<string, string> } => ({ value: {} }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => routeParams.value,
}));
const opened = vi.hoisted(() => [] as string[]);
vi.mock('../src/features/plans/api/openCheckout', async (actual) => {
  const real = await actual<typeof OpenCheckout>();
  return {
    ...real,
    openCheckout: (url: string) => {
      if (!real.isCheckoutUrl(url)) return Promise.resolve(false);
      opened.push(url);
      return Promise.resolve(true);
    },
  };
});

type Reply = { status: number; body?: unknown } | 'network';
interface Call {
  method: string;
  path: string;
  csrf: string | null;
  body: unknown;
}

const LIST = '/api/v1/plan-purchases';
const EMAIL = 'person@example.test';
const NAME = 'Проба Примерна';
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const WITHDRAW = `${LIST}/${ID}/withdrawal`;
const active = {
  id: ID,
  planKey: 'plus',
  price: { amount: '60.00', currency: 'EUR' },
  status: 'active',
  concludedAt: '2026-12-20T09:00:00Z',
  withdrawalEndsAt: '2027-01-03T22:00:00Z',
  serviceStartsAt: '2027-01-03T22:00:00Z',
  canWithdraw: true,
};
const withdrawn = {
  ...active,
  status: 'withdrawn',
  canWithdraw: false,
  withdrawal: {
    statementVersion: '2026-12',
    receivedAt: '2026-12-21T10:00:00Z',
    refund: { amount: '9007199254740993.10', currency: 'EUR' },
  },
};

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  opened.length = 0;
  routeParams.value = {};
  setFlagOverride('billing.withdrawal', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/email': { status: 200, body: { email: EMAIL } },
    [`GET ${LIST}`]: { status: 200, body: { items: [active] } },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, csrf: headers['x-csrf-token'] ?? null, body });
    const r = replies[`${method} ${path}`] ?? { status: 404, body: { code: 'not_found' } };
    if (r === 'network') return Promise.reject(new TypeError('failed to fetch'));
    return Promise.resolve(
      new Response(r.body === undefined ? null : JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});

afterEach(() => {
  setFlagOverride('billing.withdrawal', undefined);
  vi.unstubAllGlobals();
});

const bg = planMessages.bg;
/** A fixture as the BFF type (the fixtures' currency is a plain string). */
const as = (p: object) => p as PlanPurchase;
const text = (id: string) => screen.getByTestId(id).textContent;
const typeName = (value: string) => {
  fireEvent.change(screen.getByTestId('plan-withdrawal-name'), { target: { value } });
};
const shown = (id: string) =>
  waitFor(() => {
    expect(screen.getByTestId(id)).toBeTruthy();
  });
const gone = (id: string) =>
  waitFor(() => {
    expect(screen.queryByTestId(id)).toBeNull();
  });
const open = async () => {
  renderDom(<AccountScreen />);
  await shown('plans-section');
};
/** Opens the account screen and presses "Withdraw from the contract here". */
async function ask() {
  await open();
  fireEvent.click(await screen.findByText(bg['plans.withdraw.open']));
}
const posts = () => calls.filter((c) => c.method === 'POST');

describe('Paid plans on the account screen', () => {
  it('lists a purchase with its plan, contract date, last day to withdraw and status', async () => {
    await open();
    await shown(`plan-${ID}`);
    expect(text('plan-concluded')).toBe('Договор от 20.12.2026');
    // the period ends at 2027-01-03T22:00Z = 4 January 00:00 in Sofia: the last day is the 3rd
    expect(text('plan-last-day')).toBe('Последен ден за отказ: 03.01.2027');
    expect(text('plan-status')).toBe('Състояние: Действа');
    expect(screen.getByText('План „plus“')).toBeTruthy();
  });

  it('shows nothing and asks for nothing while the flag is off', async () => {
    setFlagOverride('billing.withdrawal', false);
    renderDom(<AccountScreen />);
    await shown('account-title');
    expect(screen.queryByTestId('plans-section')).toBeNull();
    expect(calls.some((c) => c.path === LIST)).toBe(false);
  });

  it('hides the section when the BFF answers 404 or 403', async () => {
    for (const status of [404, 403]) {
      replies[`GET ${LIST}`] = { status, body: { code: 'not_found' } };
      renderDom(<AccountScreen />);
      await waitFor(() => {
        expect(calls.some((c) => c.path === LIST)).toBe(true);
      });
      await gone('plans-section');
      calls = [];
    }
  });

  it('says so when the plans cannot be loaded and tries again', async () => {
    replies[`GET ${LIST}`] = 'network';
    renderDom(<AccountScreen />);
    await shown('plans-load-error');
    expect(text('plans-load-error')).toBe(bg['plans.loadFailed']);
    replies[`GET ${LIST}`] = { status: 200, body: { items: [] } };
    fireEvent.click(screen.getByTestId('plans-retry'));
    await shown('plans-none');
  });

  it('offers no withdrawal after the period, and says when it ended', async () => {
    replies[`GET ${LIST}`] = {
      status: 200,
      body: { items: [{ ...active, canWithdraw: false }] },
    };
    await open();
    await shown('plan-period-over');
    expect(text('plan-period-over')).toBe('Срокът за отказ изтече на 03.01.2027');
    expect(screen.queryByText(bg['plans.withdraw.open'])).toBeNull();
  });

  it('shows the withdrawal date and the refund of a withdrawn purchase, the refund never as a number', async () => {
    replies[`GET ${LIST}`] = { status: 200, body: { items: [withdrawn] } };
    await open();
    await shown('plan-withdrawn-on');
    expect(text('plan-withdrawn-on')).toBe('Отказът е получен на 21.12.2026, 12:00');
    expect(text('plan-refund')).toBe('Сума за връщане: 9 007 199 254 740 993,10 €');
    expect(screen.queryByText(bg['plans.withdraw.open'])).toBeNull();
  });
});

describe('the withdrawal function', () => {
  it('is a clearly labelled button whose name is its visible text', async () => {
    await open();
    const button = await screen.findByRole('button', { name: bg['plans.withdraw.open'] });
    expect(button.textContent).toBe(bg['plans.withdraw.open']);
    expect(bg['plans.withdraw.open']).toBe('Откажете се от договора тук');
  });

  it('opens a confirmation whose statement names the person, the contract and the address, and sends nothing yet', async () => {
    await ask();
    await waitFor(() => {
      expect(text('plan-withdrawal-statement')).toContain(EMAIL);
    });
    typeName(NAME);
    expect(text('plan-withdrawal-statement')).toBe(
      `Аз, ${NAME}, уведомявам, че се отказвам от договора си за платения план „plus“, сключен на 20.12.2026. Искам потвърждението да бъде изпратено на ${EMAIL}.`,
    );
    expect(screen.getByRole('button', { name: bg['plans.confirm.yes'] })).toBeTruthy();
    expect(screen.queryByTestId('plan-withdrawal-prorata')).toBeNull();
    fireEvent.click(screen.getByTestId('plan-withdrawal-no'));
    expect(screen.queryByTestId('plan-withdrawal-confirm')).toBeNull();
    expect(posts()).toEqual([]);
  });

  it('tells a person who asked for an early start what a withdrawal costs', async () => {
    replies[`GET ${LIST}`] = {
      status: 200,
      body: {
        items: [
          {
            ...active,
            serviceStartsAt: active.concludedAt,
            earlyStart: {
              requestVersion: '2026-12',
              requestedAt: active.concludedAt,
              acknowledgementVersion: '2026-12',
              acknowledgedAt: active.concludedAt,
            },
          },
        ],
      },
    };
    await ask();
    expect(text('plan-withdrawal-prorata')).toBe(bg['plans.confirm.proRata']);
  });

  it('posts the statement version and the name once with the CSRF token, then shows the receipt and the refund', async () => {
    replies[`POST ${WITHDRAW}`] = { status: 200, body: withdrawn };
    await ask();
    typeName(`  Проба   Примерна `);
    replies[`GET ${LIST}`] = { status: 200, body: { items: [withdrawn] } };
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    await shown('plan-received');
    expect(posts()).toEqual([
      {
        method: 'POST',
        path: WITHDRAW,
        csrf: 'csrf-1',
        body: { statementVersion: PLAN_TEXT_VERSIONS.statement, consumerName: NAME },
      },
    ]);
    const received = within(screen.getByTestId('plan-received'));
    expect(received.getByText(bg['plans.received.title'])).toBeTruthy();
    expect(received.getByText('Получихме изявлението ти на 21.12.2026, 12:00.')).toBeTruthy();
    expect(received.getByText(bg['plans.received.mail'])).toBeTruthy();
    expect(received.getByText(/9 007 199 254 740 993,10 €/)).toBeTruthy();
    await waitFor(() => {
      expect(text('plan-status')).toBe('Състояние: Отказан');
    });
    expect(screen.queryByText(bg['plans.withdraw.open'])).toBeNull();
  });

  it('says at the control that the period is over (409) and reads the list again', async () => {
    replies[`POST ${WITHDRAW}`] = { status: 409, body: { code: 'withdrawal_period_over' } };
    await ask();
    typeName(NAME);
    replies[`GET ${LIST}`] = { status: 200, body: { items: [{ ...active, canWithdraw: false }] } };
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    await shown('plan-withdraw-error');
    expect(text('plan-withdraw-error')).toBe(bg['plans.error.periodOver']);
    await shown('plan-period-over');
    expect(screen.queryByTestId('plan-received')).toBeNull();
  });

  it('says at the control that there is no connection, and lets the person try again', async () => {
    replies[`POST ${WITHDRAW}`] = 'network';
    await ask();
    typeName(NAME);
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    await shown('plan-withdraw-error');
    expect(text('plan-withdraw-error')).toBe(messages.bg['error.network']);
    expect(screen.getByText(bg['plans.withdraw.open'])).toBeTruthy();
  });
});

describe('the name and the address in the statement (ЗЗП чл. 52а, ал. 3)', () => {
  it('asks for the name before it sends anything, and for letters only', async () => {
    replies[`POST ${WITHDRAW}`] = { status: 200, body: withdrawn };
    await ask();
    expect(screen.queryByTestId('field-error')).toBeNull();
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    expect(text('field-error')).toBe(bg['plans.confirm.nameMissing']);
    typeName('Проба 100');
    expect(text('field-error')).toBe(bg['plans.confirm.nameInvalid']);
    expect(posts()).toEqual([]);
    typeName(NAME);
    expect(screen.queryByTestId('field-error')).toBeNull();
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    await shown('plan-received');
    expect(posts()).toHaveLength(1);
  });

  it('can be sent when the address cannot be read: the statement then says "the address of my account"', async () => {
    replies['GET /api/v1/account/email'] = 'network';
    replies[`POST ${WITHDRAW}`] = { status: 200, body: withdrawn };
    await ask();
    typeName(NAME);
    expect(text('plan-withdrawal-statement')).toContain(bg['plans.confirm.accountEmail']);
    fireEvent.click(screen.getByTestId('plan-withdrawal-yes'));
    await shown('plan-received');
  });
});

/** The consent with its state, reporting the body the purchase would send. */
function Host({ onBody }: Readonly<{ onBody: (body: ReturnType<typeof purchaseBody>) => void }>) {
  const [value, setValue] = useState(NO_CONSENT);
  onBody(purchaseBody('plus', value));
  return <PurchaseConsent value={value} onChange={setValue} />;
}

describe('the purchase consent', () => {
  it('starts with both boxes unticked and the labels as accessible names', () => {
    renderDom(<Host onBody={() => undefined} />);
    for (const key of ['plans.consent.request', 'plans.consent.acknowledgement'] as const) {
      const box = screen.getByRole('checkbox', { name: bg[key] });
      expect(box.getAttribute('aria-checked')).toBe('false');
      expect(box.textContent).toContain(bg[key]);
    }
    expect(screen.queryByTestId('consent-mixed')).toBeNull();
  });

  it('asks for the other box while only one is ticked, and builds the body for both or neither', () => {
    let body: ReturnType<typeof purchaseBody> = null;
    renderDom(
      <Host
        onBody={(b) => {
          body = b;
        }}
      />,
    );
    expect(body).toEqual({ planKey: 'plus' });
    fireEvent.click(screen.getByTestId('consent-request'));
    expect(body).toBeNull();
    expect(text('consent-mixed')).toBe(bg['plans.consent.mixed']);
    fireEvent.click(screen.getByTestId('consent-acknowledgement'));
    expect(screen.queryByTestId('consent-mixed')).toBeNull();
    expect(body).toEqual({
      planKey: 'plus',
      expressRequest: { textVersion: PLAN_TEXT_VERSIONS.request },
      withdrawalAcknowledgement: { textVersion: PLAN_TEXT_VERSIONS.acknowledgement },
    });
    fireEvent.click(screen.getByTestId('consent-request'));
    fireEvent.click(screen.getByTestId('consent-acknowledgement'));
    expect(body).toEqual({ planKey: 'plus' });
  });
});

describe('plan model and text', () => {
  it('counts the last day in Sofia, a second before the period ends', () => {
    expect(lastWithdrawalDay('2027-01-04T22:00:00Z')).toBe('2027-01-04');
    expect(lastWithdrawalDay('2027-07-04T21:00:00Z')).toBe('2027-07-04'); // summer time, UTC+3
    expect(sofiaDay('2026-12-31T22:30:00Z')).toBe('2027-01-01');
    expect(lastWithdrawalDay('not a date')).toBe('not a date');
  });

  it('sends the statement version and knows which half-consents are complete', () => {
    expect(withdrawalBody(' Ан  Б ')).toEqual({
      statementVersion: '2027-01',
      consumerName: 'Ан Б',
    });
    expect(nameProblem("Anne-Marie O'Sample Jr.")).toBeUndefined();
    expect(nameProblem('а'.repeat(121))).toBe('plans.confirm.nameInvalid');
    expect(consentIsComplete({ request: true, acknowledgement: false })).toBe(false);
    expect(consentIsComplete(NO_CONSENT)).toBe(true);
    expect(withdrawalErrorKey('withdrawal_period_over')).toBe('plans.error.periodOver');
    expect(withdrawalErrorKey('whatever')).toBeUndefined();
  });

  it('has the same keys in Bulgarian and English, none empty', () => {
    expect(Object.keys(planMessages.en).sort((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(planMessages.bg).sort((a, b) => a.localeCompare(b)),
    );
    for (const lang of ['bg', 'en'] as const) {
      for (const value of Object.values(planMessages[lang])) expect(value.trim()).not.toBe('');
    }
    expect(planMessages.en['plans.withdraw.open']).toBe('Withdraw from the contract here');
  });
});

describe('paying for a plan (V31)', () => {
  const PAY = `${LIST}/${ID}/checkout`;
  const CHECKOUT_URL = 'https://pay.example.test/checkout/5b9f4c6e-0a1d-4f7b-9c1e-2d3a4b5c6d7e';

  it('shows a due payment with "Pay", which opens the provider page', async () => {
    replies[`GET ${LIST}`] = {
      status: 200,
      body: { items: [{ ...active, payment: { status: 'due' } }] },
    };
    replies[`POST ${PAY}`] = {
      status: 200,
      body: { amount: active.price, checkoutUrl: CHECKOUT_URL },
    };
    await open();
    await shown('plan-payment-status');
    expect(text('plan-payment-status')).toBe(bg['plans.payment.due']);
    fireEvent.click(screen.getByTestId(`plan-pay-${ID}`));
    await waitFor(() => {
      expect(opened).toEqual([CHECKOUT_URL]);
    });
    expect(calls.find((c) => c.path === PAY)?.csrf).toBe('csrf-1');
  });

  it('shows the day a paid plan was paid and no "Pay"; a purchase with no payment taken shows neither', async () => {
    replies[`GET ${LIST}`] = {
      status: 200,
      body: { items: [{ ...active, payment: { status: 'paid', paidAt: '2026-12-21T10:00:00Z' } }] },
    };
    await open();
    await shown('plan-payment-status');
    expect(text('plan-payment-status')).toBe('Платено на 21.12.2026');
    expect(screen.queryByTestId(`plan-pay-${ID}`)).toBeNull();
    screen.getByTestId('plans-section').ownerDocument.body.innerHTML = '';
    replies[`GET ${LIST}`] = { status: 200, body: { items: [active] } };
    await open();
    await shown(`plan-${ID}`);
    expect(screen.queryByTestId('plan-payment-status')).toBeNull();
  });

  it('names the way back from the provider once, reads the list again and clears the query', async () => {
    routeParams.value = { payment: 'paid' };
    await open();
    await shown('plan-payment-return');
    expect(text('plan-payment-return')).toBe(bg['plans.payment.returnPaid']);
    expect(router.setParams).toHaveBeenCalledWith({ payment: undefined });
    await waitFor(() => {
      expect(
        calls.filter((c) => c.method === 'GET' && c.path === LIST).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it('reads the provider return and checks the address and the state it opens', () => {
    expect(paymentReturnOf('paid')).toBe('paid');
    expect(paymentReturnOf(['cancelled'])).toBe('cancelled');
    expect(paymentReturnOf('maybe')).toBeUndefined();
    expect(paymentReturnOf(undefined)).toBeUndefined();
    expect(isCheckoutUrl(CHECKOUT_URL)).toBe(true);
    expect(isCheckoutUrl('http://localhost:8096/v1/sandbox/checkout/x')).toBe(true);
    expect(isCheckoutUrl('http://pay.example.test/x')).toBe(false);
    expect(isCheckoutUrl('javascript:alert(1)')).toBe(false);
    expect(isCheckoutUrl('not a url')).toBe(false);
    expect(isPaymentDue(as({ ...active, payment: { status: 'due' } }))).toBe(true);
    expect(isPaymentDue(as({ ...withdrawn, payment: { status: 'due' } }))).toBe(false);
    expect(isPaymentDue(as(active))).toBe(false);
  });
});
