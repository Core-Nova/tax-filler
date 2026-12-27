// @vitest-environment jsdom
import type { FirmMe } from '@taxfiller/api-types';
import { screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BooksFirmScreen } from '../src/features/firm/books/components/BooksFirmScreen';
import { ClientBooks } from '../src/features/firm/books/components/ClientBooks';
import { seesBooks } from '../src/features/firm/books/model/access';
import { SECTIONS } from '../src/features/firm/books/model/places';
import {
  B,
  MONTH,
  YEAR,
  balance,
  bookAnswers,
  desk,
  figures,
  openItems,
  period,
  rule,
  yearView,
} from './bookFixtures';
import { booksOn, setWidth, showBooks } from './bookScreen';
import { MEMBER, me } from './firmFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import {
  CLIENT,
  ENTITY,
  OTHER,
  type Sent,
  click,
  refusal,
  renderVat,
  typeIn,
  vatBff,
} from './vatFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn(), setParams: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

const text = (id: string) => dom.getByTestId(id).textContent;
const writes = (sent: Sent[]) => sent.filter((s) => s.method !== 'GET');
const month = (value: ReturnType<typeof period> | null, over = {}) => ({
  [`GET ${B}/companies/${ENTITY}/months/`]: { body: desk({ month: value, ...over }) },
});

const reports = {
  [`GET ${B}/trial-balance?`]: { body: balance },
  [`GET ${B}/open-items?`]: { body: openItems },
  [`GET ${B}/year-figures?`]: { body: figures },
};
const years = (view = yearView()) => ({
  [`GET ${B}/years?`]: { body: { items: [view.period], nextCursor: null } },
  [`GET ${B}/years/${YEAR}/view`]: { body: view },
  [`GET ${B}/years/${YEAR}/history`]: { body: { items: [], nextCursor: null } },
});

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

describe('the month', () => {
  it('says what blocks the close, what only wants a look, and leads there', async () => {
    vatBff(bookAnswers());
    const { container } = showBooks('month');
    await waitFor(() => dom.getByTestId('books-checklist'));
    expect(text('books-point-draft_entries')).toContain('Спира приключването');
    expect(text('books-point-draft_entries')).toContain('(2)');
    expect(text('books-point-previous_open')).toContain('За преглед');
    expect(hierarchyProblems(container)).toEqual([]);
    click('books-point-go-draft_entries');
    await waitFor(() => dom.getByTestId('books-propose-depreciation'));
  });

  it('is opened, and the points a refused step names are said in words', async () => {
    const sent = vatBff(
      bookAnswers({
        ...month(null, { checklist: null, drafts: null }),
        [`POST ${B}/months`]: refusal(409, 'period_incomplete', { missing: ['negative_cash'] }),
      }),
    );
    showBooks('month');
    await waitFor(() => dom.getByTestId('books-open-month-go'));
    expect(text('books-month-drafts')).toContain('не може да се провери');
    click('books-open-month-go');
    await waitFor(() => dom.getByTestId('books-open-month-notice'));
    expect(text('books-open-month-notice')).toContain('отрицателно салдо');
    expect(writes(sent)[0]?.body).toEqual({ entityId: ENTITY, period: '2026-11' });
  });

  it('needs a second person, and a reason to open a closed one again', async () => {
    const checked = period('checked', [], {
      checked: { by: MEMBER, at: '2026-12-01T08:00:00Z' },
    });
    vatBff(bookAnswers(month(checked)));
    const first = showBooks('month');
    await waitFor(() => dom.getByTestId('books-move-blocked-approve'));
    expect(text('books-move-blocked-approve')).toContain('друг човек');
    first.unmount();
    const sent = vatBff(
      bookAnswers({
        ...month(period('closed', [['reopen', 'open']])),
        [`POST ${B}/months/${MONTH}/transitions`]: { body: period() },
      }),
    );
    const { container } = showBooks('month');
    await waitFor(() => dom.getByTestId('books-move-reopen'));
    expect(dangerWithoutConfirm(container)).toEqual([]);
    click('books-move-reopen');
    typeIn('confirm-books-move-reopen-reason', 'A late invoice');
    click('confirm-books-move-reopen-yes');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toMatchObject({
        to: 'open',
        input: { reason: 'A late invoice' },
      });
    });
  });

  it('goes to the month before and after', async () => {
    const sent = vatBff(bookAnswers());
    showBooks('month', {}, '2026-01');
    await waitFor(() => dom.getByTestId('books-month-before'));
    click('books-month-before');
    expect(text('books-month-shown')).toBe('12.2025');
    await waitFor(() => {
      expect(sent.at(-1)?.path).toContain('/months/2025-12');
    });
  });
});

describe('the year', () => {
  it('keeps what a person confirms and leads the close to December', async () => {
    const sent = vatBff(
      bookAnswers({ ...years(), [`PATCH ${B}/years/${YEAR}`]: { body: yearView().period } }),
    );
    showBooks('year');
    await waitFor(() => dom.getByTestId('books-confirm_inventory'));
    expect(dom.queryByTestId('books-point-confirm_inventory')).toBeNull();
    expect(dom.getByTestId('books-confirm_inventory').getAttribute('aria-checked')).toBe('false');
    click('books-confirm_inventory');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toEqual({ confirmed: ['confirm_inventory'] });
    });
    click('books-year-carry');
    await waitFor(() => dom.getByTestId('books-propose-year'));
    expect(text('books-month-shown')).toBe('12.2026');
  });

  it('is marked as filed only with a number and a day', async () => {
    const closed = yearView({ period: period('closed', [['file', 'filed']], {}, 'book_year') });
    const sent = vatBff(
      bookAnswers({
        ...years(closed),
        [`POST ${B}/years/${YEAR}/transitions`]: { body: closed.period },
      }),
    );
    showBooks('year');
    await waitFor(() => dom.getByTestId('books-move-file'));
    click('books-move-file');
    typeIn('books-move-incomingNumber', '0000-TEST');
    click('books-move-yes-file');
    expect(writes(sent)).toEqual([]);
    typeIn('books-move-filedOn', '01.12.2026');
    click('books-move-yes-file');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toMatchObject({
        to: 'filed',
        input: { incomingNumber: '0000-TEST', filedOn: '2026-12-01' },
      });
    });
  });
});

describe('reports', () => {
  it('says first that the balance does not balance, and refuses months the wrong way round', async () => {
    vatBff(bookAnswers(reports));
    showBooks('reports');
    await waitFor(() => dom.getByTestId('books-trial-uneven'));
    expect(text('books-trial-rows-411')).toContain('120,00');
    typeIn('books-trial-from', '12.2026');
    expect(dom.queryByTestId('books-trial')).toBeNull();
    expect(document.body.textContent).toContain('Първият месец е след последния');
  });

  it('shows who owes with the age, and the figures of the year with what was not checked', async () => {
    vatBff(bookAnswers(reports));
    showBooks('reports');
    await waitFor(() => dom.getByTestId('books-trial'));
    click('sheet-tab-open');
    await waitFor(() => dom.getByTestId('books-open-items'));
    expect(text('books-open-items')).toContain('Sample Trade Ltd');
    expect(text('books-open-items')).toContain('до 30 дни: 120,00');
    click('sheet-tab-figures');
    await waitFor(() => dom.getByTestId('books-figures'));
    expect(text('books-figure-result')).toContain('300,00');
    expect(text('books-figures')).toContain('глоби и санкции (609)');
    expect(text('books-figures-unchecked')).toContain('не е сверена');
  });
});

describe('every part', () => {
  it.each([1280, 390])('shows no raw key and keeps one main button at width %i', async (width) => {
    setWidth(width);
    for (const section of SECTIONS) {
      vatBff(
        bookAnswers({
          ...reports,
          ...years(),
          [`GET ${B}/posting-rules`]: { body: { items: [rule()] } },
          [`GET ${B}/assets?`]: { body: { items: [], nextCursor: null } },
          [`GET ${B}/bank-movements?`]: { body: { items: [], nextCursor: null } },
        }),
      );
      const { container, unmount } = showBooks(section);
      await waitFor(() => dom.getByTestId('books-month-shown'));
      await waitFor(() => {
        expect(container.querySelector('[role="progressbar"]')).toBeNull();
      });
      expect(container.innerHTML, section).not.toMatch(/firm\.books\.|record\.history/);
      expect(hierarchyProblems(container), section).toEqual([]);
      unmount();
    }
  });
});

const row = (entityId: string, over = {}) => ({
  entityId,
  clientId: CLIENT,
  entityName: `Company ${entityId.slice(-2)}`,
  started: true,
  monthId: MONTH,
  status: { key: 'open', label: 'Open', tone: 'info' },
  checkedBy: null,
  drafts: 3,
  bankOpen: 0,
  ...over,
});

describe('the month across the firm', () => {
  it('counts the steps, filters by one and opens a company in the same month', async () => {
    vatBff({
      [`GET ${B}/firm-months/2026-11`]: {
        body: {
          period: '2026-11',
          truncated: true,
          items: [row(ENTITY), row(OTHER, { started: false, monthId: null, status: null })],
        },
      },
    });
    const { container } = renderVat(<BooksFirmScreen month="2026-11" onMonth={vi.fn()} />);
    await waitFor(() => dom.getByTestId(`books-firm-row-${ENTITY}`));
    expect(text(`books-firm-row-${ENTITY}`)).toContain('чернови: 3');
    expect(text(`books-firm-row-${OTHER}`)).toContain('не са започнати');
    expect(dom.getByTestId('books-firm-truncated')).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/firm\.books\./);
    click('books-firm-step-not_started');
    expect(dom.queryByTestId(`books-firm-row-${ENTITY}`)).toBeNull();
    click(`books-firm-row-${OTHER}`);
    expect(push).toHaveBeenCalledWith(`/firm/books/${OTHER}?month=2026-11`);
  });
});

const reader = (permissions: FirmMe['permissions']) => me({ permissions });

describe('the part in the accounting tab', () => {
  it('is there only with the flags and the right to read the accounting', () => {
    expect(seesBooks(reader(['accounting.read']))).toBe(true);
    expect(seesBooks(reader(['client.read']))).toBe(false);
    booksOn(false);
    expect(seesBooks(reader(['accounting.read']))).toBe(false);
    const sent = vatBff({});
    renderVat(<ClientBooks entityId={ENTITY} />);
    expect(dom.queryByTestId('client-books-open')).toBeNull();
    expect(sent.filter((s) => s.path.startsWith(B))).toEqual([]);
  });

  it('shows the state of the month and opens the books', async () => {
    vatBff(bookAnswers());
    renderVat(<ClientBooks entityId={ENTITY} />);
    await waitFor(() => dom.getByTestId('client-books-open'));
    click('client-books-open');
    expect(push.mock.calls[0]?.[0]).toMatch(new RegExp(`^/firm/books/${ENTITY}\\?month=`));
  });
});
