// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor, within } from '@testing-library/react';
import { createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VatMonthScreen,
  type VatSection,
} from '../src/features/firm/vat/components/VatMonthScreen';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { createFakePlatform } from '../src/platform/testing';
import { record } from './firmFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import {
  ACCOUNTANT,
  ENTITY,
  OTHER,
  PERIOD,
  V1,
  VAT_NUMBER,
  click,
  computed,
  entry,
  entryId,
  finding,
  monthAnswers,
  monthView,
  period,
  refusal,
  renderVat,
  typeIn,
  vatBff,
} from './vatFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn(), setParams: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const setWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  fireEvent(window, new Event('resize'));
};

function Month({ start }: Readonly<{ start: VatSection }>) {
  const [section, setSection] = useState(start);
  return <VatMonthScreen id={PERIOD} section={section} onSection={setSection} />;
}

const show = (start: VatSection = 'overview', options: Parameters<typeof renderVat>[1] = {}) =>
  renderVat(<Month start={start} />, options);

const text = (id: string) => dom.getByTestId(id).textContent;
const valueOf = (id: string) => dom.getByTestId<HTMLInputElement>(id).value;
const rowsFrom = (from: number) => Array.from({ length: 200 }, (_, i) => entry(from + i));

beforeEach(() => {
  setFlagOverride('firm.accounting', true);
  setWidth(1280);
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  setFlagOverride('firm.accounting', undefined);
  setWidth(0);
});

describe('one VAT month', () => {
  it('says the result, the last day and that nothing is submitted, and names the next step', async () => {
    vatBff(monthAnswers());
    const { container } = show();
    await waitFor(() => dom.getByTestId('vat-outcome'));
    expect(text('vat-outcome')).toContain('20');
    expect(text('vat-due')).toContain('14');
    expect(text('vat-due')).toContain('не е потвърдено');
    expect(text('vat-not-submitted')).toContain('не подава');
    expect(dom.getByTestId('vat-no-blockers')).toBeTruthy();
    expect(dom.getByTestId('vat-move-check')).toBeTruthy();
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('is closed with a reason when the flag is off or the member may not read it', () => {
    const sent = vatBff(monthAnswers());
    setFlagOverride('firm.accounting', false);
    const first = show();
    expect(dom.getByTestId('vat-off')).toBeTruthy();
    first.unmount();
    setFlagOverride('firm.accounting', true);
    show('overview', { permissions: ['firm.read'] });
    expect(dom.getByTestId('vat-forbidden')).toBeTruthy();
    expect(sent.filter((c) => c.path.includes('/vat/'))).toEqual([]);
  });

  it('offers to try again when it cannot be read', async () => {
    const answers = monthAnswers();
    let down = true;
    const view = answers[`GET ${V1}/vat/periods/${PERIOD}/view`];
    vatBff({
      ...answers,
      [`GET ${V1}/vat/periods/${PERIOD}/view`]: () =>
        down ? refusal(503, 'service_unavailable') : (view as { body: unknown }),
    });
    show();
    await waitFor(() => dom.getByTestId('firm-error'));
    down = false;
    click('firm-retry');
    await waitFor(() => dom.getByTestId('vat-outcome'));
    expect(dom.queryByTestId('firm-error')).toBeNull();
  });

  it('moves with the version it was read with', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`POST ${V1}/vat/periods/${PERIOD}/transitions`]: { body: period('checked') },
    });
    show();
    await waitFor(() => dom.getByTestId('vat-move-check'));
    click('vat-move-check');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'POST')).toBe(true);
    });
    const move = sent.find((c) => c.method === 'POST');
    expect(move?.body).toMatchObject({ to: 'checked' });
    expect(move?.headers.get('if-match')).toBe('"4"');
    await waitFor(() => {
      expect(sent.filter((c) => c.path.endsWith('/view'))).toHaveLength(2);
    });
  });

  it('shows why a member cannot do a step, and asks before going back', async () => {
    const checked = period('checked', [['back_to_open', 'open']], {
      checked: { by: OTHER, at: '2026-12-05T10:00:00Z' },
    });
    vatBff(monthAnswers(monthView({ period: checked })));
    const { container } = show('overview', { permissions: ACCOUNTANT });
    await waitFor(() => dom.getByTestId('vat-move-blocked-approve'));
    expect(text('vat-move-blocked-approve')).toContain('право');
    expect(dom.queryByTestId('vat-move-approve')).toBeNull();
    expect(dangerWithoutConfirm(container)).toEqual([]);
  });

  it('asks for the incoming number before it is marked as filed', async () => {
    const sent = vatBff({
      ...monthAnswers(monthView({ period: period('closed', [['file', 'filed']]) })),
      [`POST ${V1}/vat/periods/${PERIOD}/transitions`]: { body: period('filed') },
    });
    show();
    await waitFor(() => dom.getByTestId('vat-move-file'));
    click('vat-move-file');
    click('vat-move-yes-file');
    expect(sent.some((c) => c.method === 'POST')).toBe(false);
    typeIn('vat-move-incomingNumber', 'IN-1');
    typeIn('vat-move-filedOn', '14.12.2025');
    click('vat-move-yes-file');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'POST')).toBe(true);
    });
    expect(sent.find((c) => c.method === 'POST')?.body).toMatchObject({
      to: 'filed',
      input: { incomingNumber: 'IN-1', filedOn: '2025-12-14' },
    });
  });
});

describe('a ledger', () => {
  it('is a table with headings, sums and rows; a pressed row opens beside it', async () => {
    vatBff(monthAnswers(monthView(), { sales: [entry(1), entry(2, { duplicates: 1 }, 'draft')] }));
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-row-${entryId(1)}`));
    const table = dom.getByRole('table');
    expect(table.getAttribute('aria-rowcount')).toBe('2');
    expect(within(table).getAllByRole('columnheader').length).toBeGreaterThan(8);
    expect(text('vat-total-11')).toContain('100');
    expect(text(`vat-row-${entryId(2)}`)).toContain('Може да е повторен');
    click(`vat-open-${entryId(1)}`);
    await waitFor(() => dom.getByTestId('vat-row-sheet'));
    expect(valueOf('vat-edit-documentNumber')).toBe('INV-1');
  });

  it('saves the typed row with Enter and empties it for the next', async () => {
    const sent = vatBff({ ...monthAnswers(), [`POST ${V1}/vat/entries`]: { body: entry(9) } });
    show('sales');
    await waitFor(() => dom.getByTestId('vat-new-save'));
    click('vat-new-save');
    expect(sent.some((c) => c.method === 'POST')).toBe(false);
    typeIn('vat-new-documentType', '01');
    typeIn('vat-new-documentNumber', '42');
    typeIn('vat-new-amount-11', '100,5');
    fireEvent.keyDown(dom.getByTestId('vat-new-amount-11'), { key: 'Enter' });
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'POST')).toBe(true);
    });
    const post = sent.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({
      periodId: PERIOD,
      ledger: 'sales',
      documentNumber: '42',
      amounts: { '9': '100.50', '11': '100.50' },
    });
    expect(post?.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => {
      expect(valueOf('vat-new-documentNumber')).toBe('');
    });
    expect(valueOf('vat-new-documentType')).toBe('01');
  });

  it('keeps a row that looks like a repeat until the person has looked', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`POST ${V1}/vat/entries`]: ({ body }) =>
        (body as { acceptDuplicate?: boolean }).acceptDuplicate
          ? { body: entry(9) }
          : refusal(409, 'duplicate_entry'),
    });
    show('sales');
    await waitFor(() => dom.getByTestId('vat-new-save'));
    typeIn('vat-new-documentType', '01');
    click('vat-new-save');
    await waitFor(() => dom.getByTestId('vat-entry-twin'));
    click('vat-entry-twin');
    await waitFor(() => {
      expect(sent.filter((c) => c.method === 'POST')).toHaveLength(2);
    });
    await waitFor(() => {
      expect(dom.queryByTestId('vat-entry-twin')).toBeNull();
    });
  });

  it('reads the next page when asked and draws only part of a long ledger', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`GET ${V1}/vat/entries?`]: ({ path }) => ({
        body: path.includes('cursor=')
          ? { items: rowsFrom(201), nextCursor: null }
          : { items: rowsFrom(1), nextCursor: 'c2' },
      }),
    });
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-row-${entryId(1)}`));
    expect(dom.getAllByTestId(/^vat-row-0/).length).toBeLessThan(200);
    if (dom.queryByTestId('vat-more')) click('vat-more');
    await waitFor(() => {
      expect(sent.some((c) => c.path.includes('cursor=c2'))).toBe(true);
    });
  });

  it('filters by asking the service, and says when nothing matches', async () => {
    const sent = vatBff(monthAnswers());
    show('sales');
    await waitFor(() => dom.getByTestId('vat-ledger-empty'));
    expect(text('vat-ledger-empty')).toContain('Още няма продажби');
    click('vat-filter-draft');
    await waitFor(() => {
      expect(sent.some((c) => c.path.includes('status=draft'))).toBe(true);
    });
    await waitFor(() => {
      expect(text('vat-ledger-empty')).toContain('с тези филтри');
    });
    expect(dom.getByTestId('vat-filter-draft').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the rows of a ledger', () => {
  it('changes many rows at once and says how many were not', async () => {
    const sent = vatBff({
      ...monthAnswers(monthView(), { sales: [entry(1), entry(2)] }),
      [`POST ${V1}/vat/periods/${PERIOD}/entries/bulk`]: {
        body: { done: 1, failed: 1, items: [] },
      },
    });
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-select-${entryId(1)}`));
    click('vat-select-all');
    expect(dom.getByTestId(`vat-select-${entryId(2)}`).getAttribute('aria-checked')).toBe('true');
    click('vat-bulk-mark_ready');
    await waitFor(() => dom.getByTestId('vat-bulk-result'));
    expect(text('vat-bulk-result')).toMatch(/1.*1/);
    expect(sent.find((c) => c.method === 'POST')?.body).toMatchObject({
      action: 'mark_ready',
      ids: [entryId(1), entryId(2)],
    });
  });

  it('is only for reading once the month is not open', async () => {
    const closed = monthView({ period: period('closed', []) });
    vatBff(monthAnswers(closed, { sales: [entry(1)] }));
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-row-${entryId(1)}`));
    expect(dom.queryByTestId('vat-new-save')).toBeNull();
    expect(dom.queryByTestId('vat-from-file')).toBeNull();
    click(`vat-open-${entryId(1)}`);
    await waitFor(() => dom.getByTestId('vat-entry-locked'));
    expect(dom.queryByTestId('vat-entry-save')).toBeNull();
  });

  it('is a list of cards on a phone, and a row replaces the list', async () => {
    setWidth(390);
    vatBff(monthAnswers(monthView(), { sales: [entry(1)] }));
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-open-${entryId(1)}`));
    expect(dom.queryByTestId('vat-table')).toBeNull();
    click(`vat-open-${entryId(1)}`);
    await waitFor(() => dom.getByTestId('vat-entry-form'));
    expect(dom.queryByTestId('vat-cards')).toBeNull();
    click('vat-row-back');
    await waitFor(() => dom.getByTestId('vat-cards'));
  });
});

describe('a row proposed from a document', () => {
  const proposed = entry(
    1,
    {
      source: 'document',
      documentId: '00000000-0000-4000-8000-0000000000f9',
      needsPerson: ['credit_decision', 'something_new'],
    },
    'draft',
  );

  it('says what to decide, links to the document, and is saved with only the change', async () => {
    const sent = vatBff({
      ...monthAnswers(monthView(), { sales: [proposed] }),
      [`PATCH ${V1}/vat/entries/${entryId(1)}`]: { body: proposed },
    });
    show('sales');
    await waitFor(() => dom.getByTestId(`vat-open-${entryId(1)}`));
    click(`vat-open-${entryId(1)}`);
    await waitFor(() => dom.getByTestId('vat-entry-reasons'));
    expect(text('vat-entry-reasons')).toContain('данъчен кредит');
    expect(text('vat-entry-reasons')).not.toContain('something_new');
    expect(dom.getByTestId('vat-entry-document')).toBeTruthy();
    typeIn('vat-edit-amount-11', '90');
    click('vat-entry-save');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'PATCH')).toBe(true);
    });
    const patch = sent.find((c) => c.method === 'PATCH');
    expect(patch?.body).toEqual({ amounts: { '9': '90.00', '11': '90.00' } });
    expect(patch?.headers.get('if-match')).toBe('"2"');
    await waitFor(() => {
      expect(dom.queryByTestId('vat-row-sheet')).toBeNull();
    });
  });
});

describe('the checks', () => {
  const blocked = monthView({
    missing: [{ code: 'draft_entries', count: 2, blocking: true }],
    return: computed({
      blocked: true,
      findings: [
        finding({ code: 'w' }),
        finding({
          code: 'b',
          severity: 'blocks_filing',
          ledger: 'sales',
          row: 1,
          entryId: entryId(1),
        }),
      ],
      verify: [
        { key: 'v1', text: { bg: 'Непотвърдено правило', en: 'Unconfirmed rule' } },
      ] as never,
      notChecked: [{ key: 'n1', text: { bg: 'Не е проверено това', en: 'Not checked' } }] as never,
    }),
  });

  it('put what blocks first and say what is unconfirmed and unchecked', async () => {
    vatBff(monthAnswers(blocked));
    show('checks');
    await waitFor(() => dom.getByTestId('vat-verify-list'));
    expect(text('vat-verify-list')).toContain('Непотвърдено правило');
    expect(text('vat-not-checked-list')).toContain('Не е проверено това');
    expect(text('sheet-tab-checks')).toContain('2');
    const page = document.body.textContent;
    expect(page.indexOf('Пречи')).toBeLessThan(page.indexOf('За внимание'));
  });

  it('a finding opens its row in its ledger', async () => {
    vatBff({
      ...monthAnswers(blocked, { sales: [entry(1)] }),
      [`GET ${V1}/vat/entries/${entryId(1)}`]: { body: entry(1) },
    });
    show('checks');
    await waitFor(() => dom.getByText('Отвори реда'));
    fireEvent.click(dom.getByText('Отвори реда'));
    await waitFor(() => dom.getByTestId('vat-row-sheet'));
    expect(dom.getByTestId('vat-ledger-sales')).toBeTruthy();
  });

  it('do not say the month is clean when the engine did not answer', async () => {
    vatBff(monthAnswers(monthView({ return: null, engineProblem: 'engine_unavailable' })));
    show('checks');
    await waitFor(() => dom.getByTestId('vat-engine-retry'));
    expect(dom.queryByText('Проверките не намират грешки.')).toBeNull();
  });
});

describe('the return and VIES', () => {
  it('explains an amount on demand and marks a rule that is not confirmed', async () => {
    vatBff(monthAnswers());
    show('return');
    await waitFor(() => dom.getByTestId('vat-cell-21'));
    expect(dom.queryByTestId('vat-cell-why-21')).toBeNull();
    click('vat-cell-21');
    expect(text('vat-cell-why-21')).toContain('Сбор за 21');
    expect(dom.getByTestId('vat-cell-21').getAttribute('aria-expanded')).toBe('true');
    expect(text('vat-cell-21')).toContain('не е потвърдено');
  });

  it('saves the entered amounts, and refuses what is no amount', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`PATCH ${V1}/vat/periods/${PERIOD}`]: { body: period() },
    });
    show('return');
    await waitFor(() => dom.getByTestId('vat-entered-33'));
    typeIn('vat-entered-33', 'x');
    click('vat-entered-save');
    expect(sent.some((c) => c.method === 'PATCH')).toBe(false);
    typeIn('vat-entered-33', '0,85');
    click('vat-entered-save');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'PATCH')).toBe(true);
    });
    expect(sent.find((c) => c.method === 'PATCH')?.body).toEqual({
      enteredCells: { '33': '0.85' },
      carriedCredit: null,
      carriedCreditMonth: null,
    });
  });

  it('sends the month a carried credit is from, and refuses one that is not earlier', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`PATCH ${V1}/vat/periods/${PERIOD}`]: { body: period() },
    });
    show('return');
    await waitFor(() => dom.getByTestId('vat-entered-credit-month'));
    typeIn('vat-entered-credit', '700');
    typeIn('vat-entered-credit-month', '12.2099');
    click('vat-entered-save');
    expect(sent.some((c) => c.method === 'PATCH')).toBe(false);
    typeIn('vat-entered-credit-month', '1.2020');
    click('vat-entered-save');
    await waitFor(() => {
      expect(sent.some((c) => c.method === 'PATCH')).toBe(true);
    });
    expect(sent.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      carriedCredit: '700.00',
      carriedCreditMonth: '2020-01',
    });
  });

  it('lists the partners of a VIES declaration', async () => {
    const vies = [
      {
        number: 1,
        partnerVatNumber: 'DE000000000',
        goods: '10.00',
        triangular: '0.00',
        services: '5.00',
      },
    ];
    vatBff(monthAnswers(monthView({ return: computed({ viesRequired: true, vies: vies }) })));
    show('vies');
    await waitFor(() => dom.getByTestId('vat-vies-table'));
    expect(text('vat-vies-table')).toContain('DE000000000');
  });
});

describe('files and history', () => {
  it('saves a file of the last close and says who submits', async () => {
    const files = [{ name: 'DEKLAR.TXT', records: 1, bytes: 10, sha256: 'x' }];
    const at = '2026-12-10T10:00:00Z';
    const items = [1, 2].map((revision) => ({ revision, closedAt: at, closedBy: OTHER, files }));
    vatBff({
      ...monthAnswers(),
      [`GET ${V1}/vat/periods/${PERIOD}/snapshots`]: { body: { items } },
      [`GET ${V1}/vat/periods/${PERIOD}/snapshots/2/files/DEKLAR.TXT`]: { body: {} },
    });
    const platform = createFakePlatform();
    show('files', { platform });
    await waitFor(() => dom.getByTestId('vat-snapshot-2'));
    expect(dom.queryByTestId('vat-snapshot-1')).toBeNull();
    expect(text('vat-files-submit')).toContain('не подава');
    click('vat-file-2-DEKLAR.TXT');
    await waitFor(() => {
      expect(platform.calls).toContain('files.saveBlob:DEKLAR.TXT');
    });
    click('vat-files-older');
    expect(dom.getByTestId('vat-snapshot-1')).toBeTruthy();
  });

  it('tells what happened in words, with the reason of a reopening', async () => {
    const line = { actorId: OTHER, kind: 'transition', version: 1 };
    const items = [
      { ...line, at: '2026-12-01T10:00:00Z', to: 'open' },
      { ...line, at: '2026-12-02T10:00:00Z', to: 'closed' },
      { ...line, at: '2026-12-03T10:00:00Z', to: 'open', note: 'Late invoice' },
    ];
    vatBff({
      ...monthAnswers(),
      [`GET ${V1}/vat/periods/${PERIOD}/history`]: { body: { items, nextCursor: null } },
    });
    show('history');
    await waitFor(() => dom.getByTestId('vat-history-lines'));
    const shown = text('vat-history-lines');
    expect(shown.indexOf('Late invoice')).toBeLessThan(shown.indexOf('Приключен'));
    expect(shown).not.toContain('closed');
  });
});

const sums = (now: string, after: string) => ({
  rowsInFile: 1,
  alreadyThere: 1,
  now: { rows: 1, totals: { '11': now } },
  after: { rows: 2, totals: { '11': after } },
  rows: [
    {
      number: 1,
      documentType: '01',
      documentNumber: '42',
      documentDate: '2026-11-05',
      partnerId: null,
      partnerName: 'Sample Trade Ltd',
      amounts: { '11': '10.00' },
      alreadyThere: true,
    },
  ],
});
const nothing = {
  rowsInFile: 0,
  alreadyThere: 0,
  now: { rows: 0, totals: {} },
  after: { rows: 0, totals: {} },
  rows: [],
};

const preview = (refusals: string[] = []) => ({
  period: '2026-11',
  vatNumber: VAT_NUMBER,
  registrantName: 'Sample Company Ltd',
  refusals,
  comparedAll: false,
  sales: sums('100.00', '110.00'),
  purchases: nothing,
  findings: [],
});

/** A platform whose file picker answers with one ledger file. */
function picking(read = () => Promise.resolve(new TextEncoder().encode('data').buffer)) {
  const platform = createFakePlatform();
  platform.next.pickedFiles = [
    { name: 'PRODAGBI.TXT', size: 4, mimeType: 'text/plain', blob: { arrayBuffer: read } },
  ] as never;
  return platform;
}

describe('ledgers from another program', () => {
  it('show what the month becomes before anything is stored', async () => {
    const sent = vatBff({
      ...monthAnswers(),
      [`POST ${V1}/vat/periods/${PERIOD}/imports/preview`]: { body: preview() },
      [`POST ${V1}/vat/periods/${PERIOD}/imports`]: {
        body: { entries: 1, duplicates: 1, findings: [] },
      },
    });
    show('sales', { platform: picking() });
    await waitFor(() => dom.getByTestId('vat-from-file'));
    click('vat-from-file');
    click('vat-import-pick');
    await waitFor(() => dom.getByTestId('vat-import-preview'));
    expect(text('vat-import-sales-now-11')).toContain('100');
    expect(text('vat-import-sales-after-11')).toContain('110');
    expect(dom.getByTestId('vat-import-sales-twins')).toBeTruthy();
    expect(dom.getByTestId('vat-import-purchases-none')).toBeTruthy();
    expect(dom.getByTestId('vat-import-partial')).toBeTruthy();
    expect(sent.filter((c) => c.path.endsWith('/imports'))).toEqual([]);
    click('vat-import-confirm');
    await waitFor(() => dom.getByTestId('vat-import-done'));
    expect(sent.filter((c) => c.path.endsWith('/imports'))).toHaveLength(1);
  });

  it('cannot be added when they are for another month', async () => {
    vatBff({
      ...monthAnswers(),
      [`POST ${V1}/vat/periods/${PERIOD}/imports/preview`]: { body: preview(['other_period']) },
    });
    show('sales', { platform: picking() });
    await waitFor(() => dom.getByTestId('vat-from-file'));
    click('vat-from-file');
    click('vat-import-pick');
    await waitFor(() => dom.getByTestId('vat-import-refused-other_period'));
    expect(dom.queryByTestId('vat-import-confirm')).toBeNull();
  });
});

describe('a row from a document of the client', () => {
  it('is proposed by the rules first and stored only after', async () => {
    const posted = {
      rows: [
        {
          fields: {
            ledger: 'sales',
            documentType: '01',
            amounts: { '11': '100.00', '12': '20.00' },
          },
          reasons: [{ bg: 'Продажба с данък', en: 'Sale with VAT' }],
          legalRefs: ['чл. 66'],
          verify: true,
        },
      ],
      personReasons: [],
      entries: [],
    };
    const file = record({
      id: 'f1',
      type: 'file',
      data: { name: 'invoice.pdf', entityId: ENTITY },
    });
    const sent = vatBff({
      ...monthAnswers(),
      [`POST ${V1}/vat/periods/${PERIOD}/postings`]: { body: posted },
    });
    const list = vi.fn((type: string) =>
      Promise.resolve({ items: type === 'files' ? [file] : [], nextCursor: null }),
    );
    const fileVersions = vi.fn(() => Promise.resolve({ items: [{ number: 3 }] }));
    show('sales', { api: { list, fileVersions } as never });
    await waitFor(() => dom.getByTestId('vat-from-document'));
    click('vat-from-document');
    await waitFor(() => dom.getByText('invoice.pdf'));
    click('vat-posting-propose');
    expect(dom.getByTestId('vat-posting-choose')).toBeTruthy();
    fireEvent.click(dom.getByText('invoice.pdf'));
    typeIn('vat-posting-documentNumber', '42');
    typeIn('vat-posting-documentDate', '5.11.2026');
    typeIn('vat-posting-base-0', '100');
    click('vat-posting-propose');
    await waitFor(() => dom.getByTestId('vat-posting-proposal'));
    expect(text('vat-posting-proposal')).toContain('Продажба с данък');
    expect(text('vat-posting-proposal')).toContain('не е потвърдено');
    expect(sent.at(-1)?.body).toMatchObject({ dryRun: true });
    expect(sent.at(-1)?.body).toMatchObject({
      documentId: 'f1',
      documentVersion: 3,
      side: 'SELLER',
    });
    click('vat-posting-store');
    await waitFor(() => dom.getByTestId('vat-ledger-sales'));
    const stored = sent.filter((c) => c.path.includes('/postings')).at(-1);
    expect(stored?.body).toMatchObject({ dryRun: false });
    expect(stored?.headers.get('idempotency-key')).toBeTruthy();
  });
});

describe('files that cannot be opened', () => {
  it('leave a sentence, not silence', async () => {
    vatBff(monthAnswers());
    show('sales', { platform: picking(() => Promise.reject(new Error('gone'))) });
    await waitFor(() => dom.getByTestId('vat-from-file'));
    click('vat-from-file');
    click('vat-import-pick');
    await waitFor(() => dom.getByTestId('vat-import-refused'));
    expect(text('vat-import-refused')).toContain('не може да се отвори');
  });
});
