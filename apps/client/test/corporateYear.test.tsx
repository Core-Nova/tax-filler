// @vitest-environment jsdom
import { cleanup, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CorporateYearScreen } from '../src/features/firm/corporate/components/CorporateYearScreen';
import type {
  CorporateSnapshot,
  CorporateYearView,
} from '../src/features/firm/corporate/model/types';
import type { CorporateSection } from '../src/features/firm/corporate/model/year';
import { ClientAccounting } from '../src/features/firm/vat/components/ClientAccounting';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  BASE,
  YEAR,
  advancesAnswer,
  corporateResult,
  corporateYear,
  sizeAnswer,
  withholdingAnswer,
  yearAnswers,
  yearData,
  yearView,
} from './corporateFixtures';
import { figures } from './bookFixtures';
import { MEMBER, record, screen } from './firmFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import {
  CLIENT,
  ENTITY,
  OTHER,
  V1,
  click,
  layout as vatLayout,
  profile,
  refusal,
  renderVat,
  typeIn,
  vatBff,
} from './vatFixtures';

const push = vi.fn();
const replace = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, replace, back: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const YEAR_AT = `${BASE}/years/${YEAR}`;
const text = (id: string) => dom.getByTestId(id).textContent;
const FLAGS = ['firm.accounting', 'firm.corporate_tax'] as const;

beforeEach(() => {
  FLAGS.forEach((flag) => {
    setFlagOverride(flag, true);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  replace.mockReset();
  FLAGS.forEach((flag) => {
    setFlagOverride(flag, undefined);
  });
});

/** Opens a section of a year and returns what the client asks for from then on. */
async function openYear(
  section: CorporateSection,
  {
    view = yearView(),
    more = {},
    permissions,
  }: {
    view?: CorporateYearView;
    more?: Parameters<typeof vatBff>[0];
    permissions?: string[];
  } = {},
) {
  const sent = vatBff({ ...yearAnswers(view), ...more });
  const onSection = vi.fn();
  const { container } = renderVat(
    <CorporateYearScreen id={YEAR} section={section} onSection={onSection} />,
    permissions ? { permissions } : {},
  );
  await waitFor(() => dom.getByTestId('corp-month-head'));
  return { sent, onSection, container };
}
type Sent = Awaited<ReturnType<typeof openYear>>['sent'];
/** How often the year itself was read. */
const viewsIn = (sent: Sent) =>
  sent.filter((c) => c.method === 'GET' && c.path.endsWith('/view')).length;
const written = (sent: Sent, method: string) => sent.find((c) => c.method === method);

const company = record({ id: ENTITY, type: 'entity', data: { name: 'Sample Company Ltd' } });
const client = screen([{ key: 'entities', items: [company] }] as never);
const answers = (items = [corporateYear()], nextCursor: string | null = null) => ({
  [`GET ${V1}/accounting-profiles?`]: { body: { items: [profile()], nextCursor: null } },
  [`GET ${V1}/vat/layout`]: { body: vatLayout },
  [`GET ${V1}/vat/months?`]: { body: { items: [], nextCursor: null } },
  [`GET ${BASE}/years?`]: { body: { items, nextCursor } },
});

describe('the company tax years on the Accounting tab', () => {
  it('lists the years with their tax and opens one', async () => {
    vatBff(answers());
    const { container } = renderVat(<ClientAccounting screen={client} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('corp-year-2026'));
    expect(text('corp-year-2026')).toContain('130,00');
    expect(text('corp-years')).toContain('Файл за НАП не се създава');
    expect(hierarchyProblems(container)).toEqual([]);
    click('corp-year-2026');
    expect(push).toHaveBeenCalledWith(`/firm/corporate/${YEAR}`);
  });

  it('reads older years when asked', async () => {
    const older = { ...corporateYear('filed', [], { taxYear: 2025 }), id: OTHER };
    vatBff({
      ...answers([corporateYear()], 'next'),
      [`GET ${BASE}/years?`]: ({ path }) => ({
        body: path.includes('cursor=next')
          ? { items: [older], nextCursor: null }
          : { items: [corporateYear()], nextCursor: 'next' },
      }),
    });
    renderVat(<ClientAccounting screen={client} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('corp-years-more'));
    click('corp-years-more');
    await waitFor(() => dom.getByTestId('corp-year-2025'));
    expect(dom.queryByTestId('corp-years-more')).toBeNull();
  });

  it('opens a year, and says why when there are no rules for it', async () => {
    let rules = false;
    const sent = vatBff({
      ...answers([]),
      [`POST ${BASE}/years`]: () =>
        rules ? { status: 201, body: corporateYear() } : refusal(422, 'corporate_not_defined'),
    });
    renderVat(<ClientAccounting screen={client} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('corp-years-empty'));
    typeIn('corp-open-year-field', '26');
    click('corp-open-year-go');
    expect(written(sent, 'POST')).toBeUndefined();
    typeIn('corp-open-year-field', '2026');
    click('corp-open-year-go');
    await waitFor(() => {
      expect(text('corp-open-year-notice')).toContain('няма правила');
    });
    expect(written(sent, 'POST')?.body).toEqual({ entityId: ENTITY, taxYear: 2026 });
    expect(written(sent, 'POST')?.headers.get('Idempotency-Key')).toBeTruthy();
    rules = true;
    click('corp-open-year-go');
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(`/firm/corporate/${YEAR}`);
    });
  });

  it('asks for nothing while the flag is off', async () => {
    setFlagOverride('firm.corporate_tax', false);
    const sent = vatBff(answers());
    renderVat(<ClientAccounting screen={client} entityId={undefined} />);
    await waitFor(() => dom.getByTestId('vat-months-empty'));
    expect(dom.queryByTestId('corp-years')).toBeNull();
    expect(sent.some((c) => c.path.startsWith(BASE))).toBe(false);
  });
});

describe('the overview of a tax year', () => {
  it('says what is owed, where the year stands, the last day and that no file is made', async () => {
    const { container } = await openYear('overview');
    expect(text('corp-total')).toContain('130,00');
    expect(text('corp-summary-accountingResult')).toContain('1');
    expect(dom.queryByTestId('corp-summary-overpaid')).toBeNull();
    expect(text('corp-step-computed')).toContain('готово');
    expect(text('corp-step-closed')).toContain('предстои');
    expect(text('corp-due')).toContain('30.06.2027');
    expect(text('corp-file-note')).toBe('Файл не се създава.');
    expect(text('corp-by-hand')).toContain('1010');
    expect(hierarchyProblems(container)).toEqual([]);
    expect(dangerWithoutConfirm(container)).toEqual([]);
  });

  it('leads to the figures while they are missing and offers no computation', async () => {
    const view = yearView({
      year: corporateYear('open', [], { statements: null, computed: null }),
      missing: [{ code: 'statements', count: 1, blocking: true }],
      result: null,
    });
    const { onSection } = await openYear('overview', { view });
    expect(text('corp-no-result')).toContain('не е изчислена');
    expect(dom.queryByTestId('corp-compute')).toBeNull();
    click('corp-to-figures');
    expect(onSection).toHaveBeenCalledWith('figures');
  });

  it('computes with the version it read and reads the year again', async () => {
    const view = yearView({ year: corporateYear('open', [], { computed: null }), result: null });
    const { sent, container } = await openYear('overview', {
      view,
      more: { [`POST ${YEAR_AT}/compute`]: { body: yearView() } },
    });
    expect(hierarchyProblems(container)).toEqual([]);
    expect(viewsIn(sent)).toBe(1);
    click('corp-compute');
    await waitFor(() => {
      expect(viewsIn(sent)).toBe(2);
    });
    expect(written(sent, 'POST')?.headers.get('If-Match')).toContain('4');
  });

  it('sends the year to review', async () => {
    const { sent } = await openYear('overview', {
      more: { [`POST ${YEAR_AT}/transitions`]: { body: corporateYear('checked') } },
    });
    click('corp-move-check');
    await waitFor(() => {
      expect(written(sent, 'POST')?.body).toEqual({ to: 'checked' });
    });
  });

  it('says so when the computation does not answer', async () => {
    await openYear('overview', {
      more: { [`POST ${YEAR_AT}/compute`]: refusal(503, 'engine_unavailable') },
    });
    click('corp-compute');
    await waitFor(() => {
      expect(text('corp-move-notice')).toContain('Нищо не е променено');
    });
  });

  it('takes over what the year before left when the two differ', async () => {
    const view = yearView({
      missing: [{ code: 'opening_differs', count: 1, blocking: false }],
    });
    const { sent } = await openYear('overview', {
      view,
      more: { [`POST ${YEAR_AT}/carry`]: refusal(409, 'previous_year_open') },
    });
    expect(text('corp-missing-opening_differs')).toContain('2025');
    click('corp-carry');
    await waitFor(() => {
      expect(text('corp-move-notice')).toContain('Предходната година не е приключена');
    });
    expect(written(sent, 'POST')?.path).toBe(`${YEAR_AT}/carry`);
  });
});

describe('what can be done with a tax year', () => {
  it('names a finding that blocks and leads to the place where it is corrected', async () => {
    const result = corporateResult({
      blocked: true,
      findings: [
        {
          code: 'corporate.asset_months',
          severity: 'blocks_filing',
          ref: 'Сървър',
          field: 'assets',
          text: { bg: 'Месеците са твърде много', en: 'Too many months' },
          legalRef: 'чл. 1 (пример)',
        },
      ],
    });
    const { onSection } = await openYear('overview', { view: yearView({ result }) });
    expect(text('corp-findings')).toContain('Месеците са твърде много');
    click('corp-finding-go-0');
    expect(onSection).toHaveBeenCalledWith('assets');
  });

  it('marks the year as filed with the number and the day', async () => {
    const view = yearView({ year: corporateYear('closed', [['file', 'filed']], { closes: 1 }) });
    const { sent } = await openYear('overview', {
      view,
      more: { [`POST ${YEAR_AT}/transitions`]: { body: corporateYear('filed') } },
    });
    expect(dom.queryByTestId('corp-compute')).toBeNull();
    click('corp-move-file');
    click('corp-move-yes-file');
    expect(written(sent, 'POST')).toBeUndefined();
    typeIn('corp-move-incomingNumber', 'TEST-1');
    typeIn('corp-move-filedOn', '1.3.2026');
    click('corp-move-yes-file');
    await waitFor(() => {
      expect(written(sent, 'POST')?.body).toMatchObject({
        to: 'filed',
        input: { incomingNumber: 'TEST-1', filedOn: '2026-03-01' },
      });
    });
  });

  it('shows a reader the year without a way to change it', async () => {
    const view = yearView({ year: { ...corporateYear('open', []), actions: [] } });
    await openYear('overview', { view, permissions: ['firm.read', 'accounting.read'] });
    expect(dom.queryByTestId('corp-compute')).toBeNull();
    expect(dom.queryByTestId('corp-delete')).toBeNull();
    expect(text('corp-move-blocked-check')).toContain('само да четеш');
  });

  it('says why the page is closed: no right to read, or company tax is off', () => {
    vatBff(yearAnswers(yearView()));
    const page = <CorporateYearScreen id={YEAR} section="overview" onSection={vi.fn()} />;
    renderVat(page, { permissions: ['firm.read'] });
    expect(text('corp-forbidden')).toContain('Нямаш право');
    cleanup();
    setFlagOverride('firm.corporate_tax', false);
    renderVat(page);
    expect(text('corp-off')).toContain('не е включен');
  });

  it('deletes an open year after a question and returns to the client', async () => {
    const { sent, container } = await openYear('overview', {
      more: { [`DELETE ${YEAR_AT}`]: { status: 204, body: null } },
    });
    click('corp-delete');
    const dialog = container.querySelector('[role="alertdialog"]');
    dialog?.querySelector<HTMLElement>('[data-variant="danger"]')?.click();
    await waitFor(() => {
      expect(replace).toHaveBeenCalled();
    });
    expect(written(sent, 'DELETE')?.headers.get('If-Match')).toContain('4');
    expect(replace.mock.calls[0]?.[0]).toContain(CLIENT);
  });

  it('has only the overview and the history for a year without rules', async () => {
    const view = yearView({
      year: corporateYear('open', [], { taxYear: 2025, statements: null, computed: null }),
      result: null,
    });
    await openYear('assets', {
      view,
      more: { [`GET ${BASE}/layout`]: refusal(404, 'corporate_not_defined') },
    });
    expect(text('corp-no-rules')).toContain('няма правила');
    expect(dom.getAllByRole('tab')).toHaveLength(2);
  });

  it('says that it is off while the flag is off', () => {
    setFlagOverride('firm.corporate_tax', false);
    const sent = vatBff(yearAnswers());
    const { container } = renderVat(
      <CorporateYearScreen id={YEAR} section="overview" onSection={vi.fn()} />,
    );
    expect(container.textContent).toContain('не е включен');
    expect(sent.some((c) => c.path.startsWith(BASE))).toBe(false);
  });
});

describe('the forms of a tax year on screen', () => {
  it('picks an adjustment by its kind, with the reason and the article, and saves the list', async () => {
    const { sent, container } = await openYear('adjustments', {
      more: { [`PATCH ${YEAR_AT}`]: { body: corporateYear() } },
    });
    expect(text('corp-option-FINES')).toContain('Защо FINES');
    expect(text('corp-option-FINES')).toContain('чл. 1');
    expect(text('corp-option-FINES')).toContain('още не е потвърдено');
    expect(hierarchyProblems(container)).toEqual([]);
    click('corp-group-RECALCULATED');
    expect(text('corp-option-DEPRECIATION')).toContain('не се въвежда тук');
    expect(dom.queryByTestId('corp-add-DEPRECIATION-INCREASE')).toBeNull();
    click('corp-group-TEMPORARY');
    click('corp-add-UNPAID-DECREASE');
    expect(text('corp-adjustments-adjustments-1')).toContain('Намалява: Корекция UNPAID');
    click('corp-adjustments-submit');
    expect(text('corp-adjustments-wrong')).toContain('Сума');
    expect(written(sent, 'PATCH')).toBeUndefined();
    typeIn('corp-adjustments-adjustments-1-amount', '20,5');
    click('corp-adjustments-adjustments-0-remove');
    click('corp-adjustments-submit');
    await waitFor(() => {
      expect(written(sent, 'PATCH')?.body).toEqual({
        adjustments: [{ code: 'UNPAID', direction: 'DECREASE', amount: '20.50', ref: null }],
      });
    });
  });

  it('puts accounting and tax depreciation side by side', async () => {
    await openYear('assets');
    const table = text('corp-depreciation');
    expect(table).toContain('Счетоводна');
    expect(table).toContain('100,00');
    expect(table).toContain('150,00');
    expect(table).toMatch(/[-−]50,00/);
    expect(dom.queryByTestId('corp-assets-assets-0-limitedYears')).toBeNull();
    click('corp-assets-assets-0-category-VI');
    expect(dom.getByTestId('corp-assets-assets-0-limitedYears')).toBeTruthy();
  });

  it('keeps what was typed when the same asset is refused twice over', async () => {
    await openYear('assets', {
      more: {
        [`PATCH ${YEAR_AT}`]: refusal(422, 'validation_failed', {
          errors: [{ field: 'assets', code: 'duplicate' }],
        }),
      },
    });
    typeIn('corp-assets-assets-0-ref', 'Лаптоп');
    expect(text('corp-assets-unsaved')).toContain('незапазени');
    click('corp-assets-submit');
    await waitFor(() => {
      expect(text('corp-assets-notice')).toContain('два пъти');
    });
    expect(dom.getByTestId<HTMLInputElement>('corp-assets-assets-0-ref').value).toBe('Лаптоп');
  });

  it('locks the forms of a year in review', async () => {
    await openYear('figures', { view: yearView({ year: corporateYear('checked', []) }) });
    expect(dom.queryByTestId('corp-figures-submit')).toBeNull();
    expect(text('corp-figures-kind-entityKind')).toContain('Дружество');
  });

  it('shows the registers after the year above their forms', async () => {
    const result = corporateResult({
      losses: [
        {
          year: 2024,
          foreign: false,
          open: '30.00',
          used: '30.00',
          left: '0.00',
          expired: false,
          usableUntil: 2029,
        },
      ],
      differences: [
        {
          code: 'UNPAID',
          name: { bg: 'Неизплатени', en: 'Unpaid' },
          opening: '20.00',
          added: '5.00',
          reversed: '0.00',
          closing: '25.00',
        },
      ],
    });
    await openYear('losses', { view: yearView({ result }) });
    expect(text('corp-loss-table')).toContain('2029');
    expect(text('corp-difference-table')).toContain('25,00');
  });

  it('asks for kilometres only when the private share is found by them', async () => {
    await openYear('expenses');
    click('corp-expenses-personalUse-add');
    expect(dom.queryByTestId('corp-expenses-personalUse-0-privateUnits')).toBeNull();
    click('corp-expenses-personalUse-0-method-UNITS');
    expect(dom.getByTestId('corp-expenses-personalUse-0-privateUnits')).toBeTruthy();
  });

  it('offers the flat share only for an asset the act gives one for', async () => {
    await openYear('expenses');
    click('corp-expenses-personalUse-add');
    click('corp-expenses-personalUse-0-kind-vehicle');
    click('corp-expenses-personalUse-0-method-FLAT');
    click('corp-expenses-personalUse-0-kind-real_estate');
    expect(dom.queryByTestId('corp-expenses-personalUse-0-method-FLAT')).toBeNull();
    expect(dom.queryByTestId('corp-expenses-personalUse-0-privateUnits')).toBeNull();
    click('corp-expenses-personalUse-0-method-UNITS');
    expect(dom.getByTestId('corp-expenses-personalUse-0-privateUnits')).toBeTruthy();
  });
});

describe('the checks nobody stores on screen', () => {
  it('warns that a forecast is too low and until when it can be changed', async () => {
    const { sent } = await openYear('advances', {
      more: { [`POST ${BASE}/advances`]: { body: advancesAnswer } },
    });
    expect(text('corp-forecast-notStored')).toContain('не се пази');
    typeIn('corp-forecast-forecast-forecastProfit', '600');
    click('corp-forecast-submit');
    await waitFor(() => dom.getByTestId('corp-review'));
    expect(text('corp-review')).toContain('твърде ниска');
    expect(text('corp-review')).toContain('16.11.2026');
    expect(text('corp-instalment-table')).toContain('15,00');
    const asked = written(sent, 'POST');
    expect(asked?.path).toBe(`${BASE}/advances?year=2026`);
    expect(asked?.body).toMatchObject({ entityKind: 'company', expectedProfit: '1300.00' });
  });

  it('shows the tax on a dividend, the net amount and the last day of the quarter', async () => {
    const { sent } = await openYear('dividends', {
      more: { [`POST ${BASE}/withholding`]: { body: withholdingAnswer } },
    });
    click('corp-dividends-payments-add');
    click('corp-dividends-payments-0-kind-dividend');
    typeIn('corp-dividends-payments-0-date', '30.6.2026');
    typeIn('corp-dividends-payments-0-amount', '1000');
    click('corp-dividends-submit');
    await waitFor(() => dom.getByTestId('corp-withholding-table'));
    expect(text('corp-withholding-table')).toContain('950,00');
    expect(text('corp-withholding')).toContain('31.07.2026');
    expect(text('corp-withholding')).toContain('4001');
    expect(text('corp-withholding-yearly')).toContain('31.03.2027');
    expect(written(sent, 'POST')?.body).toMatchObject({ payments: [{ ref: '1' }] });
  });

  it('says the size and whether an audit is compulsory', async () => {
    await openYear('size', { more: { [`POST ${BASE}/size`]: { body: sizeAnswer } } });
    typeIn('corp-size-years-0-assets', '100');
    typeIn('corp-size-years-0-staff', '3');
    click('corp-size-submit');
    await waitFor(() => dom.getByTestId('corp-size-name'));
    expect(text('corp-size-name')).toBe('Малко предприятие');
    expect(text('corp-audit')).toContain('не подлежи');
  });
});

describe('the working paper', () => {
  it('names every line with its base, rule and mark, and prints', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    await openYear('paper');
    const fines = text('corp-line-INCREASES-FINES');
    expect(fines).toContain('Ред FINES: акт 1');
    expect(fines).toContain('Обяснение FINES');
    expect(fines).toContain('още не е потвърдено');
    expect(text('corp-line-ACCOUNTS-INCOME')).toContain('въведено от човек');
    expect(text('corp-line-TAX-TAX')).toContain('10%');
    await waitFor(() => {
      expect(text('corp-paper-heading')).toBe(
        'Sample Company Ltd, Корпоративен данък за 2026\u00a0г.',
      );
    });
    expect(text('corp-paper-note')).toContain('Файл не се създава.');
    expect(text('corp-basis')).toContain('2026.5.0');
    click('corp-paper-print');
    expect(print).toHaveBeenCalled();
  });

  it('keeps the paper of every close in the history', async () => {
    const close: CorporateSnapshot = {
      revision: 1,
      packVersion: '2026.5.0',
      packChecksum: 'abc',
      currency: 'EUR',
      totalDue: '130.00',
      checksum: 'def',
      closedAt: '2027-03-20T10:00:00Z',
      closedBy: MEMBER,
    };
    const lines = [
      { at: '2027-02-01T10:00:00Z', actorId: MEMBER, from: null, to: 'open', note: null },
      { at: '2027-03-20T10:00:00Z', actorId: MEMBER, from: 'approved', to: 'closed', note: null },
    ];
    await openYear('history', {
      view: yearView({ year: corporateYear('closed', []) }),
      more: {
        [`GET ${YEAR_AT}/history`]: { body: { items: lines, nextCursor: null } },
        [`GET ${YEAR_AT}/snapshots`]: { body: { items: [close], nextCursor: null } },
        [`GET ${YEAR_AT}/snapshots/1`]: {
          body: { snapshot: close, year: yearData(), result: corporateResult() },
        },
      },
    });
    await waitFor(() => dom.getByTestId('corp-close-1'));
    expect(text('corp-history-lines')).toMatch(/Приключена.*Отворена/);
    click('corp-close-open-1');
    await waitFor(() => dom.getByTestId('corp-paper'));
    expect(text('corp-paper-heading')).toContain('приключване 1');
    click('corp-close-back');
    await waitFor(() => dom.getByTestId('corp-close-1'));
  });
});

/** What stands in a field of the statements. */
const statement = (name: string) =>
  dom.getByTestId<HTMLInputElement>(`corp-figures-statements-${name}`).value;

describe('with the books of the company', () => {
  const BOOKS = `GET ${V1}/books/year-figures?`;
  const posted = {
    ...figures,
    income: '5000.00',
    expense: '3900.00',
    tags: [
      { tag: 'fine' as const, amount: '20.00', accounts: ['609'] },
      { tag: 'income_tax' as const, amount: '100.00', accounts: ['651'] },
    ],
  };
  beforeEach(() => {
    setFlagOverride('firm.bookkeeping', true);
  });
  afterEach(() => {
    setFlagOverride('firm.bookkeeping', undefined);
  });

  it('fills in income and expenses without the company tax, and only when asked', async () => {
    const { sent, onSection } = await openYear('figures', {
      more: { [BOOKS]: { body: posted } },
    });
    await waitFor(() => dom.getByTestId('corp-books'));
    expect(text('corp-books-expenses')).toMatch(/3\s?800,00/);
    typeIn('corp-figures-statements-netSales', '4000');
    click('corp-books-fill');
    expect(['income', 'expenses', 'netSales'].map(statement)).toEqual([
      '5000,00',
      '3800,00',
      '4000',
    ]);
    expect(sent.every((c) => c.method === 'GET')).toBe(true);
    click('corp-books-fine');
    expect(onSection).toHaveBeenCalledWith('adjustments');
  });

  it('says nothing while no entry is posted or the books do not answer', async () => {
    const none = { ...figures, income: '0.00', expense: '0.00', tags: [] };
    const { sent } = await openYear('figures', { more: { [BOOKS]: { body: none } } });
    await waitFor(() => {
      expect(sent.some((c) => c.path.includes('/books/year-figures'))).toBe(true);
    });
    expect(dom.queryByTestId('corp-books')).toBeNull();
  });
});
