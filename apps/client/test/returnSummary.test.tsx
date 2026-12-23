// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import type { ReturnApi } from '../src/features/returnSummary/api/returnApi';
import { ReturnSummaryScreen } from '../src/features/returnSummary/components/ReturnSummaryScreen';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  moneyText,
  paidOnProblem,
  type ReturnSummary,
  type ReturnView,
} from '../src/features/returnSummary/model/returnSummary';
import { renderDom } from './dom';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const problem = (status: number, code: string) => new ApiError(status, code);

const summary: ReturnSummary = {
  caseId: 'c1',
  taxYear: 2026,
  currency: 'EUR',
  packVersion: 'p1',
  computedAt: '2027-02-01T08:00:00Z',
  caseVersion: 4,
  current: true,
  incomes: [
    { kind: 'employment', label: { bg: 'Трудов доход', en: 'Employment' }, amount: '12000.50' },
  ],
  withheld: '1200.00',
  reliefs: [{ key: 'child', label: { bg: 'Дете', en: 'Child' }, amount: '300.10' }],
  result: { kind: 'to_pay', amount: '1234.50' },
  verify: [],
};
const view = (over: Partial<ReturnView> = {}): ReturnView => ({
  clientId: 'cl1',
  caseId: 'c1',
  taxYear: 2026,
  status: 'awaiting_client_approval',
  version: 7,
  currency: 'EUR',
  job: {
    status: 'awaiting_approval',
    due: null,
    nraNumber: null,
    filedAt: null,
    approvalId: 'a1',
    holds: [],
  },
  summary,
  pay: null,
  refund: null,
  paidOn: null,
  ...over,
});
const filedPay = {
  amount: '1234.50',
  currency: 'EUR',
  due: '2027-04-30',
  payee: { bg: 'НАП', en: 'NRA' },
  iban: 'BG00XXXX00000000000000',
  paymentCode: '1100',
  discount: null,
  verify: true,
};
const filed = (over: Partial<ReturnView> = {}) =>
  view({
    status: 'filed',
    job: {
      status: 'filed',
      due: null,
      nraNumber: 'NRA-0001',
      filedAt: '2027-03-01T08:00:00Z',
      approvalId: null,
      holds: [],
    },
    ...over,
  });

const done = () => vi.fn().mockResolvedValue(undefined);
type Mocks = { [K in keyof ReturnApi]: Mock };
function fakeApi(over: Partial<Mocks> = {}): Mocks {
  return {
    view: vi.fn().mockResolvedValue(view()),
    approve: done(),
    question: done(),
    paid: done(),
    ...over,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-05-01T10:00:00Z'));
  router.push.mockClear();
  setFlagOverride('portal.return_summary', true);
});
afterEach(() => {
  vi.useRealTimers();
  setFlagOverride('portal.return_summary', undefined);
});

describe('the flag', () => {
  it('off: back to the portal home and nothing is read', () => {
    setFlagOverride('portal.return_summary', false);
    const api = fakeApi();
    renderDom(createElement(ReturnSummaryScreen, { api }));
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toContain('/portal');
    expect(api.view).not.toHaveBeenCalled();
  });
});

describe('the summary', () => {
  it('shows income, tax withheld, reliefs and the result as decimal strings in the currency', async () => {
    renderDom(createElement(ReturnSummaryScreen, { api: fakeApi() }));
    await dom.findByTestId('rs-summary');
    expect(dom.getByTestId('rs-incomes').textContent).toContain('Трудов доход');
    expect(dom.getByTestId('rs-incomes').textContent).toMatch(/12\s?000,50/);
    expect(dom.getByTestId('rs-result-amount').textContent).toMatch(/1\s?234,50/);
    expect(dom.getByTestId('rs-withheld').textContent).toMatch(/1\s?200,00/);
    expect(dom.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps the cents of a long decimal and never rounds it', () => {
    expect(moneyText('0.10', 'EUR', 'en')).toContain('0.10');
    expect(moneyText('9007199254740993.01', 'EUR', 'en')).toContain('9,007,199,254,740,993.01');
  });

  it('says so when the figures are of an older calculation or the rules are still being checked', async () => {
    const api = fakeApi({
      view: vi
        .fn()
        .mockResolvedValue(view({ summary: { ...summary, current: false, verify: ['x'] } })),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    expect((await dom.findByTestId('rs-stale')).getAttribute('role')).toBe('alert');
    expect(dom.getByTestId('rs-verify')).toBeTruthy();
  });

  it('no return yet: a plain line', async () => {
    const api = fakeApi({ view: vi.fn().mockRejectedValue(problem(404, 'return_not_found')) });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    expect(await dom.findByTestId('rs-none')).toBeTruthy();
  });

  it('a part that did not answer is named, with try again that reads the return again', async () => {
    const api = fakeApi({
      view: vi.fn().mockResolvedValue(view({ summary: null, partial: ['summary'] })),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-missing-summary');
    expect(dom.queryByTestId('rs-summary')).toBeNull();
    click('rs-retry-summary');
    await waitFor(() => {
      expect(api.view).toHaveBeenCalledTimes(2);
    });
  });
});

describe('approve and ask', () => {
  it('approving needs the confirm step and sends the case version', async () => {
    const api = fakeApi();
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-approve');
    click('rs-approve-open');
    expect(api.approve).not.toHaveBeenCalled();
    click('rs-approve-yes');
    await waitFor(() => {
      expect(api.approve).toHaveBeenCalledWith(7);
    });
    await waitFor(() => {
      expect(api.view).toHaveBeenCalledTimes(2);
    });
  });

  it('a stale version is shown as an alert and nothing else changes', async () => {
    const api = fakeApi({ approve: vi.fn().mockRejectedValue(problem(409, 'case_changed')) });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-approve');
    click('rs-approve-open');
    click('rs-approve-yes');
    const alert = await dom.findByTestId('rs-error');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('промени');
  });

  it('no approve button once the return is not waiting for her', async () => {
    const api = fakeApi({ view: vi.fn().mockResolvedValue(view({ status: 'preparing' })) });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-summary');
    expect(dom.queryByTestId('rs-approve')).toBeNull();
  });

  it('a question needs text, is sent, and the chat is one click away', async () => {
    const api = fakeApi();
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-question');
    expect(dom.getByTestId('rs-question-send').hasAttribute('disabled')).toBe(true);
    fireEvent.change(dom.getByTestId('rs-question-text'), { target: { value: 'Защо?' } });
    click('rs-question-send');
    await dom.findByTestId('rs-question-sent');
    expect(api.question).toHaveBeenCalledWith('Защо?');
    click('rs-question-chat');
    expect(router.push).toHaveBeenCalledWith('/portal/messages');
  });
});

describe('after filing', () => {
  it('shows the receipt number, what to pay and by when, marked to be checked, and the invoices link', async () => {
    const api = fakeApi({ view: vi.fn().mockResolvedValue(filed({ pay: filedPay })) });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-filed');
    expect(dom.getByTestId('rs-nra').textContent).toBe('NRA-0001');
    expect(dom.getByTestId('rs-pay-amount').textContent).toMatch(/1\s?234,50/);
    expect(dom.getByTestId('rs-pay-verify').getAttribute('role')).toBe('alert');
    expect(dom.queryByTestId('rs-approve')).toBeNull();
    click('rs-invoices');
    expect(router.push).toHaveBeenCalledWith('/portal/invoices');
  });

  it('no "to be checked" note when the details are checked', async () => {
    const api = fakeApi({
      view: vi.fn().mockResolvedValue(filed({ pay: { ...filedPay, verify: false } })),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-pay');
    expect(dom.queryByTestId('rs-pay-verify')).toBeNull();
  });

  it('a refund is said, with the pack words, and there is no payment block', async () => {
    const api = fakeApi({
      view: vi.fn().mockResolvedValue(
        filed({
          refund: {
            amount: '80.00',
            currency: 'EUR',
            text: { bg: 'Връща се по сметка.', en: 'Refunded.' },
          },
        }),
      ),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    expect((await dom.findByTestId('rs-refund')).textContent).toContain('Връща се по сметка.');
    expect(dom.queryByTestId('rs-pay')).toBeNull();
    expect(dom.queryByTestId('rs-paid')).toBeNull();
  });

  it('her note of the day she paid: validated, then sent as a date', async () => {
    const api = fakeApi({ view: vi.fn().mockResolvedValue(filed({ pay: filedPay })) });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-paid');
    fireEvent.change(dom.getByTestId('rs-paid-day'), { target: { value: '2999-01-01' } });
    click('rs-paid-save');
    expect(api.paid).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('rs-paid-day'), { target: { value: '2027-04-02' } });
    click('rs-paid-save');
    await waitFor(() => {
      expect(api.paid).toHaveBeenCalledWith('2027-04-02');
    });
  });

  it('the day check: format, real day, not future, not before the year', () => {
    expect(paidOnProblem('2027-02-30', '2027-05-01', 2026)).toBe('portal.rs.paid.invalid');
    expect(paidOnProblem('x', '2027-05-01', 2026)).toBe('portal.rs.paid.invalid');
    expect(paidOnProblem('2027-06-01', '2027-05-01', 2026)).toBe('portal.rs.paid.future');
    expect(paidOnProblem('2025-12-31', '2027-05-01', 2026)).toBe('portal.rs.paid.early');
    expect(paidOnProblem('2027-04-30', '2027-05-01', 2026)).toBeNull();
  });
});

const account = () =>
  fakePortalApi({ account: vi.fn().mockResolvedValue({ displayName: 'Тест' }) });

describe('the desktop entry to the Notifications page', () => {
  // The providers load the flags from the BFF, and a BFF that is running may answer for this flag: each case pins its own.
  afterEach(() => {
    setFlagOverride('portal.notices_page', undefined);
  });

  it('on: the account page has the entry and it opens the page', async () => {
    setFlagOverride('portal.notices_page', true);
    renderPortal(createElement(AccountScreen), account());
    await dom.findByTestId('account');
    click('portal-more-notices');
    expect(router.push).toHaveBeenCalledWith('/portal/notifications');
  });

  it('off: no entry', async () => {
    setFlagOverride('portal.notices_page', false);
    renderPortal(createElement(AccountScreen), account());
    await dom.findByTestId('account');
    expect(dom.queryByTestId('portal-more-notices')).toBeNull();
  });
});

describe('the early-payment discount and the identity-check hold', () => {
  const discount = {
    rate: '5',
    cap: '500.00',
    until: '2027-03-31',
    condition: { bg: 'Ако платиш изцяло.', en: 'If you pay in full.' },
    verify: true,
  };

  it('shows the discount as the payload gives it: rate, until-date, cap as a string, condition, to be checked', async () => {
    const api = fakeApi({
      view: vi.fn().mockResolvedValue(filed({ pay: { ...filedPay, discount } })),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    const note = await dom.findByTestId('rs-discount');
    expect(note.textContent).toContain('5 %');
    expect(note.textContent).toContain('Ако платиш изцяло.');
    expect(dom.getByTestId('rs-discount-cap').textContent).toMatch(/500,00/);
    expect(dom.getByTestId('rs-discount-verify')).toBeTruthy();
  });

  it('no discount block without a discount, and none without a cap line or check note when not given', async () => {
    const none = fakeApi({ view: vi.fn().mockResolvedValue(filed({ pay: filedPay })) });
    const first = renderDom(createElement(ReturnSummaryScreen, { api: none }));
    await dom.findByTestId('rs-pay');
    expect(dom.queryByTestId('rs-discount')).toBeNull();
    first.unmount();
    const bare = { ...discount, cap: null, verify: false };
    const api = fakeApi({
      view: vi.fn().mockResolvedValue(filed({ pay: { ...filedPay, discount: bare } })),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    await dom.findByTestId('rs-discount');
    expect(dom.queryByTestId('rs-discount-cap')).toBeNull();
    expect(dom.queryByTestId('rs-discount-verify')).toBeNull();
  });

  it('says plainly that the firm checks her identity first when the job holds aml', async () => {
    const held = view();
    const api = fakeApi({
      view: vi.fn().mockResolvedValue({ ...held, job: { ...held.job, holds: ['aml'] } }),
    });
    renderDom(createElement(ReturnSummaryScreen, { api }));
    expect((await dom.findByTestId('rs-hold')).textContent).toContain('самоличността');
  });

  it('no hold line without a hold', async () => {
    renderDom(createElement(ReturnSummaryScreen, { api: fakeApi() }));
    await dom.findByTestId('rs-view');
    expect(dom.queryByTestId('rs-hold')).toBeNull();
  });
});
