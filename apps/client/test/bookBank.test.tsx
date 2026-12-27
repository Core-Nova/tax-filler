// @vitest-environment jsdom
import { screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { suggestionKey } from '../src/features/firm/books/model/matching';
import {
  ASSET,
  B,
  BANK,
  CUSTOMERS,
  FILE,
  MOVEMENT,
  SALES,
  asset,
  bookAnswers,
  entry,
  movement,
  movementView,
  note,
  plans,
  suggestion,
} from './bookFixtures';
import { booksOn, setWidth, showBooks } from './bookScreen';
import { MEMBER, record } from './firmFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import { ENTITY, type Sent, click, refusal, typeIn, vatBff } from './vatFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), setParams: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

const text = (id: string) => dom.getByTestId(id).textContent;
const writes = (sent: Sent[]) => sent.filter((s) => s.method !== 'GET');
const PATH = `${B}/bank-movements/${MOVEMENT}`;
const KEY = suggestionKey(suggestion());

const ticked = () => dom.getByTestId(`books-suggestion-tick-${KEY}`).getAttribute('aria-checked');
const isOff = (id: string) => dom.getByTestId(id).getAttribute('aria-disabled') === 'true';

const bankAnswers = (view = movementView(), more: Parameters<typeof vatBff>[0] = {}) =>
  bookAnswers({
    [`GET ${B}/bank-movements?`]: { body: { items: [view.movement], nextCursor: null } },
    [`GET ${PATH}`]: { body: view },
    [`GET ${PATH}/suggestions`]: { body: { items: [suggestion()] } },
    ...more,
  });

const openMovement = async () => {
  await waitFor(() => dom.getByTestId(`books-movement-row-${MOVEMENT}`));
  click(`books-movement-row-${MOVEMENT}`);
  await waitFor(() => dom.getByTestId(`books-movement-${MOVEMENT}`));
};

beforeEach(() => {
  booksOn(true);
  setWidth(1280);
});
afterEach(() => {
  vi.unstubAllGlobals();
  booksOn(undefined);
  setWidth(0);
});

describe('a bank movement', () => {
  it('shows the score and the reasons, ticks nothing itself, and accepts a part', async () => {
    const sent = vatBff(
      bankAnswers(movementView(), { [`POST ${PATH}/matches`]: { body: movementView() } }),
    );
    const { container } = showBooks('bank');
    await openMovement();
    await waitFor(() => dom.getByTestId(`books-suggestion-${KEY}`));
    expect(text(`books-suggestion-score-${KEY}`)).toContain('80');
    expect(text(`books-suggestion-reasons-${KEY}`)).toContain('в основанието');
    expect(dangerWithoutConfirm(container)).toEqual([]);
    expect(ticked()).toBe('false');
    click('books-match-accept');
    expect(text('books-match-problem')).toContain('поне един');
    expect(writes(sent)).toEqual([]);
    click(`books-suggestion-tick-${KEY}`);
    expect(ticked()).toBe('true');
    typeIn(`books-suggestion-amount-${KEY}`, '100,01');
    click('books-match-accept');
    expect(text('books-match-problem')).toContain('повече');
    typeIn(`books-suggestion-amount-${KEY}`, '40');
    click('books-match-accept');
    await waitFor(() => {
      expect(writes(sent)).toHaveLength(1);
    });
    const [accepted] = writes(sent);
    expect(accepted?.body).toMatchObject({ items: [{ lineNo: 1, amount: '40.00' }] });
    expect(accepted?.headers.get('idempotency-key')).toBeTruthy();
  });

  it('warns of one seen before, undoes a match and says why it cannot', async () => {
    const match = {
      id: SALES,
      entryId: SALES,
      amount: '100.00',
      items: [],
      reasons: [note('matched_by_person', 'Човек избра документите.')],
      matchedBy: MEMBER,
      matchedAt: '2026-11-07T08:00:00Z',
    };
    const view = movementView({
      movement: movement({}, 'matched'),
      left: '0.00',
      seenBefore: true,
      matches: [match as never],
    });
    const sent = vatBff(
      bankAnswers(view, { [`POST ${PATH}/undo`]: refusal(409, 'later_period_closed') }),
    );
    showBooks('bank');
    await openMovement();
    expect(text('books-movement-seen')).toContain('два пъти');
    expect(dom.queryByTestId('books-suggestions')).toBeNull();
    click(`books-match-undo-${SALES}`);
    click(`confirm-books-match-undo-${SALES}-yes`);
    await waitFor(() => dom.getByTestId('books-movement-notice'));
    expect(text('books-movement-notice')).toContain('По-късен период');
    expect(writes(sent)[0]?.body).toEqual({ matchId: SALES });
  });

  it('proposes a draft without a document, and offers a fee only for money out', async () => {
    const out = movementView({ movement: movement({ amount: '-3.00' }), left: '3.00' });
    const sent = vatBff(
      bankAnswers(out, { [`POST ${B}/proposals`]: { body: { entries: [entry()], skipped: [] } } }),
    );
    showBooks('bank');
    await openMovement();
    expect(dom.queryByTestId('books-movement-bank_in')).toBeNull();
    click('books-movement-bank_fee');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toEqual({
        entityId: ENTITY,
        source: 'bank',
        refs: [MOVEMENT],
        rule: 'bank_fee',
      });
    });
  });

  it('opens as a page of its own on a phone and goes back to the list', async () => {
    setWidth(390);
    vatBff(bankAnswers());
    showBooks('bank');
    await openMovement();
    expect(dom.queryByTestId('books-bank-list')).toBeNull();
    click('books-movement-back');
    expect(dom.getByTestId('books-bank-list').getAttribute('tabindex')).toBe('0');
  });
});

const file = (status: string) =>
  record({
    id: FILE,
    type: 'file',
    version: 4,
    status: { key: status, tone: 'info' },
    data: { name: 'statement.xml', kind: 'bank_statements' },
  });
const statement = (...ibans: string[]) =>
  ({
    fileId: FILE,
    importedAt: '2026-12-01T08:00:00Z',
    format: 'camt.053',
    parserVersion: '1',
    statements: ibans.map((iban) => ({
      iban,
      currency: 'EUR',
      periodFrom: '2026-11-01',
      periodTo: '2026-11-30',
      openingBalance: '0.00',
      closingBalance: '0.00',
      transactions: [],
    })),
  }) as never;

describe('taking a statement', () => {
  it('is checked by a person first, then its movements go to the books', async () => {
    const transition = vi.fn(() => Promise.resolve(file('reviewed')));
    const sent = vatBff(
      bankAnswers(movementView(), {
        [`POST ${B}/bank-statements`]: { body: { created: 5, known: 2, withoutAmount: 1 } },
      }),
    );
    showBooks('bank', {
      api: {
        list: vi.fn(() => Promise.resolve({ items: [file('received')], nextCursor: null })),
        fileStatement: vi.fn(() => Promise.resolve(statement('BG00TEST00000000000001'))),
        transition,
      },
    });
    await waitFor(() => dom.getByTestId('books-bank-take'));
    click('books-bank-take');
    await waitFor(() => dom.getByTestId(`books-statement-file-${FILE}`));
    click(`books-statement-file-${FILE}`);
    await waitFor(() => {
      expect(text('books-statement-take')).toContain('Проверено е');
      expect(dom.getByTestId('books-statement-take').getAttribute('aria-disabled')).not.toBe(
        'true',
      );
    });
    click('books-statement-take');
    await waitFor(() => dom.getByTestId('books-statement-taken'));
    expect(transition).toHaveBeenCalledWith('files', FILE, 4, { to: 'reviewed' });
    expect(writes(sent)[0]?.body).toEqual({ entityId: ENTITY, accountId: BANK, fileId: FILE });
    const taken = text('books-statement-taken');
    for (const n of ['движения: 5', 'взети: 2', 'пропуснати: 1']) expect(taken).toContain(n);
  });

  it('asks which account when the file holds several', async () => {
    vatBff(bankAnswers());
    showBooks('bank', {
      api: {
        list: vi.fn(() => Promise.resolve({ items: [file('reviewed')], nextCursor: null })),
        fileStatement: vi.fn(() =>
          Promise.resolve(statement('BG00TEST00000000000001', 'BG00TEST00000000000002')),
        ),
      },
    });
    await waitFor(() => dom.getByTestId('books-bank-take'));
    click('books-bank-take');
    await waitFor(() => dom.getByTestId(`books-statement-file-${FILE}`));
    click(`books-statement-file-${FILE}`);
    await waitFor(() => dom.getByTestId('books-statement-iban-BG00TEST00000000000002'));
    expect(isOff('books-statement-take')).toBe(true);
    click('books-statement-iban-BG00TEST00000000000002');
    expect(isOff('books-statement-take')).toBe(false);
  });
});

const assetAnswers = (more: Parameters<typeof vatBff>[0] = {}) =>
  bookAnswers({
    [`GET ${B}/assets?`]: { body: { items: [asset()], nextCursor: null } },
    [`GET ${B}/assets/${ASSET}/plan`]: { body: plans },
    ...more,
  });

describe('fixed assets', () => {
  it('puts both plans side by side and says what nobody checked', async () => {
    vatBff(assetAnswers());
    const { container } = showBooks('assets');
    await waitFor(() => dom.getByTestId(`books-asset-row-${ASSET}`));
    click(`books-asset-row-${ASSET}`);
    await waitFor(() => dom.getByTestId('books-plans-2026'));
    expect(text('books-plans-2026')).toContain('100,00');
    expect(text('books-plans-2026')).toContain('600,00');
    expect(text('books-plans-2026')).toContain('над най-високата');
    expect(text('books-plans-unchecked')).toContain('не е сверена');
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('takes one out of use with a day and a reason', async () => {
    const sent = vatBff(
      assetAnswers({ [`POST ${B}/assets/${ASSET}/transitions`]: { body: asset({}, 'disposed') } }),
    );
    showBooks('assets');
    await waitFor(() => dom.getByTestId(`books-asset-row-${ASSET}`));
    click(`books-asset-row-${ASSET}`);
    await waitFor(() => dom.getByTestId('books-asset-dispose'));
    click('books-asset-dispose');
    typeIn('books-asset-dispose-day', '');
    expect(isOff('confirm-books-asset-dispose-yes')).toBe(true);
    typeIn('books-asset-dispose-day', '20.11.2026');
    typeIn('confirm-books-asset-dispose-reason', 'Sold');
    click('confirm-books-asset-dispose-yes');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toMatchObject({
        to: 'disposed',
        input: { disposedOn: '2026-11-20', reason: 'Sold' },
      });
    });
  });

  it('stores a new one with the category of the pack, and says when the pack has none', async () => {
    const item = {
      code: 'IV',
      name: { bg: 'Компютри', en: 'Computers' },
      percent: '50',
      minYears: null,
      options: [],
    };
    const sent = vatBff(
      assetAnswers({
        [`GET ${B}/asset-categories?year=2026`]: {
          body: { year: 2026, known: true, packVersion: 'x', items: [item] },
        },
        [`GET ${B}/asset-categories?year=2027`]: {
          body: { year: 2027, known: false, packVersion: null, items: [] },
        },
        [`POST ${B}/assets`]: { status: 201, body: asset() },
      }),
    );
    showBooks('assets');
    await waitFor(() => dom.getByTestId('books-asset-add'));
    click('books-asset-add');
    typeIn('books-asset-acquiredOn', '01.02.2027');
    await waitFor(() => dom.getByTestId('books-asset-no-categories'));
    typeIn('books-asset-acquiredOn', '01.10.2026');
    await waitFor(() => dom.getByTestId('books-asset-category-IV'));
    click('books-asset-category-IV');
    expect(text('books-asset-cap')).toContain('50');
    click('books-asset-save');
    expect(dom.getByTestId('books-asset-wrong')).toBeTruthy();
    expect(writes(sent)).toEqual([]);
    const typed = {
      inventoryNumber: 'A-1',
      name: 'Sample',
      cost: '1200',
      assetAccount: '503',
      depreciationAccount: '411',
      expenseAccount: '702',
      planFrom: '11.2026',
      planMonths: '24',
      taxValue: '1200',
      taxRate: '50',
      taxFrom: '11.2026',
    };
    for (const [name, value] of Object.entries(typed)) typeIn(`books-asset-${name}`, value);
    click('books-asset-save');
    await waitFor(() => {
      expect(writes(sent)[0]?.body).toMatchObject({
        entityId: ENTITY,
        cost: '1200.00',
        assetAccountId: BANK,
        depreciationAccountId: CUSTOMERS,
        accounting: { from: '2026-11', months: 24, residual: '0.00' },
        tax: { category: 'IV', value: '1200.00', from: '2026-11' },
      });
    });
  });
});
