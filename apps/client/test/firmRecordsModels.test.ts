import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { RecordEnvelope } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import { messages } from '../src/i18n/messages';
import {
  amlRow,
  answersBody,
  answersProblem,
  amlProblemKey,
  extractTooOld,
  intakeBody,
  intakeProblem,
  intakeRow,
  ownerBody,
  ownerProblem,
} from '../src/features/firm/model/aml';
import {
  currencyOfDate,
  extraBody,
  extraProblem,
  invoiceBody,
  invoiceProblem,
  invoiceRow,
  lineBody,
  linesTotal,
  openAmount,
  paymentBody,
  paymentProblem,
} from '../src/features/firm/model/billing';
import {
  createFileBody,
  fileRow,
  foldersOf,
  sizeLabel,
  uploadProblem,
  uploadTargetOf,
  yearChoices,
} from '../src/features/firm/model/documents';
import {
  byUrgency,
  groupTemplates,
  letterBody,
  letterProblem,
  letterRow,
  templateBody,
  templateRow,
  variablesOf,
} from '../src/features/firm/model/letters';
import { recordLinks } from '../src/features/firm/model/more';
import { fieldsFor } from '../src/features/firm/model/recordFields';
import { openableType } from '../src/api/openableTypes';
import {
  accessRows,
  gridRows,
  penaltyRows,
  riskRows,
  quietBody,
  quietFormOf,
  quietProblem,
  settingsChange,
} from '../src/features/firm/model/settings';
import {
  entryBody,
  entryProblem,
  entryRow,
  hoursText,
  minutesOf,
  perDay,
  sheetView,
  shiftWeek,
  weekDays,
  weekSummary,
} from '../src/features/firm/model/time';
import { me, record } from './firmFixtures';

const checks = (done: string[]) => done.map((key) => ({ key, done: true }));
const money = (amount: string) => ({ amount, currency: 'EUR' });

const env = (data: Record<string, unknown>, status = 'open', over: Partial<RecordEnvelope> = {}) =>
  record({ data, status: { key: status, label: status, tone: 'info' }, ...over });

describe('documents (AF11)', () => {
  it('offers this year and the two before', () => {
    expect(yearChoices('2026-12-12')).toEqual([2026, 2025, 2024]);
  });

  it('reads the folders of a page, newest year first, and ignores bad ones', () => {
    const page = {
      items: [],
      nextCursor: null,
      folders: [
        { year: 2025, kind: 'payroll', count: 2 },
        { year: 2026, kind: 'to_sort', count: 1 },
        { year: 2026, kind: 'bank_statements', count: 4 },
        { nope: true },
      ],
    };
    expect(foldersOf(page as never).map((f) => `${f.year}/${f.kind}`)).toEqual([
      '2026/bank_statements',
      '2026/to_sort',
      '2025/payroll',
    ]);
    expect(foldersOf({ items: [], nextCursor: null } as never)).toEqual([]);
  });

  it('refuses a wrong type, an empty file and one over 20 MB before any call', () => {
    expect(uploadProblem({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(uploadProblem({ type: 'text/plain', size: 1000 })).toBe('type');
    expect(uploadProblem({ type: 'image/png', size: 0 })).toBe('size');
    expect(uploadProblem({ type: 'image/png', size: 21 * 1024 * 1024 })).toBe('size');
  });

  it('makes the body of a new file; no kind puts it to sort', () => {
    const file = { name: 'statement.pdf', type: 'application/pdf', size: 10 };
    expect(createFileBody({ clientId: 'c', year: 2026 }, file)).toEqual({
      clientId: 'c',
      year: 2026,
      name: 'statement.pdf',
      contentType: 'application/pdf',
      size: 10,
    });
    expect(
      createFileBody({ clientId: 'c', entityId: 'e', year: 2026, kind: 'payroll' }, file),
    ).toMatchObject({ entityId: 'e', kind: 'payroll' });
  });

  it('reads the pre-signed address of a creation answer', () => {
    const created = {
      ...env({}),
      upload: {
        uploadUrl: 'https://store.example/x',
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
      },
    };
    expect(uploadTargetOf(created as never)).toEqual({
      uploadUrl: 'https://store.example/x',
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
    });
    expect(uploadTargetOf(env({}))).toBeUndefined();
  });

  it('a file row knows the bin, the kind and the failure', () => {
    const row = fileRow(
      env(
        {
          name: 'a.pdf',
          kind: 'payroll',
          year: 2026,
          size: 2048,
          deletedAt: '2026-12-01T00:00:00Z',
        },
        'rejected',
      ),
    );
    expect(row).toMatchObject({
      name: 'a.pdf',
      kind: 'payroll',
      inBin: true,
      statusKey: 'rejected',
    });
    expect(sizeLabel(2048)).toBe('2 KB');
    expect(sizeLabel(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(fileRow(env({ name: 'b' })).kind).toBe('to_sort');
  });
});

describe('AML files and intake forms (AF31, AF34)', () => {
  it("lists what is missing; the partner check appears for a high rating and is not the preparer's", () => {
    const low = amlRow(env({ rating: 'low', checks: checks(['id', 'reg']) }, 'draft'));
    expect(low.missing).toEqual(['ubo', 'funds', 'pep', 'rating']);
    expect(low.checks.map((c) => c.key)).not.toContain('partner');
    const high = amlRow(
      env(
        { rating: 'high', checks: checks(['id', 'reg', 'ubo', 'funds', 'pep', 'rating']) },
        'draft',
      ),
    );
    expect(high.checks.at(-1)).toEqual({ key: 'partner', done: false, evidenceDate: undefined });
    expect(high.missing).toEqual([]);
  });

  it("locks a submitted file and adds up the owners' shares", () => {
    const row = amlRow(
      env(
        {
          owners: [
            { id: 'o1', name: 'A', sharePercent: '51.00' },
            { id: 'o2', name: 'B', sharePercent: '30.50' },
          ],
        },
        'submitted',
      ),
    );
    expect(row.locked).toBe(true);
    expect(row.shareTotal).toBe('81.50');
    expect(amlRow(env({}, 'draft')).locked).toBe(false);
  });

  it('an extract older than six months is too old', () => {
    expect(extractTooOld('2026-05-01', '2026-12-12')).toBe(true);
    expect(extractTooOld('2026-07-01', '2026-12-12')).toBe(false);
  });

  it('checks the answers and the owner form and shapes their bodies', () => {
    expect(answersProblem({ country: 'B', cash: 'no', pep: 'no', owners: 'simple' })).toBe(
      'country',
    );
    expect(answersBody({ country: ' bg ', cash: 'yes', pep: 'no', owners: 'complex' })).toEqual({
      country: 'BG',
      cash: 'yes',
      pep: 'no',
      owners: 'complex',
    });
    expect(ownerProblem({ name: '', share: '10', country: '' })).toBe('name');
    expect(ownerProblem({ name: 'A', share: '101', country: '' })).toBe('share');
    expect(ownerProblem({ name: 'A', share: '0', country: '' })).toBe('share');
    expect(ownerProblem({ name: 'A', share: '50', country: 'BGR' })).toBe('country');
    expect(ownerBody({ name: ' A ', share: '33,5', country: 'bg' })).toEqual({
      name: 'A',
      sharePercent: '33.50',
      control: 'shares',
      country: 'BG',
    });
  });

  it("maps the service's refusals to lines", () => {
    expect(amlProblemKey({ status: 403, code: 'partner_only' })).toBe('firm.aml.partnerOnly');
    expect(amlProblemKey({ status: 403, code: 'reviewer_must_differ' })).toBe(
      'firm.aml.reviewerDiffers',
    );
    expect(amlProblemKey({ status: 422, code: 'extract_too_old' })).toBe('firm.aml.extractOld');
    expect(amlProblemKey({ status: 409 })).toBe('firm.eng.conflict');
    expect(amlProblemKey({ status: 500 })).toBe('firm.guard.failed');
  });

  it('an intake form row counts answers without showing them', () => {
    const row = intakeRow(
      env(
        {
          clientId: 'c',
          templateKey: 'new_company',
          answers: [
            { question: 'a', answer: 'x' },
            { question: 'b', answer: null },
          ],
        },
        'sent',
      ),
    );
    expect(row.answered).toBe(1);
    expect(JSON.stringify({ ...row, record: undefined })).not.toContain('"x"');
    expect(intakeProblem({ clientId: '', templateKey: 'new_company' })).toBe('client');
    expect(intakeProblem({ clientId: 'c', templateKey: 'New Company' })).toBe('template');
    expect(intakeBody({ clientId: 'c', templateKey: ' new_company ' })).toEqual({
      clientId: 'c',
      templateKey: 'new_company',
    });
  });
});

describe('invoices and extra work (AF23)', () => {
  it('an issued invoice past its due date is overdue by days and payable', () => {
    const row = invoiceRow(
      env(
        {
          number: '0000000012',
          total: money('120.00'),
          paid: money('20.00'),
          dueDate: '2026-12-01',
          lines: [{}, {}],
        },
        'issued',
      ),
      '2026-12-10',
    );
    expect(row).toMatchObject({
      number: '0000000012',
      open: '100.00',
      overdueDays: 9,
      payable: true,
      lines: 2,
    });
  });

  it('a draft, a paid invoice and a credit note take no payment', () => {
    expect(invoiceRow(env({ total: money('10.00') }, 'draft'), '2026-12-10').payable).toBe(false);
    expect(
      invoiceRow(env({ total: money('10.00'), dueDate: '2026-01-01' }, 'paid'), '2026-12-10'),
    ).toMatchObject({
      payable: false,
      overdueDays: undefined,
    });
    expect(invoiceRow(env({ kind: 'credit_note' }, 'issued'), '2026-12-10').payable).toBe(false);
    expect(openAmount('0.30', '0.10')).toBe('0.20');
    expect(openAmount(undefined, undefined)).toBeUndefined();
  });

  it('checks a draft and shapes its body with decimal strings', () => {
    const line = { description: ' VAT return ', quantity: '2', unitPrice: '12,50', vatRate: '20' };
    expect(lineBody(line)).toEqual({
      description: 'VAT return',
      quantity: '2',
      unitPrice: '12.50',
      vatRate: '20',
    });
    expect(linesTotal([line, { ...line, quantity: '1', unitPrice: '0.10' }])).toBe('25.10');
    expect(invoiceProblem({ clientId: '', period: '2026-11', lines: [line] })).toBe('client');
    expect(invoiceProblem({ clientId: 'c', period: '2026-13', lines: [line] })).toBe('period');
    expect(invoiceProblem({ clientId: 'c', period: '2026-11', lines: [] })).toBe('lines');
    expect(
      invoiceProblem({ clientId: 'c', period: '2026-11', lines: [{ ...line, unitPrice: 'x' }] }),
    ).toBe('lines');
    expect(invoiceBody({ clientId: 'c', period: '2026-11', lines: [line] })).toMatchObject({
      clientId: 'c',
      period: '2026-11',
      lines: [{ unitPrice: '12.50' }],
    });
  });

  it('a payment is above zero, not more than is open, and not in the future', () => {
    const form = {
      amount: '50',
      paidOn: '2026-12-01',
      method: 'bank_transfer' as const,
      reference: '',
    };
    expect(paymentProblem(form, '100.00', '2026-12-10')).toBeNull();
    expect(paymentProblem({ ...form, amount: '0' }, '100.00', '2026-12-10')).toBe('amount');
    expect(paymentProblem({ ...form, amount: '150' }, '100.00', '2026-12-10')).toBe('overpayment');
    expect(paymentProblem({ ...form, paidOn: '2026-12-11' }, '100.00', '2026-12-10')).toBe('date');
    expect(paymentBody({ ...form, amount: '50,5', reference: ' R1 ' })).toEqual({
      amount: '50.50',
      paidOn: '2026-12-01',
      method: 'bank_transfer',
      reference: 'R1',
    });
  });

  it('extra work takes its currency from the year of the work', () => {
    expect(currencyOfDate('2025-12-31')).toBe('BGN');
    expect(currencyOfDate('2026-01-01')).toBe('EUR');
    const form = {
      clientId: 'c',
      description: 'Audit',
      workDate: '2026-12-01',
      hours: '6,5',
      amount: '520',
    };
    expect(extraProblem(form)).toBeNull();
    expect(extraProblem({ ...form, hours: 'many' })).toBe('hours');
    expect(extraProblem({ ...form, amount: '' })).toBe('amount');
    expect(extraBody(form)).toEqual({
      clientId: 'c',
      description: 'Audit',
      workDate: '2026-12-01',
      hours: '6.5',
      amount: { amount: '520.00', currency: 'EUR' },
    });
  });
});

describe('time and timesheets (AF24)', () => {
  it('reads hours and minutes the way people type them', () => {
    expect(minutesOf('1:30')).toBe(90);
    expect(minutesOf('1,5')).toBe(90);
    expect(minutesOf('2')).toBe(120);
    expect(minutesOf('45m')).toBe(45);
    expect(minutesOf('25')).toBe(0);
    expect(minutesOf('0')).toBe(0);
    expect(minutesOf('abc')).toBe(0);
    expect(hoursText(95)).toBe('1:35');
  });

  it('has seven days from Monday and moves a week at a time', () => {
    const days = weekDays('2026-12-09');
    expect(days[0]).toBe('2026-12-07');
    expect(days[6]).toBe('2026-12-13');
    expect(shiftWeek('2026-12-09', 1)).toBe('2026-12-14');
    expect(shiftWeek('2026-12-09', -1)).toBe('2026-11-30');
  });

  it('adds up the week, per day and billable', () => {
    const rows = [
      entryRow(env({ date: '2026-12-08', minutes: 60, billable: true })),
      entryRow(env({ date: '2026-12-07', minutes: 30, billable: false })),
      entryRow(env({ date: '2026-12-08', minutes: 15 })),
    ];
    const sum = weekSummary(rows);
    expect(sum).toMatchObject({ total: 105, billable: 75 });
    expect(sum.rows[0]?.date).toBe('2026-12-07');
    expect(perDay(rows, weekDays('2026-12-09')).slice(0, 3)).toEqual([30, 75, 0]);
  });

  it('a submitted entry is locked; the form is checked and shaped', () => {
    expect(entryRow(env({ date: '2026-12-08', minutes: 5 }, 'submitted')).locked).toBe(true);
    expect(entryProblem({ date: 'x', duration: '1', billable: true, note: '' })).toBe('date');
    expect(entryProblem({ date: '2026-12-08', duration: '', billable: true, note: '' })).toBe(
      'duration',
    );
    expect(
      entryBody({ date: '2026-12-08', duration: '1:30', billable: false, note: ' call ' }, 'm1'),
    ).toEqual({
      memberId: 'm1',
      date: '2026-12-08',
      minutes: 90,
      billable: false,
      note: 'call',
    });
  });

  it("a member submits an open week of their own; an approver approves a colleague's submitted one", () => {
    const open = env({ totalMinutes: 60 }, 'open');
    expect(sheetView(open, true, false)).toMatchObject({ canSubmit: true, canApprove: false });
    const sent = env({ totalMinutes: 60 }, 'submitted');
    expect(sheetView(sent, true, true)).toMatchObject({ canSubmit: false, canApprove: false });
    expect(sheetView(sent, false, true).canApprove).toBe(true);
    expect(sheetView(sent, false, false).canApprove).toBe(false);
  });
});

describe('NRA letters and templates (AF25, AF38)', () => {
  it('counts the days to the due date only while the letter is open', () => {
    const open = letterRow(env({ title: 'Audit', due: '2026-12-05' }, 'drafting'), '2026-12-10');
    expect(open).toMatchObject({ state: 'overdue', days: -5, open: true });
    expect(letterRow(env({ due: '2026-12-14' }, 'received'), '2026-12-10').state).toBe('soon');
    expect(letterRow(env({ due: '2027-01-30' }, 'received'), '2026-12-10').state).toBe('ok');
    expect(letterRow(env({ due: '2026-12-05' }, 'filed'), '2026-12-10')).toMatchObject({
      state: 'none',
      open: false,
    });
    expect(letterRow(env({}, 'received'), '2026-12-10').state).toBe('none');
  });

  it('puts open letters first by due date', () => {
    const rows = [
      letterRow(env({ title: 'done', due: '2026-01-01' }, 'closed'), '2026-12-10'),
      letterRow(env({ title: 'late', due: '2026-12-20' }, 'received'), '2026-12-10'),
      letterRow(env({ title: 'soon', due: '2026-12-11' }, 'received'), '2026-12-10'),
    ];
    expect(byUrgency(rows).map((r) => r.title)).toEqual(['soon', 'late', 'done']);
  });

  it('checks and shapes a letter', () => {
    const form = {
      entityId: 'e',
      title: ' Audit ',
      due: '2026-12-31',
      via: 'post' as const,
      reference: ' 123 ',
    };
    expect(letterProblem({ ...form, entityId: '' })).toBe('entity');
    expect(letterProblem({ ...form, title: ' ' })).toBe('title');
    expect(letterProblem({ ...form, due: '31.12.2026' })).toBe('due');
    expect(letterBody(form, 'c')).toEqual({
      entityId: 'e',
      clientId: 'c',
      title: 'Audit',
      due: '2026-12-31',
      receivedVia: 'post',
      nraReference: '123',
    });
  });

  it('finds placeholders in order of first use and groups the library by category', () => {
    expect(
      variablesOf('Hello {{client}}, send {{ documents }} by {{deadline}} {{client}}'),
    ).toEqual(['client', 'documents', 'deadline']);
    const rows = [
      templateRow(env({ name: 'B', category: 'invoice', body: 'x' }, 'live')),
      templateRow(env({ name: 'A', category: 'mail', body: 'Hi {{client}}' }, 'live')),
      templateRow(env({ name: 'C', category: 'zzz', body: 'x' }, 'live')),
      templateRow(env({ name: 'D', category: 'mail', body: 'x' }, 'live')),
    ];
    expect(rows[1]?.variables).toEqual(['client']);
    expect(groupTemplates(rows).map((g) => [g.category, g.rows.map((r) => r.name)])).toEqual([
      ['mail', ['A', 'D']],
      ['invoice', ['B']],
      ['zzz', ['C']],
    ]);
    expect(
      templateBody({ category: 'mail', name: ' N ', subject: '', body: ' text ', language: 'en' }),
    ).toEqual({ kind: 'template', category: 'mail', name: 'N', body: 'text', language: 'en' });
  });
});

describe('notification settings (AF19, AF20)', () => {
  const prefs = {
    locale: 'bg',
    timeZone: 'Europe/Sofia',
    quietHours: { enabled: true, start: '22:00', end: '07:00' },
    notifications: [
      {
        eventKey: 'conversation.mention',
        audience: 'member',
        label: 'Mention',
        locked: false,
        channels: [
          { channel: 'email', enabled: true, default: true },
          { channel: 'push', enabled: false, default: true },
        ],
      },
      {
        eventKey: 'security.login',
        audience: 'member',
        label: 'Sign-in',
        locked: true,
        channels: [{ channel: 'email', enabled: true, default: true }],
      },
    ],
  } as never;

  it('shows the channels a key uses and applies pending switches', () => {
    const rows = gridRows(prefs, { 'conversation.mention|email': false });
    expect(rows[0]?.cells.email?.enabled).toBe(false);
    expect(rows[0]?.cells.push).toEqual({ enabled: false, default: true });
    expect(rows[0]?.cells.sms).toBeUndefined();
    expect(rows[1]?.locked).toBe(true);
  });

  it('sends only the switches that differ from what is saved', () => {
    expect(
      settingsChange(prefs, {
        'conversation.mention|email': true,
        'conversation.mention|push': true,
      }),
    ).toEqual([{ eventKey: 'conversation.mention', channel: 'push', enabled: true }]);
    expect(settingsChange(prefs, {})).toEqual([]);
  });

  it('checks the quiet hours and shapes their body', () => {
    expect(quietFormOf(prefs)).toEqual({ enabled: true, start: '22:00', end: '07:00' });
    expect(quietProblem({ enabled: true, start: '25:00', end: '07:00' })).toBe('time');
    expect(quietProblem({ enabled: true, start: '07:00', end: '07:00' })).toBe('time');
    expect(quietProblem({ enabled: false, start: 'x', end: 'y' })).toBeNull();
    expect(quietBody({ enabled: false, start: '22:00', end: '07:00' })).toEqual({ enabled: false });
    expect(quietBody({ enabled: true, start: '22:00', end: '07:00' })).toEqual({
      enabled: true,
      start: '22:00',
      end: '07:00',
    });
  });
});

describe('access log and penalties (AF28, AF42)', () => {
  it('turns entries into rows without a name; a refusal has no relationship', () => {
    const rows = accessRows([
      {
        decisionId: 'd1',
        time: '2026-12-01T10:00:00Z',
        actor: { relationship: 'member', bundle: 'accountant', id: 'u1' },
        service: 'work-service',
        permission: 'job.read',
        resourceType: 'job',
        result: 'allow',
      },
      {
        decisionId: 'd2',
        time: '2026-12-01T09:00:00Z',
        actor: { relationship: null, bundle: null, id: 'u2' },
        service: 'billing-service',
        permission: 'invoice.read',
        resourceType: 'invoice',
        result: 'deny',
      },
    ]);
    expect(rows.map((r) => [r.who, r.allowed])).toEqual([
      ['member', true],
      ['unknown', false],
    ]);
  });

  it('keeps an amount the rule pack does not know as not set, never zero', () => {
    const rows = penaltyRows(
      [
        {
          ruleKey: 'vat_return',
          title: { bg: 'ДДС', en: 'VAT' },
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
      'en',
    );
    expect(rows[0]).toMatchObject({
      title: 'VAT',
      min: undefined,
      max: '500.00',
      hasPenalty: true,
      known: true,
      verify: true,
    });
    expect(rows[1]).toMatchObject({
      title: 'annual',
      hasPenalty: false,
      known: false,
      verify: false,
    });
    expect(
      penaltyRows(
        [
          {
            ruleKey: 'x',
            title: null,
            period: '',
            due: '',
            legalRef: null,
            verify: false,
            penalty: {
              key: 'k',
              legalRef: null,
              min: null,
              max: null,
              repeatMax: null,
              verify: false,
            },
          },
        ],
        'bg',
      )[0]?.known,
    ).toBe(false);
  });
});

const deadline = (id: string, status: string, data: Record<string, unknown>) =>
  record({ id, status: { key: status, label: status, tone: 'info' }, data });

describe('the deadlines at risk (AF42)', () => {
  it('keeps the work service order, leaves met ones out and shows the fine as the pack has it', () => {
    const rows = riskRows([
      deadline('a', 'upcoming', {
        ruleKey: 'vat_return_monthly',
        due: '2026-12-14',
        penaltyMax: '5112.92',
        penaltyCurrency: 'EUR',
        penaltyRef: 'ЗДДС чл. 179, ал. 1',
        penaltyVerify: true,
      }),
      deadline('b', 'met', { ruleKey: 'x', due: '2026-12-01', penaltyMax: '1.00' }),
      deadline('c', 'missed', { title: 'KSO', ruleKey: 'k', due: '2026-11-25' }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(['a', 'c']);
    expect(rows[0]).toMatchObject({
      title: 'vat_return_monthly',
      max: '5112.92',
      currency: 'EUR',
      legalRef: 'ЗДДС чл. 179, ал. 1',
      verify: true,
    });
    expect(rows[1]).toMatchObject({ title: 'KSO', max: undefined, verify: true });
  });
});

describe('the More tab and record screens', () => {
  it('lists the screens the member may open; a partner sees the access log, an accountant does not', () => {
    const accountant = me({
      permissions: ['firm.read', 'client.read', 'job.read', 'invoice.read', 'aml.read'],
    });
    const links = recordLinks(accountant);
    expect(links).toContain('documents');
    expect(links).toContain('billing');
    expect(links).toContain('notifications');
    expect(links).not.toContain('access-log');
    expect(recordLinks(me({ permissions: ['firm.read', 'audit.read.firm'] }))).toContain(
      'access-log',
    );
    expect(recordLinks(me({ permissions: ['firm.read'] }))).toEqual([
      'time',
      'templates',
      'template-library',
      'notifications',
      'workflows',
    ]);
    expect(recordLinks(me({ permissions: undefined as never }))).toHaveLength(14);
  });

  it('opens the records of the pack in the record panel with their own fields', () => {
    for (const type of [
      'files',
      'aml-files',
      'intake-forms',
      'extra-work',
      'time-entries',
      'nra-letters',
      'templates',
    ]) {
      expect(openableType(type), type).toBe(type);
    }
    expect(fieldsFor('nra-letters', env({})).map((f) => f.key)).toContain('due');
  });
});

describe('copy of the records pack', () => {
  const dir = join(__dirname, '../src/features/firm/components');
  const files = readdirSync(dir).filter((f) =>
    /^(Documents|Aml|Intake|Billing|Time|Nra|Templates|Notifications|AccessLog|Penalties|RecordSections)/.test(
      f,
    ),
  );

  it('every key written out in the screens has text in Bulgarian and English', () => {
    const keys = new Set<string>();
    for (const file of files) {
      const source = readFileSync(join(dir, file), 'utf8');
      for (const m of source.matchAll(/'(firm\.[a-z-]+(?:\.[A-Za-z_-]+)+)'/g)) keys.add(m[1] ?? '');
    }
    expect(keys.size).toBeGreaterThan(150);
    const missing = [...keys].filter((k) => !(k in messages.bg) || !(k in messages.en));
    expect(missing).toEqual([]);
  });

  it('every key built at run time has text', () => {
    const built = [
      ...[
        'sales_invoices',
        'purchase_invoices',
        'bank_statements',
        'payroll',
        'contracts',
        'nra_letters',
        'filings',
        'other',
        'to_sort',
      ].map((k) => `firm.doc.kind.${k}`),
      ...['type', 'size'].map((k) => `firm.doc.refused.${k}`),
      ...['id', 'reg', 'ubo', 'funds', 'pep', 'rating', 'partner'].map(
        (k) => `firm.aml.check.${k}`,
      ),
      ...['low', 'medium', 'high', 'none'].map((k) => `firm.aml.rating.${k}`),
      ...['simple', 'complex'].map((k) => `firm.aml.structure.${k}`),
      ...['yes', 'no'].map((k) => `firm.aml.${k}`),
      ...['bank_transfer', 'cash', 'card', 'other'].map((k) => `firm.bill.method.${k}`),
      ...['draft', 'issued', 'partial', 'paid', 'overdue', 'credited'].map(
        (k) => `firm.bill.status.${k}`,
      ),
      ...['invoices', 'extra'].map((k) => `firm.bill.tab.${k}`),
      ...['email', 'post', 'portal'].map((k) => `firm.nra.via.${k}`),
      ...['mail', 'request', 'nra-letter', 'proposal', 'invoice', 'other'].map(
        (k) => `firm.tpl.category.${k}`,
      ),
      ...['email', 'push', 'sms', 'viber', 'in_app'].map((k) => `firm.notif.channel.${k}`),
      ...['ios', 'android', 'web'].map((k) => `firm.notif.platform.${k}`),
      ...['owner', 'delegate', 'staff', 'service', 'member', 'contact', 'unknown'].map(
        (k) => `firm.log.who.${k}`,
      ),
      ...recordLinks(me({ permissions: undefined as never })).map((k) => `firm.more.${k}`),
    ];
    const missing = built.filter((k) => !(k in messages.bg) || !(k in messages.en));
    expect(missing).toEqual([]);
  });
});
