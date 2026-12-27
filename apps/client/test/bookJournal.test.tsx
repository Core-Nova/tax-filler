// @vitest-environment jsdom
import { screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B,
  CUSTOMERS,
  ENTRY,
  SALES,
  account,
  bookAnswers,
  chart,
  desk,
  entry,
  ledger,
  rule,
} from './bookFixtures';
import { booksOn, setWidth, showBooks } from './bookScreen';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import { ACCOUNTANT, ENTITY, type Sent, click, refusal, typeIn, vatBff } from './vatFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn(), setParams: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

const text = (id: string) => dom.getByTestId(id).textContent;
const writes = (sent: Sent[]) => sent.filter((s) => s.method !== 'GET');
const off = (id: string) => dom.getByTestId(id).getAttribute('aria-disabled') === 'true';
const entries = (...items: ReturnType<typeof entry>[]) => ({
  [`GET ${B}/entries?`]: { body: { items, nextCursor: null } },
});
const OTHER_DRAFT = ENTRY.replace(/.$/, '9');

beforeEach(() => {
  booksOn(true);
  setWidth(1280);
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  booksOn(undefined);
  setWidth(0);
});

describe('starting the books', () => {
  it('says what it means and creates the chart in one step', async () => {
    let started = false;
    const sent = vatBff({
      [`GET ${B}/chart`]: () => ({ body: { items: started ? chart : [], truncated: false } }),
      [`POST ${B}/accounts/start`]: () => {
        started = true;
        return { body: { added: 3 } };
      },
      [`GET ${B}/companies/${ENTITY}/months/`]: { body: desk({ month: null, checklist: null }) },
    });
    const { container } = showBooks('month');
    await waitFor(() => dom.getByTestId('books-start-go'));
    expect(text('books-start-unconfirmed')).toContain('потвърди');
    expect(hierarchyProblems(container)).toEqual([]);
    click('books-start-go');
    await waitFor(() => dom.getByTestId('books-month-none'));
    expect(writes(sent).map((s) => s.body)).toEqual([{ entityId: ENTITY }]);
  });

  it('is closed with a reason when a flag is off or the member may not read it', () => {
    const sent = vatBff(bookAnswers());
    booksOn(false);
    const first = showBooks('month');
    expect(dom.getByTestId('books-off')).toBeTruthy();
    first.unmount();
    booksOn(true);
    showBooks('month', { permissions: ['firm.read', 'client.read'] });
    expect(dom.getByTestId('books-forbidden')).toBeTruthy();
    expect(sent.filter((s) => s.path.startsWith(B))).toEqual([]);
  });
});

describe('the journal', () => {
  it('cannot be posted while it does not balance, then stores and posts in two steps', async () => {
    const sent = vatBff(
      bookAnswers({
        [`POST ${B}/entries`]: { status: 201, body: entry() },
        [`POST ${B}/entries/${ENTRY}/transitions`]: { body: entry({}, 'posted') },
      }),
    );
    showBooks('journal');
    await waitFor(() => dom.getByTestId('books-entry-add'));
    click('books-entry-add');
    typeIn('books-entry-date', '15.11.2026');
    typeIn('books-entry-description', 'Sample');
    typeIn('books-line-account-0', '411');
    typeIn('books-line-debit-0', '120,00');
    typeIn('books-line-account-1', '702');
    expect(text('books-difference')).toContain('120,00');
    expect(off('books-entry-post')).toBe(true);
    expect(off('books-entry-save')).toBe(true);
    click('books-line-fill-1');
    expect(text('books-difference')).toBe('Записът се равнява.');
    expect(off('books-entry-post')).toBe(false);
    click('books-entry-post');
    await waitFor(() => {
      expect(writes(sent)).toHaveLength(2);
    });
    const [stored, posted] = writes(sent);
    expect(stored?.body).toMatchObject({
      entityId: ENTITY,
      entryDate: '2026-11-15',
      lines: [
        { accountId: CUSTOMERS, debit: '120.00', credit: '0.00' },
        { accountId: SALES, debit: '0.00', credit: '120.00' },
      ],
    });
    expect(stored?.headers.get('idempotency-key')).toBeTruthy();
    expect(posted?.body).toMatchObject({ to: 'posted' });
    expect(posted?.headers.get('if-match')).toContain('3');
  });

  it('shows the lines as cards on a phone, with the difference on screen', async () => {
    setWidth(390);
    vatBff(bookAnswers());
    const { container } = showBooks('journal');
    await waitFor(() => dom.getByTestId('books-entry-add'));
    expect(dom.getByTestId('books-journal-list').getAttribute('tabindex')).toBe('0');
    click('books-entry-add');
    expect(dom.getByTestId('books-line-card-0')).toBeTruthy();
    expect(dom.queryByTestId('books-line-table')).toBeNull();
    typeIn('books-line-credit-0', '5');
    expect(text('books-difference')).toContain('дебит');
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('offers no change of a posted entry, only taking it back with a reason', async () => {
    const posted = entry({}, 'posted');
    const sent = vatBff(
      bookAnswers({
        ...entries(posted),
        [`POST ${B}/entries/${ENTRY}/reversal`]: { status: 201, body: entry({}, 'posted') },
      }),
    );
    const { container } = showBooks('journal');
    await waitFor(() => dom.getByTestId(`books-journal-row-${ENTRY}`));
    click(`books-journal-row-${ENTRY}`);
    await waitFor(() => dom.getByTestId('books-entry-final'));
    expect(dom.queryByTestId('books-entry-change')).toBeNull();
    expect(dom.queryByTestId('books-entry-drop')).toBeNull();
    expect(dangerWithoutConfirm(container)).toEqual([]);
    click('books-entry-reverse');
    typeIn('books-entry-reverse-day', '31.02.2026');
    expect(off('confirm-books-entry-reverse-yes')).toBe(true);
    typeIn('books-entry-reverse-day', '');
    typeIn('confirm-books-entry-reverse-reason', 'Wrong account');
    click('confirm-books-entry-reverse-yes');
    await waitFor(() => {
      expect(writes(sent).map((s) => s.body)).toEqual([{ reason: 'Wrong account' }]);
    });
  });

  it('filters by the account number and by where the entry comes from', async () => {
    const sent = vatBff(bookAnswers());
    showBooks('journal');
    await waitFor(() => dom.getByTestId('books-journal-empty'));
    click('books-journal-status-draft');
    click('books-journal-more-filters');
    typeIn('books-journal-account', '702');
    click('books-journal-source-bank');
    await waitFor(() => {
      const last = sent.at(-1)?.path ?? '';
      expect(last).toContain('status=draft');
      expect(last).toContain('source=bank');
      expect(last).toContain(`account=${SALES}`);
    });
    expect(text('books-journal-empty')).toContain('по този избор');
  });
});

describe('what waits to be posted', () => {
  const VAT = '00000000-0000-4000-b000-000000000060';
  const withVat = {
    [`GET ${B}/companies/${ENTITY}/months/`]: {
      body: desk({ vat: { id: VAT, status: { key: 'open', tone: 'info' } } as never }),
    },
  };

  it('proposes from the VAT month and says what was left out and why', async () => {
    const reason = { key: 'already_posted', text: { bg: 'Вече има запис за това.', en: 'x' } };
    const sent = vatBff(
      bookAnswers({
        ...withVat,
        [`POST ${B}/proposals`]: {
          body: {
            entries: [entry()],
            skipped: [
              { ref: 'a', reason },
              { ref: 'b', reason },
            ],
          },
        },
      }),
    );
    showBooks('post');
    await waitFor(() => dom.getByTestId('books-propose-vat'));
    expect(dom.queryByTestId('books-propose-payroll')).toBeNull();
    expect(dom.queryByTestId('books-propose-year')).toBeNull();
    click('books-propose-vat');
    await waitFor(() => dom.getByTestId('books-skipped'));
    expect(text('books-skipped')).toContain('Вече има запис за това. (2)');
    expect(writes(sent)[0]?.body).toEqual({
      entityId: ENTITY,
      source: 'vat_entry',
      vatPeriodId: VAT,
    });
  });

  it('names payroll only to who may read salaries', async () => {
    vatBff(
      bookAnswers({
        [`GET ${B}/companies/${ENTITY}/months/`]: { body: desk({ payrollVisible: true }) },
      }),
    );
    const first = showBooks('post');
    await waitFor(() => dom.getByTestId('books-propose-depreciation'));
    expect(first.container.textContent).not.toContain('заплат');
    first.unmount();
    showBooks('post', { permissions: [...ACCOUNTANT, 'accounting.payroll.read'] });
    await waitFor(() => dom.getByTestId('books-propose-depreciation'));
    expect(document.body.textContent).toContain('няма приключени заплати');
  });

  it('shows the lines, the rule and the reasons, and posts the chosen ones until one is refused', async () => {
    const second = entry({ description: 'Second' }, 'draft', OTHER_DRAFT);
    const sent = vatBff(
      bookAnswers({
        ...entries(entry(), second),
        [`POST ${B}/entries/${ENTRY}/transitions`]: { body: entry({}, 'posted') },
        [`POST ${B}/entries/${OTHER_DRAFT}/transitions`]: refusal(409, 'record_locked', {
          lockReason: 'books_closed',
        }),
      }),
    );
    showBooks('post');
    await waitFor(() => dom.getByTestId(`books-draft-${ENTRY}`));
    expect(text(`books-draft-${ENTRY}`)).toContain('Продажба');
    expect(text(`books-reasons-${ENTRY}`)).toContain('обичайна практика');
    expect(dom.getByTestId(`books-draft-tick-${ENTRY}`).getAttribute('aria-checked')).toBe('false');
    expect(dom.queryByTestId('books-post-chosen')).toBeNull();
    click('books-drafts-all');
    expect(dom.getByTestId(`books-draft-tick-${ENTRY}`).getAttribute('aria-checked')).toBe('true');
    click('books-post-chosen');
    await waitFor(() => dom.getByTestId('books-post-notice'));
    expect(text('books-post-notice')).toContain('Месецът е приключен');
    expect(text('books-posted')).toContain('1');
    expect(writes(sent)).toHaveLength(2);
  });

  it('gives a reader the drafts without a button that writes', async () => {
    vatBff(bookAnswers(entries(entry())));
    showBooks('post', { permissions: ['firm.read', 'client.read', 'accounting.read'] });
    await waitFor(() => dom.getByTestId(`books-draft-${ENTRY}`));
    expect(dom.queryByTestId(`books-draft-tick-${ENTRY}`)).toBeNull();
    expect(dom.queryByTestId('books-propose-vat')).toBeNull();
  });
});

describe('accounts and rules', () => {
  it('finds an account, shows its ledger and says why it does not close', async () => {
    vatBff(
      bookAnswers({
        [`GET ${B}/ledger?`]: { body: ledger },
        [`POST ${B}/accounts/${CUSTOMERS}/transitions`]: refusal(409, 'account_has_balance'),
      }),
    );
    showBooks('accounts');
    await waitFor(() => dom.getByTestId('books-account-row-411'));
    expect(text('books-account-row-411')).toContain('непотвърдена');
    typeIn('books-accounts-search', '411');
    expect(dom.queryByTestId('books-account-row-702')).toBeNull();
    click('books-account-row-411');
    await waitFor(() => dom.getByTestId('books-ledger-rows'));
    expect(text('books-ledger-closing')).toContain('дебит');
    click('books-account-close');
    click('confirm-books-account-close-yes');
    await waitFor(() => dom.getByTestId('books-account-notice'));
    expect(text('books-account-notice')).toContain('салдо');
  });

  it('adds an analytic account under another one', async () => {
    const sent = vatBff(
      bookAnswers({
        [`GET ${B}/ledger?`]: { body: ledger },
        [`POST ${B}/accounts`]: { status: 201, body: account(SALES, '411-1') },
      }),
    );
    showBooks('accounts');
    await waitFor(() => dom.getByTestId('books-account-row-411'));
    click('books-account-row-411');
    click('books-account-under');
    typeIn('books-account-code', '411 1');
    typeIn('books-account-name', 'Sample');
    click('books-account-save');
    expect(writes(sent)).toEqual([]);
    typeIn('books-account-code', '411-1');
    click('books-account-save');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toMatchObject({ code: '411-1', parentCode: '411' });
    });
  });

  it('marks a rule as unconfirmed practice and turns it off for the company', async () => {
    const sent = vatBff(
      bookAnswers({
        [`GET ${B}/posting-rules`]: { body: { items: [rule()] } },
        [`PUT ${B}/posting-rules/vat_sale`]: { body: rule({ enabled: false, version: 1 }) },
      }),
    );
    showBooks('rules');
    await waitFor(() => dom.getByTestId('books-rule-toggle-vat_sale'));
    expect(text('books-rule-unconfirmed-vat_sale')).toContain('не е потвърдено');
    click('books-rule-toggle-vat_sale');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toEqual({
        entityId: ENTITY,
        version: 0,
        enabled: false,
        accounts: {},
      });
    });
  });
});
