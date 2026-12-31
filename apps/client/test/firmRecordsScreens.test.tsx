// @vitest-environment jsdom
import type { NotificationPreferences, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { AccessLogScreen } from '../src/features/firm/components/AccessLogScreen';
import { AmlScreen } from '../src/features/firm/components/AmlScreen';
import { BillingScreen } from '../src/features/firm/components/BillingScreen';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import { IntakeScreen } from '../src/features/firm/components/IntakeScreen';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { NotificationsScreen } from '../src/features/firm/components/NotificationsScreen';
import { NraScreen } from '../src/features/firm/components/NraScreen';
import { PenaltiesScreen } from '../src/features/firm/components/PenaltiesScreen';
import { TemplatesScreen } from '../src/features/firm/components/TemplatesScreen';
import { TimeScreen } from '../src/features/firm/components/TimeScreen';
import { isoDay } from '../src/i18n/dates';
import { isoWeekOf, timeStatusText, weekDays } from '../src/features/firm/model/time';
import { copy } from '../src/i18n/copy';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { MEMBER, fakeApi, me, record, renderFirm } from './firmFixtures';

// Only the date is fixed, so a test gives the same result on any day and at any hour; timers stay real.
function fixTheDate() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
}
fixTheDate();

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
  // A test that faked the timers gets real ones back, and the date is fixed again: the constants below were made
  // on the fixed day, so a screen that reads the real day would disagree with them once the week changes.
  vi.useRealTimers();
  fixTheDate();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
// test-quality: allow-sleep shared settle helper: the screen reads mocked requests with no event that marks the end, a short real wait lets them finish
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const move = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}) }) as RecordAction;
const open = vi.fn();

const client = record({ id: 'c1', data: { name: 'Client One' }, status: status('client') });
const entity = record({
  id: 'e1',
  data: { name: 'Example Ltd', clientId: 'c1' },
  status: status('active'),
});

/** A fake list: answers by record type (the first page of files also has folders), anything else is empty. */
function lists(
  byType: Record<string, RecordEnvelope[]>,
  over: Partial<FirmApi> = {},
  folders: unknown[] = [],
) {
  const list = vi.fn(async (kind: string) => ({
    items: byType[kind] ?? [],
    nextCursor: null,
    ...(kind === 'files' ? { folders } : {}),
  }));
  return fakeApi({ list: list as unknown as FirmApi['list'], ...over });
}

const base = { clients: [client], entities: [entity] };

describe('Documents (AF11)', () => {
  const file = record({
    id: 'f1',
    data: { name: 'november.pdf', kind: 'bank_statements', year: 2026, size: 2048, clientId: 'c1' },
    status: status('received'),
    actions: [move('book', 'booked')],
  });
  const folders = [{ year: 2026, kind: 'bank_statements', count: 1 }];

  it('picks a client and a folder and reads that folder of files', async () => {
    const api = lists({ ...base, files: [file] }, {}, folders);
    renderFirm(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen onOpen={open} />
      </PlatformProvider>,
      api,
    );
    await waitFor(() => dom.getByTestId('doc-client-c1'));
    click('doc-client-c1');
    await waitFor(() => dom.getByTestId('folder-2026-bank_statements'));
    click('folder-2026-bank_statements');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(
        'files',
        expect.objectContaining({ client: 'c1', year: 2026, kind: 'bank_statements' }),
      ),
    );
    await waitFor(() => dom.getByTestId('files-f1'));
    expect(text('files-f1')).toContain('november.pdf');
    expect(text('files-f1')).toContain('2 KB');
    click('files-open-f1');
    expect(open).toHaveBeenCalledWith('files', 'f1');
  });

  it('uploads in three steps: register, send the bytes, complete', async () => {
    const steps: string[] = [];
    const created = {
      ...record({ id: 'new1', data: {}, status: status('uploading') }),
      upload: {
        uploadUrl: 'https://store.example/up',
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
      },
    };
    const create = vi.fn(async () => (steps.push('create'), created));
    const putFileBytes = vi.fn(async () => void steps.push('put'));
    const completeFile = vi.fn(async () => (steps.push('complete'), file));
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('statement.pdf', 'abc', 'application/pdf');
    renderFirm(
      <PlatformProvider adapters={platform}>
        <DocumentsScreen onOpen={open} />
      </PlatformProvider>,
      lists(base, { create, putFileBytes, completeFile } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('doc-client-c1'));
    click('doc-client-c1');
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-done'));
    expect(steps).toEqual(['create', 'put', 'complete']);
    expect(create).toHaveBeenCalledWith('files', {
      clientId: 'c1',
      year: new Date().getUTCFullYear(),
      name: 'statement.pdf',
      contentType: 'application/pdf',
      size: 3,
    });
    expect(putFileBytes).toHaveBeenCalledWith(
      expect.objectContaining({ uploadUrl: 'https://store.example/up' }),
      expect.anything(),
    );
  });

  it('does not send a file the store would refuse', async () => {
    const create = ok(record());
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('notes.txt', 'abc', 'text/plain');
    renderFirm(
      <PlatformProvider adapters={platform}>
        <DocumentsScreen onOpen={open} />
      </PlatformProvider>,
      lists(base, { create } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('doc-client-c1'));
    click('doc-client-c1');
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-refused'));
    expect(text('upload-refused')).toContain('PDF');
    expect(create).not.toHaveBeenCalled();
  });

  it('moves a file to the bin, and the bin lists deleted files without moves', async () => {
    const remove = ok(undefined);
    const api = lists({ ...base, files: [file] }, { remove });
    renderFirm(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen onOpen={open} />
      </PlatformProvider>,
      api,
    );
    await waitFor(() => dom.getByTestId('file-bin-f1'));
    click('file-bin-f1');
    click('confirm-file-bin-f1-yes');
    await waitFor(() => expect(remove).toHaveBeenCalledWith('files', 'f1', 3));
    await settle();
    click('doc-bin');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith('files', expect.objectContaining({ deleted: true })),
    );
    await waitFor(() => expect(dom.queryByTestId('file-bin-f1')).toBeNull());
  });
});

describe('AML files (AF31)', () => {
  const draft = record({
    id: 'a1',
    data: {
      clientId: 'c1',
      rating: 'high',
      checks: [{ key: 'id', done: true }],
      owners: [{ id: 'o1', name: 'Owner One', sharePercent: '60.00' }],
      nextReview: '2027-06-01',
    },
    status: status('draft'),
    actions: [move('submit', 'submitted')],
  });
  const locked = record({
    id: 'a2',
    data: { clientId: 'c1', rating: 'low' },
    status: status('submitted'),
  });

  it('shows the rating, what is missing and the partner rule; the server moves are buttons', async () => {
    const transition = ok(draft);
    renderFirm(
      <AmlScreen onOpen={open} />,
      lists({ ...base, 'aml-files': [draft] }, { transition }),
    );
    await waitFor(() => dom.getByTestId('aml-a1'));
    expect(text('aml-a1')).toContain('Client One');
    expect(text('aml-a1')).toContain('Висок риск');
    expect(text('aml-warn-a1')).toContain('съдружник');
    click('move-a1-submit');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('aml-files', 'a1', 3, { to: 'submitted' }),
    );
  });

  it('ticks a check, and refuses an old register extract before any call', async () => {
    const setAmlCheck = ok(draft);
    renderFirm(
      <AmlScreen onOpen={open} />,
      lists({ ...base, 'aml-files': [draft] }, { setAmlCheck }),
    );
    await waitFor(() => dom.getByTestId('aml-parts-a1'));
    click('aml-parts-a1');
    click('check-ubo-a1');
    await waitFor(() => expect(setAmlCheck).toHaveBeenCalledWith('a1', 'ubo', 3, { done: true }));
    await settle();
    type('evidence-a1', '2020-01-01');
    click('check-reg-a1');
    await waitFor(() => dom.getByTestId('evidence-old-a1'));
    expect(setAmlCheck).toHaveBeenCalledTimes(1);
    type('evidence-a1', isoDay(new Date()));
    click('check-reg-a1');
    await waitFor(() =>
      expect(setAmlCheck).toHaveBeenLastCalledWith('a1', 'reg', 3, {
        done: true,
        evidenceDate: isoDay(new Date()),
      }),
    );
  });

  it('saves the answers and adds an owner after checking the form', async () => {
    const setAmlAnswers = ok(draft);
    const addAmlOwner = ok(draft);
    renderFirm(
      <AmlScreen onOpen={open} />,
      lists({ ...base, 'aml-files': [draft] }, { setAmlAnswers, addAmlOwner }),
    );
    await waitFor(() => dom.getByTestId('aml-parts-a1'));
    click('aml-parts-a1');
    expect(text('owner-form-a1')).toContain('Owner One');
    click('ans-cash-a1-yes');
    click('ans-owners-a1-complex');
    click('ans-save-a1');
    await waitFor(() =>
      expect(setAmlAnswers).toHaveBeenCalledWith('a1', 3, {
        country: 'BG',
        cash: 'yes',
        pep: 'no',
        owners: 'complex',
      }),
    );
    click('owner-add-a1');
    expect(addAmlOwner).not.toHaveBeenCalled();
    type('owner-name-a1', 'New Owner');
    type('owner-share-a1', '40');
    click('owner-add-a1');
    await waitFor(() =>
      expect(addAmlOwner).toHaveBeenCalledWith('a1', 3, {
        name: 'New Owner',
        sharePercent: '40.00',
        control: 'shares',
      }),
    );
  });

  it('a submitted file shows no forms; a partner-only refusal has its own words; a file can be started', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(403, 'partner_only'));
    const create = ok(draft);
    renderFirm(
      <AmlScreen onOpen={open} />,
      lists({ ...base, 'aml-files': [draft, locked] }, { transition, create }),
    );
    await waitFor(() => dom.getByTestId('aml-parts-a2'));
    click('aml-parts-a2');
    expect(text('aml-locked-a2')).toContain('не се променя');
    expect(dom.queryByTestId('answers-a2')).toBeNull();
    click('move-a1-submit');
    await waitFor(() => dom.getByTestId('aml-notice'));
    expect(text('aml-notice')).toContain('Само съдружник');
    click('aml-create');
    expect(create).not.toHaveBeenCalled();
    click('aml-client-c1');
    click('aml-create');
    await waitFor(() => expect(create).toHaveBeenCalledWith('aml-files', { clientId: 'c1' }));
  });
});

describe('Intake forms (AF34)', () => {
  it('lists forms without answers and creates one after checking the key', async () => {
    const form = record({
      id: 'i1',
      data: {
        clientId: 'c1',
        templateKey: 'new_company',
        answers: [{ question: 'q', answer: 'secret' }],
      },
      status: status('sent'),
    });
    const create = ok(form);
    renderFirm(
      <IntakeScreen onOpen={open} />,
      lists({ ...base, 'intake-forms': [form] }, { create }),
    );
    await waitFor(() => dom.getByTestId('intake-i1'));
    expect(text('intake-i1')).toContain('new_company');
    expect(text('intake-i1')).not.toContain('secret');
    click('intake-client-c1');
    type('intake-template', 'New Company');
    click('intake-create');
    await waitFor(() => expect(create).not.toHaveBeenCalled());
    type('intake-template', 'annual_update');
    click('intake-create');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('intake-forms', {
        clientId: 'c1',
        templateKey: 'annual_update',
      }),
    );
  });
});

const money = (amount: string) => ({ amount, currency: 'EUR' });
const issued = record({
  id: 'v1',
  data: {
    number: '0000000012',
    clientId: 'c1',
    period: '2026-11',
    total: money('120.00'),
    paid: money('20.00'),
    dueDate: '2020-01-01',
    lines: [{}],
  },
  status: status('issued'),
  actions: [move('credit', 'credited', ['reason'])],
});
const draftInvoice = record({
  id: 'v2',
  data: { clientId: 'c1', period: '2026-11', total: money('10.00'), lines: [] },
  status: status('draft'),
  actions: [move('issue', 'issued')],
});

describe('Invoices and extra work (AF23)', () => {
  it('shows the number, what is open and the overdue days; a draft has its issue button', async () => {
    renderFirm(
      <BillingScreen onOpen={open} />,
      lists({ ...base, invoices: [issued, draftInvoice] }),
    );
    await waitFor(() => dom.getByTestId('invoices-v1'));
    expect(text('invoices-v1')).toContain('0000000012');
    expect(text('invoices-warn-v1')).toContain('Просрочена');
    expect(dom.queryByTestId('pay-v2')).toBeNull();
    // issuing needs the client's details, so it has its own form (V50) instead of the plain move
    expect(dom.queryByTestId('move-v2-issue')).toBeNull();
    expect(dom.getByTestId('issue-toggle-v2')).toBeTruthy();
  });

  it('records a payment: not above what is open, then sent with its body', async () => {
    const recordPayment = ok(issued);
    renderFirm(
      <BillingScreen onOpen={open} />,
      lists({ ...base, invoices: [issued] }, { recordPayment }),
    );
    await waitFor(() => dom.getByTestId('pay-toggle-v1'));
    click('pay-toggle-v1');
    type('pay-amount-v1', '150');
    click('pay-save-v1');
    await waitFor(() => expect(text('pay-v1')).toContain('повече от оставащата'));
    expect(recordPayment).not.toHaveBeenCalled();
    type('pay-amount-v1', '100');
    type('pay-date-v1', isoDay(new Date()));
    click('pay-save-v1');
    await waitFor(() =>
      expect(recordPayment).toHaveBeenCalledWith('v1', 3, {
        amount: '100.00',
        paidOn: isoDay(new Date()),
        method: 'bank_transfer',
      }),
    );
  });

  it('reminds the client and credits with a reason', async () => {
    const remindInvoice = ok(undefined);
    const addInvoiceNote = ok(issued);
    renderFirm(
      <BillingScreen onOpen={open} />,
      lists({ ...base, invoices: [issued] }, { remindInvoice, addInvoiceNote }),
    );
    await waitFor(() => dom.getByTestId('remind-v1'));
    click('remind-v1');
    await waitFor(() => expect(remindInvoice).toHaveBeenCalledWith('v1'));
    await settle();
    expect(dom.queryByTestId('move-v1-credit')).toBeNull();
    click('credit-toggle-v1');
    click('credit-save-v1');
    click('credit-confirm-v1');
    await settle();
    expect(addInvoiceNote).not.toHaveBeenCalled();
    type('credit-reason-v1', 'Billed twice');
    type('credit-party-v1-name', 'Example Client Ltd');
    click('credit-save-v1');
    click('credit-confirm-v1');
    await waitFor(() =>
      expect(addInvoiceNote).toHaveBeenCalledWith(
        'v1',
        3,
        {
          kind: 'credit',
          body: { reason: 'Billed twice', recipient: { name: 'Example Client Ltd' } },
        },
        expect.any(String),
      ),
    );
  });

  it('makes a draftInvoice from lines, with the net total as they are added', async () => {
    const create = ok(draftInvoice);
    renderFirm(<BillingScreen onOpen={open} />, lists(base, { create }));
    await waitFor(() => dom.getByTestId('invoice-form'));
    click('inv-client-c1');
    type('inv-period', '2026-11');
    type('line-description', 'VAT return');
    type('line-price', '120');
    click('line-add');
    await waitFor(() => dom.getByTestId('inv-line-0'));
    expect(text('inv-net')).toContain('120.00');
    click('inv-create');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('invoices', {
        clientId: 'c1',
        period: '2026-11',
        lines: [{ description: 'VAT return', quantity: '1', unitPrice: '120.00', vatRate: '20' }],
      }),
    );
  });
});

describe('Extra work (AF23)', () => {
  it('adds extra work with the currency of its year', async () => {
    const create = ok(record());
    renderFirm(<BillingScreen tab="unbilled" onOpen={open} />, lists(base, { create }));
    await waitFor(() => dom.getByTestId('extra-form'));
    click('extra-save');
    expect(create).not.toHaveBeenCalled();
    click('extra-client-c1');
    type('extra-description', 'Audit support');
    type('extra-date', '2025-12-01');
    type('extra-amount', '520');
    click('extra-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('extra-work', {
        clientId: 'c1',
        description: 'Audit support',
        workDate: '2025-12-01',
        amount: { amount: '520.00', currency: 'BGN' },
      }),
    );
  });
});

const today = isoDay(new Date());
const week = isoWeekOf(today);
const monday = weekDays(today)[0] ?? today;
const sheet = (statusKey: string) =>
  record({
    id: 's1',
    data: { memberId: MEMBER, week, totalMinutes: 90 },
    status: status(statusKey),
    version: 5,
  });
const entry = record({
  id: 'n1',
  data: { memberId: MEMBER, date: monday, minutes: 90, billable: true, note: 'call' },
  status: status('open'),
});

describe('Time and timesheets (AF24)', () => {
  it('shows the week total, adds an entry for me, and submits the week once', async () => {
    const create = ok(entry);
    const timesheetAction = ok(sheet('submitted'));
    const api = lists(
      { 'time-entries': [entry] },
      { create, timesheetAction, timesheet: ok(sheet('open')) },
    );
    renderFirm(<TimeScreen onOpen={open} />, api);
    await waitFor(() => dom.getByTestId('week-total'));
    expect(text('week-total')).toContain('1:30');
    expect(text('week-label')).toContain(week);
    type('entry-duration', '0');
    click('entry-save');
    expect(create).not.toHaveBeenCalled();
    type('entry-duration', '45m');
    click('entry-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        'time-entries',
        expect.objectContaining({ memberId: MEMBER, minutes: 45, billable: true }),
      ),
    );
    await settle();
    click('week-submit');
    await waitFor(() => expect(timesheetAction).toHaveBeenCalledWith(MEMBER, week, 'submit', 5));
  });

  it('a submitted week has no entry form and no submit button', async () => {
    const api = lists(
      { 'time-entries': [{ ...entry, status: status('submitted') }] },
      { timesheet: ok(sheet('submitted')) },
    );
    renderFirm(<TimeScreen onOpen={open} />, api);
    await waitFor(() => dom.getByTestId('week-status'));
    await settle();
    expect(dom.queryByTestId('entry-form')).toBeNull();
    expect(dom.queryByTestId('week-submit')).toBeNull();
  });

  it.each(['open', 'submitted', 'approved', 'reopened'])(
    'the week card and the entry rows print a translated status, never the raw key (%s)',
    async (key) => {
      const api = lists(
        { 'time-entries': [{ ...entry, status: status(key) }] },
        { timesheet: ok(sheet(key)) },
      );
      renderFirm(<TimeScreen onOpen={open} />, api);
      await waitFor(() => dom.getByTestId('week-status'));
      await settle();
      expect(text('week-status')).not.toBe(key);
      expect(text('week-status').length).toBeGreaterThan(0);
      expect(text('entries-n1')).not.toMatch(new RegExp(`(^|· )${key}$`));
    },
  );

  it('every status value has a label in both languages and an unknown one never shows its key', () => {
    for (const lang of ['bg', 'en'] as const) {
      for (const key of ['open', 'submitted', 'approved']) {
        const words = timeStatusText({ key, label: key }, (k) => copy(lang, k));
        expect(words).not.toBe(key);
        expect(words).not.toContain('firm.time.status');
      }
      expect(timeStatusText({ key: 'x_raw', label: 'x_raw' }, (k) => copy(lang, k))).not.toContain(
        'x_raw',
      );
      expect(timeStatusText({ key: 'x_raw', label: 'Sent' }, (k) => copy(lang, k))).toBe('Sent');
    }
  });

  it("an approver approves or sends back a colleague's submitted week", async () => {
    const other = '00000000-0000-4000-8000-0000000000b2';
    const theirs = record({
      id: 's2',
      data: { memberId: other, week: '2026-W49', totalMinutes: 480 },
      status: status('submitted'),
      version: 2,
    });
    const timesheetAction = ok(theirs);
    const api = lists({ timesheets: [theirs] }, { timesheetAction, timesheet: ok(sheet('open')) });
    renderFirm(
      <TimeScreen onOpen={open} />,
      api,
      me({ permissions: ['firm.read', 'time.approve'] }),
    );
    await waitFor(() => dom.getByTestId('sheet-s2'));
    expect(text('sheet-s2')).toContain('8:00');
    click('sheet-approve-s2');
    await waitFor(() =>
      expect(timesheetAction).toHaveBeenCalledWith(other, '2026-W49', 'approve', 2),
    );
    await settle();
    click('sheet-sendback-s2');
    await waitFor(() =>
      expect(timesheetAction).toHaveBeenLastCalledWith(other, '2026-W49', 'sendback', 2),
    );
  });

  it('a member without time.approve has no approvals section; the week buttons move the week', async () => {
    renderFirm(
      <TimeScreen onOpen={open} />,
      lists({}, { timesheet: ok(sheet('open')) }),
      me({ permissions: ['firm.read'] }),
    );
    await waitFor(() => dom.getByTestId('week-total'));
    expect(dom.queryByTestId('approvals')).toBeNull();
    click('week-next');
    await waitFor(() => expect(text('week-label')).not.toContain(week));
  });
});

describe('NRA letters (AF25)', () => {
  const letter = record({
    id: 'l1',
    data: {
      title: 'Audit notice',
      entityId: 'e1',
      clientId: 'c1',
      due: '2020-01-01',
      nraReference: 'R-1',
    },
    status: status('drafting'),
    actions: [move('approval', 'approval')],
  });

  it("shows the due date as overdue and offers the server's next step", async () => {
    const transition = ok(letter);
    renderFirm(
      <NraScreen onOpen={open} />,
      lists({ ...base, 'nra-letters': [letter] }, { transition }),
    );
    await waitFor(() => dom.getByTestId('nra-l1'));
    expect(text('nra-l1')).toContain('Example Ltd');
    expect(text('nra-warn-l1')).toContain('Срокът е минал');
    click('move-l1-approval');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('nra-letters', 'l1', 3, { to: 'approval' }),
    );
  });

  it('adds a letter for a company of the chosen client', async () => {
    const create = ok(letter);
    renderFirm(<NraScreen onOpen={open} />, lists(base, { create }));
    await waitFor(() => dom.getByTestId('letter-form'));
    click('letter-save');
    expect(create).not.toHaveBeenCalled();
    click('letter-client-c1');
    await waitFor(() => dom.getByTestId('letter-entity-e1'));
    click('letter-entity-e1');
    type('letter-title', 'Inspection');
    type('letter-due', '2026-12-31');
    click('letter-via-post');
    click('letter-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('nra-letters', {
        entityId: 'e1',
        clientId: 'c1',
        title: 'Inspection',
        due: '2026-12-31',
        receivedVia: 'post',
      }),
    );
  });
});

describe('Templates (AF38)', () => {
  const mail = record({
    id: 't1',
    data: {
      name: 'Reminder',
      category: 'mail',
      kind: 'template',
      body: 'Hi {{client}}',
      language: 'bg',
    },
    status: status('live'),
  });
  const invoice = record({
    id: 't2',
    data: { name: 'Invoice text', category: 'invoice', kind: 'template', body: 'x' },
    status: status('live'),
  });

  it('filters the library by category and shows the placeholders', async () => {
    renderFirm(<TemplatesScreen onOpen={open} />, lists({ templates: [mail, invoice] }));
    await waitFor(() => dom.getByTestId('templates-t1'));
    expect(text('templates-t1')).toContain('client');
    click('tpl-cat-invoice');
    await waitFor(() => expect(dom.queryByTestId('templates-t1')).toBeNull());
    expect(dom.getByTestId('templates-t2')).toBeTruthy();
  });

  it('creates a template; the placeholders show as they are typed', async () => {
    const create = ok(mail);
    renderFirm(<TemplatesScreen onOpen={open} />, lists({}, { create }));
    await waitFor(() => dom.getByTestId('template-form'));
    click('tpl-save');
    expect(create).not.toHaveBeenCalled();
    type('tpl-name', 'Welcome');
    type('tpl-body', 'Hello {{client}}');
    await waitFor(() => expect(text('tpl-vars')).toContain('client'));
    click('tpl-category-request');
    click('tpl-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('templates', {
        kind: 'template',
        category: 'request',
        name: 'Welcome',
        body: 'Hello {{client}}',
        language: 'bg',
      }),
    );
  });
});

const prefs: NotificationPreferences = {
  locale: 'bg',
  timeZone: 'Europe/Sofia',
  quietHours: { enabled: false },
  notifications: [
    {
      eventKey: 'conversation.mention',
      audience: 'member' as const,
      label: 'Mentions',
      locked: false,
      channels: [
        { channel: 'email', enabled: true, default: true },
        { channel: 'push', enabled: false, default: true },
      ],
    },
    {
      eventKey: 'security.login',
      audience: 'member' as const,
      label: 'Sign-ins',
      locked: true,
      channels: [{ channel: 'email', enabled: true, default: true }],
    },
  ],
};
const defaults = {
  notifications: [
    {
      eventKey: 'conversation.mention',
      audience: 'member' as const,
      label: 'Mentions',
      locked: false,
      channels: [
        { channel: 'push' as const, enabled: true, catalogueDefault: true, overridden: false },
        { channel: 'email' as const, enabled: false, catalogueDefault: true, overridden: true },
      ],
    },
    {
      eventKey: 'security.login',
      audience: 'member' as const,
      label: 'Sign-ins',
      locked: true,
      channels: [
        { channel: 'email' as const, enabled: true, catalogueDefault: true, overridden: false },
      ],
    },
  ],
};
const notifApi = (over: Partial<FirmApi> = {}) =>
  fakeApi({
    preferences: ok(prefs),
    firmDefaults: ok(defaults),
    controls: ok({ urgentOnly: false, mutes: [] }),
    devices: ok({
      devices: [
        {
          id: 'd1',
          platform: 'android',
          registeredAt: '2026-12-01T10:00:00Z',
          lastSeenAt: '2026-12-09T10:00:00Z',
        },
      ],
    }),
    inbox: ok({
      items: [
        {
          id: 'n1',
          eventKey: 'x',
          title: 'New request',
          body: 'Open it',
          path: '/firm',
          createdAt: '2026-12-09T10:00:00Z',
          readAt: null,
        },
      ],
    }),
    ...over,
  } as Partial<FirmApi>);

describe('Notification settings (AF19, AF20)', () => {
  it('switches channels, keeps a locked key fixed and sends only what changed', async () => {
    const updatePreferences = ok(prefs);
    renderFirm(<NotificationsScreen />, notifApi({ updatePreferences }));
    await waitFor(() => dom.getByTestId('notif-conversation.mention-push'));
    expect(dom.getByTestId('notif-security.login-email').getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(text('notif-locked-security.login')).toContain('Не може');
    click('notif-conversation.mention-push');
    click('notif-conversation.mention-email');
    click('notif-conversation.mention-email');
    click('notif-save');
    await waitFor(() =>
      expect(updatePreferences).toHaveBeenCalledWith({
        settings: [{ eventKey: 'conversation.mention', channel: 'push', enabled: true }],
      }),
    );
  });

  it('quiet hours need two different times before they are sent', async () => {
    const updatePreferences = ok(prefs);
    renderFirm(<NotificationsScreen />, notifApi({ updatePreferences }));
    await waitFor(() => dom.getByTestId('quiet-toggle'));
    click('quiet-toggle');
    type('quiet-start', '25:00');
    click('notif-save');
    await waitFor(() => expect(text('notif-prefs')).toContain('ЧЧ:ММ'));
    expect(updatePreferences).not.toHaveBeenCalled();
    type('quiet-start', '22:00');
    type('quiet-end', '07:00');
    click('notif-save');
    await waitFor(() =>
      expect(updatePreferences).toHaveBeenCalledWith({
        quietHours: { enabled: true, start: '22:00', end: '07:00' },
      }),
    );
  });

  it('shows a refused change in its own words, removes a device and marks a notice read', async () => {
    const updatePreferences = vi.fn().mockRejectedValue(new ApiError(400, 'locked_setting'));
    const removeDevice = ok(undefined);
    const markNoticeRead = ok(undefined);
    renderFirm(
      <NotificationsScreen />,
      notifApi({ updatePreferences, removeDevice, markNoticeRead }),
    );
    await waitFor(() => dom.getByTestId('notif-conversation.mention-push'));
    click('notif-conversation.mention-push');
    click('notif-save');
    await waitFor(() => dom.getByTestId('notif-notice'));
    expect(text('notif-notice')).toContain('не е приета');
    await waitFor(() => dom.getByTestId('device-d1'));
    click('device-remove-d1');
    click('confirm-device-remove-d1-yes');
    await waitFor(() => expect(removeDevice).toHaveBeenCalledWith('d1'));
    await waitFor(() => dom.getByTestId('notice-n1'));
    click('notice-read-n1');
    await waitFor(() => expect(markNoticeRead).toHaveBeenCalledWith('n1'));
  });

  it('lets a manager change the firm defaults and sends a reset when a cell goes back to the catalogue', async () => {
    const updateFirmDefaults = ok(defaults);
    renderFirm(<NotificationsScreen />, notifApi({ updateFirmDefaults }));
    await waitFor(() => dom.getByTestId('default-conversation.mention-push'));
    expect(dom.queryByTestId('default-security.login-email')).toBeNull();
    expect(
      dom.getByTestId('default-conversation.mention-email').getAttribute('aria-label'),
    ).toContain('променено от кантората');
    click('default-conversation.mention-push');
    click('default-conversation.mention-email');
    click('defaults-save');
    await waitFor(() =>
      expect(updateFirmDefaults).toHaveBeenCalledWith({
        settings: [
          { eventKey: 'conversation.mention', channel: 'push', enabled: false },
          { eventKey: 'conversation.mention', channel: 'email', reset: true },
        ],
      }),
    );
  });

  it('tells a member who may not manage the firm that the change was refused', async () => {
    const updateFirmDefaults = vi.fn().mockRejectedValue(new ApiError(403, 'forbidden'));
    renderFirm(<NotificationsScreen />, notifApi({ updateFirmDefaults }));
    await waitFor(() => dom.getByTestId('default-conversation.mention-push'));
    click('default-conversation.mention-push');
    click('defaults-save');
    await waitFor(() => dom.getByTestId('defaults-notice'));
    expect(text('defaults-notice')).toContain('управлява');
  });

  it('shows the member their mutes and "urgent only" in the firm', async () => {
    const id = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
    const unmute = ok(undefined);
    renderFirm(
      <NotificationsScreen />,
      notifApi({
        controls: ok({ urgentOnly: true, mutes: [{ kind: 'thread', sourceId: id, until: null }] }),
        unmute,
      }),
    );
    await waitFor(() => dom.getByTestId(`notif-mute-${id}`));
    expect(text(`notif-mute-${id}`)).toContain('Разговор');
    expect(text('notif-urgent-only')).toContain('включено');
    click(`notif-unmute-${id}`);
    await waitFor(() => expect(unmute).toHaveBeenCalledWith('thread', id));
  });
});

const logEntry = (id: string, relationship: string | null, result: 'allow' | 'deny') => ({
  decisionId: id,
  time: '2026-12-01T10:00:00Z',
  actor: { relationship, bundle: null, id: MEMBER },
  service: 'work-service',
  permission: 'job.read',
  resourceType: 'job',
  result,
});

const NOTICE_JOB = '00000000-0000-4000-8000-0000000000a1';
const noticeItem = (id: string, path: string) => ({
  id,
  eventKey: 'work.job.assigned',
  title: `Notice ${id}`,
  body: 'Open it',
  path,
  createdAt: '2026-12-09T10:00:00Z',
  readAt: null,
});

describe('Notices of the Notifications screen open their record (AF45)', () => {
  it('opens the record a notice is about on its own screen, and leaves one with no record as plain text', async () => {
    renderFirm(
      <NotificationsScreen />,
      notifApi({
        inbox: ok({
          items: [noticeItem('n1', `/firm/jobs/${NOTICE_JOB}`), noticeItem('n2', '/firm')],
        }),
      }),
    );
    await waitFor(() => dom.getByTestId('notice-n2'));
    expect(dom.queryByTestId('notice-open-n2')).toBeNull();
    click('notice-open-n1');
    expect(router.push).toHaveBeenCalledWith(`/firm/record/jobs/${NOTICE_JOB}`);
  });
});

describe('Firm access log (AF28)', () => {
  it("lists entries newest first with the member's name and pages on", async () => {
    const accessLog = vi
      .fn()
      .mockResolvedValueOnce({
        items: [logEntry('d1', 'member', 'allow'), logEntry('d2', null, 'deny')],
        nextCursor: 'c2',
      })
      .mockResolvedValueOnce({ items: [logEntry('d3', 'staff', 'allow')], nextCursor: null });
    const member = record({
      id: MEMBER,
      data: { userId: MEMBER, displayName: 'Ana' },
      status: status('active'),
    });
    renderFirm(
      <AccessLogScreen />,
      lists({ members: [member] }, { accessLog } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('log-d1'));
    expect(text('log-d1')).toContain('Колега');
    expect(text('log-d1')).toContain('job.read');
    expect(text('log-d2')).toContain('Отказан достъп');
    click('log-more');
    await waitFor(() => dom.getByTestId('log-d3'));
    expect(accessLog).toHaveBeenLastCalledWith('c2');
    expect(dom.queryByTestId('log-more')).toBeNull();
  });

  it('filters by colleague, action, result and dates, asks the service for the same, and says what it shows', async () => {
    const other = '00000000-0000-4000-8000-0000000000b2';
    const entries = [
      logEntry('d1', 'member', 'allow'),
      { ...logEntry('d2', 'member', 'deny'), permission: 'invoice.read' },
      {
        ...logEntry('d3', 'member', 'allow'),
        actor: { relationship: 'member', bundle: null, id: other },
        time: '2026-12-10T10:00:00Z',
      },
    ];
    const accessLog = vi.fn().mockResolvedValue({ items: entries, nextCursor: null });
    const member = record({
      id: MEMBER,
      data: { userId: MEMBER, displayName: 'Ana' },
      status: status('active'),
    });
    renderFirm(
      <AccessLogScreen />,
      lists({ members: [member] }, { accessLog } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('log-d1'));
    expect(text('log-shown')).toContain('3');
    expect(text('log-d1')).toContain('Преглед на задача');
    click('log-action-invoice.read');
    expect(dom.queryByTestId('log-d1')).toBeNull();
    expect(dom.getByTestId('log-d2')).toBeTruthy();
    // AF04: the service is asked for the same, so the filter reaches past the loaded page
    await waitFor(() => {
      expect(accessLog).toHaveBeenLastCalledWith(null, undefined, { permission: 'invoice.read' });
    });
    click('log-clear');
    click(`log-member-${other}`);
    expect(dom.queryByTestId('log-d1')).toBeNull();
    expect(dom.getByTestId('log-d3')).toBeTruthy();
    await waitFor(() => {
      expect(accessLog).toHaveBeenLastCalledWith(null, undefined, { actorId: other });
    });
    // the other colleagues stay on offer while one is picked
    expect(dom.getByTestId(`log-member-${MEMBER}`)).toBeTruthy();
    click('log-clear');
    click('log-result-denied');
    expect(dom.queryByTestId('log-d3')).toBeNull();
    await waitFor(() => {
      expect(accessLog).toHaveBeenLastCalledWith(null, undefined, { result: 'deny' });
    });
    click('log-result-any');
    fireEvent.change(dom.getByTestId('log-from'), { target: { value: '2026-12-05' } });
    expect(dom.queryByTestId('log-d1')).toBeNull();
    expect(dom.getByTestId('log-d3')).toBeTruthy();
    await waitFor(() => {
      expect(accessLog).toHaveBeenLastCalledWith(null, undefined, {
        from: '2026-12-04T22:00:00.000Z',
      });
    });
    fireEvent.change(dom.getByTestId('log-to'), { target: { value: '2026-12-04' } });
    expect(dom.getByTestId('log-no-match')).toBeTruthy();
  });

  it('a member who is not a partner is told so', async () => {
    const accessLog = vi.fn().mockRejectedValue(new ApiError(403, 'permission_missing'));
    renderFirm(<AccessLogScreen />, lists({}, { accessLog } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('log-forbidden'));
    expect(text('log-forbidden')).toContain('съдружник');
  });
});

describe('Penalties (AF42)', () => {
  const view = {
    taxYear: 2026,
    currency: 'EUR',
    rules: [
      {
        ruleKey: 'vat_return',
        title: { bg: 'ДДС декларация', en: 'VAT return' },
        period: '2026-11',
        due: '2026-12-14',
        legalRef: 'ЗДДС',
        verify: true,
        penalty: {
          key: 'late',
          legalRef: null,
          min: null,
          max: '500.00',
          repeatMax: null,
          verify: true,
        },
      },
      {
        ruleKey: 'annual',
        title: null,
        period: '2026',
        due: '2027-03-31',
        legalRef: null,
        verify: false,
        penalty: null,
      },
    ],
  };

  it('shows an amount the pack does not know as not set, and marks unchecked rules', async () => {
    const penalties = ok(view);
    renderFirm(<PenaltiesScreen />, fakeApi({ penalties } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('pen-vat_return|2026-11'));
    expect(text('pen-amounts-vat_return|2026-11')).toContain('не е зададена');
    expect(text('pen-amounts-vat_return|2026-11')).toContain('500.00 EUR');
    expect(dom.getByTestId('pen-verify-vat_return|2026-11')).toBeTruthy();
    expect(text('pen-none-annual|2026')).toContain('Без глоба');
    expect(dom.queryByTestId('pen-verify-annual|2026')).toBeNull();
    click(`pen-year-${new Date().getUTCFullYear() - 1}`);
    await waitFor(() =>
      expect(penalties).toHaveBeenLastCalledWith(new Date().getUTCFullYear() - 1),
    );
  });
});

describe('More (records pack)', () => {
  it('shows a button per allowed screen and opens its route; no access log without audit.read.firm', () => {
    renderFirm(
      <MoreScreen />,
      fakeApi(),
      me({ permissions: ['firm.read', 'client.read', 'invoice.read'] }),
    );
    expect(dom.getByTestId('more-documents')).toBeTruthy();
    expect(dom.getByTestId('more-billing')).toBeTruthy();
    expect(dom.getByTestId('more-notifications')).toBeTruthy();
    expect(dom.queryByTestId('more-aml')).toBeNull();
    expect(dom.queryByTestId('more-access-log')).toBeNull();
    click('more-billing');
    expect(router.push).toHaveBeenCalledWith('/firm/billing');
  });
});
