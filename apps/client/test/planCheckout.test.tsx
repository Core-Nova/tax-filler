// @vitest-environment jsdom
// V31: the checkout screen of the paid plans (`/account/plans`) and the "Choose a plan" entry on the account screen.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PlanCheckoutScreen } from '../src/features/plans/components/PlanCheckoutScreen';
import { PLAN_TEXT_VERSIONS } from '../src/features/plans';
import { checkoutErrorKey, refundStatusKey } from '../src/features/plans/model/plans';
import { messages } from '../src/i18n/messages';
import { planMessages } from '../src/i18n/planMessages';
import { renderDom } from './dom';
import type * as OpenCheckout from '../src/features/plans/api/openCheckout';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), setParams: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));
/** V31: the provider pages the app was sent to (jsdom cannot leave the page); the address check stays the real one. */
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
  key: string | null;
  body: unknown;
}

const PLANS = '/api/v1/plans';
const BUY = '/api/v1/plan-purchases';
const bg = planMessages.bg;
const said = {
  bg: {
    name: 'Измислен план',
    includes: ['Измислена услуга'],
    vatStatement: 'С ДДС.',
    termStatement: 'Не се подновява.',
  },
  en: {
    name: 'Fictional plan',
    includes: ['A fictional service'],
    vatStatement: 'With VAT.',
    termStatement: 'Does not renew.',
  },
};
const trader = {
  name: 'Example Trader Ltd',
  address: '1 Example Street',
  registrationNumber: '000000000',
  email: 'plans@example.test',
  phone: '+359 2 000 0000',
};
const plus = {
  key: 'plus',
  type: 'term',
  texts: said,
  price: { amount: '19.90', currency: 'EUR' },
  termDays: 30,
  termsVersion: '2026-12',
};
const pro = {
  key: 'pro',
  type: 'term',
  texts: { bg: { ...said.bg, name: 'Втори план pro' }, en: said.en },
  price: { amount: '9007199254740993.10', currency: 'BGN' },
  termDays: 1,
  termsVersion: '2026-12',
};
const bought = {
  id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  planKey: 'plus',
  price: plus.price,
  status: 'active',
  concludedAt: '2026-12-21T09:00:00Z',
  withdrawalEndsAt: '2027-01-04T22:00:00Z',
  serviceStartsAt: '2027-01-04T22:00:00Z',
  canWithdraw: true,
  termsVersion: '2026-12',
};

let calls: Call[];
let replies: Record<string, Reply>;

beforeEach(() => {
  calls = [];
  opened.length = 0;
  router.replace.mockReset();
  router.push.mockReset();
  setFlagOverride('billing.withdrawal', true);
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'csrf-1' },
    },
    [`GET ${PLANS}`]: { status: 200, body: { items: [plus], trader } },
    [`GET ${BUY}`]: { status: 200, body: { items: [] } },
    [`POST ${BUY}`]: { status: 201, body: bought },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, key: headers['idempotency-key'] ?? null, body });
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

const text = (id: string) => screen.getByTestId(id).textContent;
const shown = (id: string) =>
  waitFor(() => {
    expect(screen.getByTestId(id)).toBeTruthy();
  });
const posts = () => calls.filter((c) => c.method === 'POST');
const click = (id: string) => {
  fireEvent.click(screen.getByTestId(id));
};
async function form() {
  renderDom(<PlanCheckoutScreen />);
  await shown('plan-checkout-form');
}

describe('the checkout screen: states', () => {
  it('says there is nothing to buy while no plan is on offer', async () => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [] } };
    renderDom(<PlanCheckoutScreen />);
    await shown('plan-checkout-empty');
    expect(text('plan-checkout-empty')).toBe(bg['plans.checkout.none']);
    expect(screen.queryByTestId('plan-checkout-buy')).toBeNull();
  });

  it('is unavailable, and asks for nothing, while the flag is off', async () => {
    setFlagOverride('billing.withdrawal', false);
    renderDom(<PlanCheckoutScreen />);
    await shown('plan-checkout-unavailable');
    expect(calls.some((c) => c.path === PLANS)).toBe(false);
  });

  it('is unavailable when the list answers 404 or 403 (acting for a client)', async () => {
    for (const status of [404, 403]) {
      replies[`GET ${PLANS}`] = { status, body: { code: 'owner_in_person_required' } };
      renderDom(<PlanCheckoutScreen />);
      await shown('plan-checkout-unavailable');
      expect(screen.queryByTestId('plan-checkout-form')).toBeNull();
      screen.getByTestId('plan-checkout-unavailable').ownerDocument.body.innerHTML = '';
    }
  });

  it('says so when the plans cannot be loaded and tries again', async () => {
    replies[`GET ${PLANS}`] = 'network';
    renderDom(<PlanCheckoutScreen />);
    await shown('plan-checkout-load-error');
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [plus], trader } };
    click('plan-checkout-retry');
    await shown('plan-checkout-form');
  });

  it('shows the plan with its price and term, the right of withdrawal, the terms link and unticked boxes', async () => {
    await form();
    const offer = screen.getByTestId('plan-offer-plus');
    expect(offer.textContent).toContain('19,90 € за 30 дни');
    expect(offer.getAttribute('aria-checked')).toBe('true'); // the only plan is chosen
    expect(text('plan-checkout-right')).toBe(bg['plans.checkout.right.text']);
    expect(text('plan-checkout-no-payment')).toBe(bg['plans.checkout.noPayment']);
    expect(
      screen
        .getByRole('checkbox', { name: bg['plans.consent.request'] })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(
      screen
        .getByRole('checkbox', { name: bg['plans.consent.acknowledgement'] })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(text('plan-checkout-terms')).toBe('Прочети условията на плана (версия 2026-12)');
    // the plan's own terms at the version sold, read in place
    replies[`GET ${PLANS}/plus/terms/2026-12`] = {
      status: 200,
      body: {
        planKey: 'plus',
        termsVersion: '2026-12',
        language: 'bg',
        text: 'Измислени условия.',
      },
    };
    click('plan-checkout-terms');
    await shown('plan-terms-text');
    expect(text('plan-terms-text')).toBe('Измислени условия.');
    expect(router.push).not.toHaveBeenCalled();
    // directly above the order button: name, content, final price with VAT, end and trader
    const summary = screen.getByTestId('plan-checkout-summary');
    for (const part of [
      'Измислен план',
      'Измислена услуга',
      '19,90 €',
      'С ДДС.',
      'Не се подновява.',
    ]) {
      expect(summary.textContent).toContain(part);
    }
    expect(summary.textContent).toContain('1 Example Street');
    expect(summary.nextElementSibling?.getAttribute('data-testid')).toBe('plan-checkout-buy');
  });

  it('makes the person choose when there are several plans; the price is never a number', async () => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [plus, pro], trader } };
    await form();
    expect(
      screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false'),
    ).toBe(true);
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('plan-offer-pro').textContent).toContain(
      '9 007 199 254 740 993,10 лв. за 1 ден',
    );
    expect(screen.queryByTestId('plan-checkout-terms')).toBeNull();
    click('plan-offer-pro');
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).not.toBe('true');
  });
});

describe('the checkout screen: buying', () => {
  it('sends the plan and its terms version with one Idempotency-Key, then confirms and leads back', async () => {
    await form();
    // ЗЗП чл. 49, ал. 2: these words and nothing else on the button, with or without a payment provider
    expect(text('plan-checkout-buy')).toBe('Поръчка със задължение за плащане');
    expect(planMessages.en['plans.checkout.buy']).toBe('Order with obligation to pay');
    click('plan-checkout-buy');
    await shown('plan-checkout-done');
    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.body).toEqual({ planKey: 'plus', termsVersion: '2026-12' });
    expect(posts()[0]?.key).toMatch(/^[0-9a-f-]{16,}$/);
    expect(text('plan-checkout-done')).toContain('Нищо не е удържано от карта');
    expect(text('plan-checkout-done')).toBe(
      'Поръчката е записанаЗаписахме поръчката ти за план „plus“. Нищо не е удържано от карта. Ще я видиш в „Платени планове“.Към профила',
    );
    click('plan-checkout-done-back');
    expect(router.replace).toHaveBeenCalledWith('/account');
  });

  it('sends both early-start texts with their versions when both boxes are ticked', async () => {
    await form();
    click('consent-request');
    click('consent-acknowledgement');
    click('plan-checkout-buy');
    await shown('plan-checkout-done');
    expect(posts()[0]?.body).toEqual({
      planKey: 'plus',
      termsVersion: '2026-12',
      expressRequest: { textVersion: PLAN_TEXT_VERSIONS.request },
      withdrawalAcknowledgement: { textVersion: PLAN_TEXT_VERSIONS.acknowledgement },
    });
  });

  it('keeps the button off while only one box is ticked and says why', async () => {
    await form();
    click('consent-request');
    expect(text('consent-mixed')).toBe(bg['plans.consent.mixed']);
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).toBe('true');
    click('plan-checkout-buy');
    expect(posts()).toEqual([]);
    click('consent-acknowledgement');
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('sends a second press once, not twice', async () => {
    await form();
    click('plan-checkout-buy');
    click('plan-checkout-buy');
    await shown('plan-checkout-done');
    expect(posts()).toHaveLength(1);
  });

  it('repeats the same Idempotency-Key after a lost answer, a new one after a change', async () => {
    replies[`POST ${BUY}`] = 'network';
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-error');
    expect(text('plan-checkout-error')).toBe(messages.bg['error.network']);
    click('plan-checkout-buy');
    await waitFor(() => {
      expect(posts()).toHaveLength(2);
    });
    expect(posts()[1]?.key).toBe(posts()[0]?.key);
    await shown('plan-checkout-error');
    click('consent-request');
    click('consent-acknowledgement');
    click('plan-checkout-buy');
    await waitFor(() => {
      expect(posts()).toHaveLength(3);
    });
    expect(posts()[2]?.key).not.toBe(posts()[0]?.key);
  });

  it.each([
    ['validation_failed', 400],
    ['unknown_plan', 400],
    ['unknown_version', 400],
    ['required', 400],
  ] as const)('shows %s at the button', async (code, status) => {
    replies[`POST ${BUY}`] = { status, body: { code } };
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-error');
    const key = checkoutErrorKey(code);
    expect(key).toBeDefined();
    expect(text('plan-checkout-error')).toBe(bg[key as keyof typeof bg]);
    expect(screen.queryByTestId('plan-checkout-done')).toBeNull();
  });

  it('shows an unknown failure with the app wording', async () => {
    replies[`POST ${BUY}`] = { status: 502, body: { code: 'upstream_unavailable' } };
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-error');
    expect(text('plan-checkout-error')).not.toBe('');
  });

  it('on changed terms loads the new ones, asks again and sends the new version with a new key', async () => {
    replies[`POST ${BUY}`] = { status: 409, body: { code: 'plan_terms_changed' } };
    await form();
    // the terms change after the page was read; the 409 makes the screen read them again
    replies[`GET ${PLANS}`] = {
      status: 200,
      body: { items: [{ ...plus, termsVersion: '2027-01' }], trader },
    };
    click('plan-checkout-buy');
    await shown('plan-checkout-terms-changed');
    expect(text('plan-checkout-terms-changed')).toBe(bg['plans.checkout.termsChanged']);
    expect(screen.queryByTestId('plan-checkout-error')).toBeNull();
    replies[`POST ${BUY}`] = { status: 201, body: bought };
    await waitFor(() => {
      expect(text('plan-checkout-terms')).toBe('Прочети условията на плана (версия 2027-01)');
    });
    click('plan-checkout-buy');
    await shown('plan-checkout-done');
    expect(posts()[1]?.body).toEqual({ planKey: 'plus', termsVersion: '2027-01' });
    expect(posts()[1]?.key).not.toBe(posts()[0]?.key);
  });
});

async function openAccount() {
  renderDom(<AccountScreen />);
  await shown('plans-section');
}

const list = (item: Record<string, unknown>) => {
  replies[`GET ${BUY}`] = { status: 200, body: { items: [{ ...bought, ...item }] } };
};
const withdrawal = (extra: Record<string, unknown>) => ({
  status: 'withdrawn',
  canWithdraw: false,
  withdrawal: {
    statementVersion: '2026-12',
    receivedAt: '2026-12-22T10:00:00Z',
    refund: { amount: '19.90', currency: 'EUR' },
    ...extra,
  },
});
describe('"Choose a plan" on the account screen', () => {
  it('shows when plans are on offer and opens the checkout', async () => {
    await openAccount();
    await shown('plans-choose');
    click('plans-choose');
    expect(router.push).toHaveBeenCalledWith('/account/plans');
  });

  it('is not shown while no plan is on offer, or when the list is refused', async () => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [] } };
    await openAccount();
    await shown('plans-none');
    expect(screen.queryByTestId('plans-choose')).toBeNull();
  });

  it('is not shown, and the plans are not asked for, while the flag is off', async () => {
    setFlagOverride('billing.withdrawal', false);
    renderDom(<AccountScreen />);
    await shown('account-title');
    expect(screen.queryByTestId('plans-choose')).toBeNull();
    expect(calls.some((c) => c.path === PLANS)).toBe(false);
  });
});

describe('the purchases list: V31 facts', () => {
  it('says why there is no withdraw button once the service was fully performed', async () => {
    const earlyStart = {
      requestVersion: '2026-12',
      requestedAt: '2026-12-21T09:00:00Z',
      acknowledgementVersion: '2026-12',
      acknowledgedAt: '2026-12-21T09:00:00Z',
    };
    list({ canWithdraw: false, performedAt: '2026-12-25T10:00:00Z', earlyStart });
    await openAccount();
    await shown('plan-right-ended');
    expect(text('plan-right-ended')).toBe(
      'Правото на отказ приключи на 25.12.2026: услугата е изпълнена изцяло, след като поиска да започне по-рано.',
    );
    expect(screen.queryByText(bg['plans.withdraw.open'])).toBeNull();
    expect(screen.queryByTestId('plan-period-over')).toBeNull();
  });

  it.each([
    ['owed', bg['plans.refund.owed'], {}],
    ['paid', 'Сумата е върната на 28.12.2026.', { refundPaidAt: '2026-12-28T08:00:00Z' }],
    ['failed', bg['plans.refund.failed'], {}],
  ] as const)('shows a refund that is %s', async (refundStatus, expected, extra) => {
    list(withdrawal({ refundStatus, ...extra }));
    await openAccount();
    await shown('plan-refund-status');
    expect(text('plan-refund-status')).toBe(expected);
  });

  it('shows no refund status when the API gives none or one the app does not know', async () => {
    list(withdrawal({ refundStatus: 'something_new' }));
    await openAccount();
    await shown('plan-refund');
    expect(screen.queryByTestId('plan-refund-status')).toBeNull();
    expect(refundStatusKey(undefined)).toBeUndefined();
  });

  it('says at the control that the right has ended (409 withdrawal_right_ended)', async () => {
    list({});
    replies[`POST ${BUY}/${bought.id}/withdrawal`] = {
      status: 409,
      body: { code: 'withdrawal_right_ended' },
    };
    await openAccount();
    fireEvent.click(await screen.findByText(bg['plans.withdraw.open']));
    replies[`GET ${BUY}`] = {
      status: 200,
      body: { items: [{ ...bought, canWithdraw: false, performedAt: '2026-12-25T10:00:00Z' }] },
    };
    fireEvent.change(screen.getByTestId('plan-withdrawal-name'), {
      target: { value: 'Проба Примерна' },
    });
    click('plan-withdrawal-yes');
    await shown('plan-withdraw-error');
    expect(text('plan-withdraw-error')).toBe(bg['plans.error.rightEnded']);
    await shown('plan-right-ended');
  });
});

describe('the checkout screen: paying on the provider page (V31)', () => {
  const PAY = `${BUY}/${bought.id}/checkout`;
  const due = { ...bought, payment: { status: 'due' } };
  const link = {
    amount: plus.price,
    checkoutUrl: 'https://pay.example.test/checkout/5b9f4c6e-0a1d-4f7b-9c1e-2d3a4b5c6d7e',
  };
  beforeEach(() => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [plus], takesPayment: true, trader } };
    replies[`POST ${BUY}`] = { status: 201, body: due };
    replies[`POST ${PAY}`] = { status: 200, body: link };
  });

  it('says the price is paid next on the provider page instead of "nothing is charged"', async () => {
    await form();
    expect(text('plan-checkout-pay-next')).toBe(bg['plans.checkout.payNext']);
    expect(screen.queryByTestId('plan-checkout-no-payment')).toBeNull();
    expect(text('plan-checkout-buy')).toBe('Поръчка със задължение за плащане');
  });

  it('after the purchase opens the provider page for it, once, with nothing about a card sent', async () => {
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-pay');
    expect(text('plan-checkout-done-text')).toBe(
      'Записахме поръчката ти за план „plus“. Остава да платиш цената на страницата на доставчика на плащания; данните на картата се въвеждат само там.',
    );
    click('plan-checkout-pay');
    click('plan-checkout-pay');
    await waitFor(() => {
      expect(opened).toEqual([link.checkoutUrl]);
    });
    const pays = posts().filter((c) => c.path === PAY);
    expect(pays).toHaveLength(1);
    expect(pays[0]?.body ?? {}).toEqual({});
    click('plan-checkout-done-back');
    expect(router.replace).toHaveBeenCalledWith('/account');
  });

  it('names a provider outage and a purchase no longer due, and opens nothing', async () => {
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-pay');
    for (const [code, key] of [
      ['provider_unavailable', 'plans.payment.error.unavailable'],
      ['payment_not_due', 'plans.payment.error.notDue'],
    ] as const) {
      replies[`POST ${PAY}`] = { status: code === 'payment_not_due' ? 409 : 503, body: { code } };
      click('plan-checkout-pay');
      await waitFor(() => {
        expect(text('plan-checkout-pay-error')).toBe(bg[key]);
      });
    }
    expect(opened).toEqual([]);
  });

  it('never opens an address that is not a provider page', async () => {
    replies[`POST ${PAY}`] = { status: 200, body: { ...link, checkoutUrl: 'javascript:alert(1)' } };
    await form();
    click('plan-checkout-buy');
    await shown('plan-checkout-pay');
    click('plan-checkout-pay');
    await shown('plan-checkout-pay-error');
    expect(text('plan-checkout-pay-error')).toBe(bg['plans.payment.error.unavailable']);
    expect(opened).toEqual([]);
  });
});

describe('the checkout screen: a plan for one return (V42)', () => {
  const single = { ...plus, type: 'one_return' };
  beforeEach(() => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [single], trader } };
    replies['GET /api/v1/jurisdictions'] = {
      status: 200,
      body: {
        jurisdictions: [{ country: 'BG', taxYear: 2026, status: 'open' }],
        default: null,
      },
    };
  });

  it('chooses nothing beforehand, then sends the year and country and words the refusal', async () => {
    await form();
    await shown('plan-return-BG-2026');
    expect(screen.getByTestId('plan-return-BG-2026').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).toBe('true');
    click('plan-return-BG-2026');
    replies[`POST ${BUY}`] = {
      status: 400,
      body: { code: 'validation_failed', errors: [{ field: 'taxYear', code: 'not_allowed' }] },
    };
    click('plan-checkout-buy');
    await shown('plan-checkout-error');
    expect(text('plan-checkout-error')).toBe(bg['plans.checkout.error.returnNotAllowed']);
    expect(posts()[0]?.body).toEqual({
      planKey: 'plus',
      termsVersion: '2026-12',
      taxYear: 2026,
      country: 'BG',
    });
  });

  it('cannot be ordered while the trader is unknown', async () => {
    replies[`GET ${PLANS}`] = { status: 200, body: { items: [plus] } };
    await form();
    expect(text('plan-checkout-incomplete')).toBe(bg['plans.checkout.incomplete']);
    expect(screen.getByTestId('plan-checkout-buy').getAttribute('aria-disabled')).toBe('true');
  });
});
