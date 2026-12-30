// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor, within } from '@testing-library/react';
import { createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayrollRunScreen } from '../src/features/firm/payroll/components/PayrollRunScreen';
import type { RunSection } from '../src/features/firm/payroll/model/sections';
import type { ContractInput, RunView } from '../src/features/firm/payroll/model/types';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { MEMBER } from './firmFixtures';
import {
  CONTRACT,
  CONTRACT_2,
  PAYROLL_CLOSER,
  PAYROLL_READER,
  PAYROLL_WRITER,
  RUN,
  declarations,
  finding,
  input,
  pay,
  payslip,
  run,
  runAnswers,
  said,
  secondInput,
  slip,
  totals,
  view,
} from './payrollFixtures';
import { dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';
import { OTHER, V1, click, refusal, renderVat, typeIn, vatBff } from './vatFixtures';

const push = vi.fn();
const replace = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, replace, back: vi.fn(), setParams: vi.fn() }),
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

function Month({ start }: Readonly<{ start: RunSection }>) {
  const [section, setSection] = useState(start);
  return <PayrollRunScreen id={RUN} section={section} onSection={setSection} />;
}

const show = (start: RunSection = 'overview', permissions = PAYROLL_CLOSER) =>
  renderVat(<Month start={start} />, { permissions });

const ready = (id: string) => waitFor(() => dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const path = (rest: string) => `${V1}/payroll/runs/${RUN}${rest}`;
const SLIP_AT = `GET ${V1}/payroll/runs/${RUN}/payslips/${CONTRACT}`;

beforeEach(() => {
  setFlagOverride('firm.accounting', true);
  setFlagOverride('firm.payroll', true);
  setWidth(1280);
});
afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
  replace.mockReset();
  setFlagOverride('firm.accounting', undefined);
  setFlagOverride('firm.payroll', undefined);
  setWidth(0);
});

type Moves = Parameters<typeof run>[1];
const APPROVE: Moves = [{ key: 'approve', kind: 'transition', to: 'approved' }];
/** A month in review; the service offers the approval only to another person. */
const checkedBy = (who: string, offered: Moves) =>
  view({
    run: run('checked', offered, {
      checked: { at: '2026-12-04T10:00:00Z', by: who },
    }),
  });

describe('the overview of a payroll month', () => {
  it('says the totals, the accounts, the last day and that nothing is submitted', async () => {
    vatBff(runAnswers());
    const { container } = show();
    await ready('payroll-totals');
    expect(text('payroll-total-net')).toContain('2 340,00 €');
    expect(text('payroll-account-social')).toContain('600,00 €');
    expect(text('payroll-due')).toContain('28');
    expect(text('payroll-not-submitted')).toContain('не подава');
    expect(dom.getByTestId('payroll-no-blockers')).toBeTruthy();
    expect(dom.getByTestId('payroll-move-check')).toBeTruthy();
    expect(hierarchyProblems(container)).toEqual([]);
  });

  it('is closed with a reason, and asks nothing, when a flag is off or the right is missing', () => {
    const sent = vatBff(runAnswers());
    setFlagOverride('firm.payroll', false);
    const first = show();
    expect(dom.getByTestId('payroll-off')).toBeTruthy();
    first.unmount();
    setFlagOverride('firm.payroll', true);
    show('overview', ['firm.read', 'accounting.read']);
    expect(dom.getByTestId('payroll-forbidden')).toBeTruthy();
    expect(sent.filter((c) => c.path.includes('/payroll/'))).toEqual([]);
  });

  it('computes with the version it read and shows the month again', async () => {
    let computed = false;
    const none = view({ run: run('open', [], { computed: null }), payslips: [] });
    const sent = vatBff({
      ...runAnswers(),
      [`GET ${path('/view')}`]: () => ({ body: computed ? view() : none }),
      [`POST ${path('/compute')}`]: () => {
        computed = true;
        return { body: run() };
      },
    });
    show();
    await ready('payroll-not-computed');
    click('payroll-compute');
    await ready('payroll-totals');
    const call = sent.find((c) => c.path.endsWith('/compute'));
    expect(call?.headers.get('if-match')).toContain('3');
  });

  it('says in words why a computation is refused, and keeps the month', async () => {
    vatBff({
      ...runAnswers(view({ stale: true })),
      [`POST ${path('/compute')}`]: refusal(503, 'engine_unavailable'),
    });
    show();
    await ready('payroll-stale');
    click('payroll-compute');
    await ready('payroll-compute-notice');
    expect(text('payroll-compute-notice')).toContain('Нищо не е променено');
    expect(dom.getByTestId('payroll-totals')).toBeTruthy();
  });

  it('names the findings behind a refused check in the words of the engine', async () => {
    vatBff({
      ...runAnswers(view({ findings: [finding()] })),
      [`POST ${path('/transitions')}`]: refusal(409, 'payroll_blocked', {
        findings: ['P90', 'P91'],
      }),
    });
    const { container } = show();
    await ready('payroll-blockers');
    click('payroll-move-check');
    await waitFor(() => {
      expect(container.textContent).toContain('Измислена грешка');
      expect(container.textContent).toContain('Правило от пакета');
    });
    expect(container.textContent).not.toContain('P91');
  });

  it('leaves the approval to another person', async () => {
    vatBff(runAnswers(checkedBy(MEMBER, [])));
    const mine = show();
    await ready('payroll-totals');
    expect(mine.container.textContent).toContain('го одобрява друг човек');
    mine.unmount();
    vatBff(runAnswers(checkedBy(OTHER, APPROVE)));
    const { container } = show();
    await ready('payroll-totals');
    expect(container.textContent).not.toContain('го одобрява друг човек');
  });
});

describe('what a member may do with a payroll month', () => {
  it('is read-only without the right to keep payroll', async () => {
    vatBff(runAnswers());
    show('overview', PAYROLL_READER);
    await ready('payroll-totals');
    expect(dom.queryByTestId('payroll-compute')).toBeNull();
    expect(dom.queryByTestId('payroll-settings-edit')).toBeNull();
  });

  it('saves when the pay was paid, and refuses a month before', async () => {
    const sent = vatBff({ ...runAnswers(), [`PATCH ${path('')}`]: { body: run() } });
    show();
    await ready('payroll-settings-edit');
    click('payroll-settings-edit');
    typeIn('payroll-settings-paidIn', '10.2026');
    click('payroll-settings-save');
    expect(sent.some((c) => c.method === 'PATCH')).toBe(false);
    typeIn('payroll-settings-paidIn', '12.2026');
    click('payroll-settings-save');
    await waitFor(() => {
      expect(sent.find((c) => c.method === 'PATCH')?.body).toMatchObject({ paidIn: '2026-12' });
    });
  });

  it('asks before it deletes a month and then goes back to the client', async () => {
    const deletable = view({ run: run('open', [{ key: 'delete', kind: 'delete' }]) });
    const sent = vatBff({
      ...runAnswers(deletable),
      [`DELETE ${path('')}`]: { status: 204, body: null },
    });
    const { container } = show();
    await ready('payroll-run-delete');
    expect(dangerWithoutConfirm(container)).toEqual([]);
    expect(sent.some((c) => c.method === 'DELETE')).toBe(false);
  });
});

const field = (column: string, contract: string) => `payroll-input-${column}-${contract}`;

describe('the numbers of the month', () => {
  it('are typed row after row; Enter saves and goes to the next person, each save with its version', async () => {
    let version = 3;
    const sent = vatBff({
      ...runAnswers(),
      [`PUT ${path('/inputs/')}`]: () => {
        version += 1;
        return { body: { ...run(), version } };
      },
    });
    show('inputs');
    await ready('payroll-input-table');
    typeIn(field('daysWorked', CONTRACT), '18');
    fireEvent.keyDown(dom.getByTestId(field('daysWorked', CONTRACT)), { key: 'Enter' });
    expect(document.activeElement).toBe(dom.getByTestId(field('daysWorked', CONTRACT_2)));
    typeIn(field('daysWorked', CONTRACT_2), '20');
    fireEvent.keyDown(dom.getByTestId(field('daysWorked', CONTRACT_2)), { key: 'Enter' });
    await waitFor(() => {
      expect(sent.filter((c) => c.method === 'PUT')).toHaveLength(2);
    });
    const puts = sent.filter((c) => c.method === 'PUT');
    expect(puts.map((c) => (c.body as { daysWorked: number }).daysWorked)).toEqual([18, 20]);
    expect(puts.map((c) => c.headers.get('if-match'))).toEqual(['"3"', '"4"']);
  });

  it('keep the focus and what is being typed while the month is read again', async () => {
    let stored = secondInput();
    const answers = runAnswers();
    vatBff({
      ...answers,
      [`GET ${path('/inputs')}`]: () => ({ body: { items: [input(), stored] } }),
      [`PUT ${path('/inputs/')}`]: ({ body }) => {
        stored = secondInput({ entered: true, input: body as ContractInput['input'] });
        return { body: { ...run(), version: 4 } };
      },
    });
    show('inputs');
    await ready('payroll-input-table');
    const last = dom.getByTestId(field('daysWorked', CONTRACT_2));
    last.focus();
    typeIn(field('daysWorked', CONTRACT_2), '20');
    fireEvent.keyDown(last, { key: 'Enter' });
    typeIn(field('overtimeHours', CONTRACT), '3');
    await waitFor(() => {
      expect(text(`payroll-input-row-${CONTRACT_2}`)).toContain('Въведено');
    });
    expect(document.activeElement).toBe(last);
    expect(dom.getByTestId<HTMLInputElement>(field('overtimeHours', CONTRACT)).value).toBe('3');
  });

  it('do not save a wrong number and say which row is wrong', async () => {
    const sent = vatBff(runAnswers());
    show('inputs');
    await ready('payroll-input-table');
    typeIn(field('daysWorked', CONTRACT), '40');
    fireEvent.keyDown(dom.getByTestId(field('daysWorked', CONTRACT)), { key: 'Enter' });
    await ready(`payroll-input-wrong-${CONTRACT}`);
    expect(sent.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('have a column for each kind in use and for one that is added', async () => {
    const used = input({ input: { items: [{ kind: 'BONUS', amount: '50.00' }] } });
    vatBff(runAnswers(view(), [used, secondInput()]));
    show('inputs');
    await ready('payroll-input-table');
    expect(dom.getByTestId<HTMLInputElement>(field('item:BONUS', CONTRACT)).value).toBe('50.00');
    expect(dom.queryByTestId(field('deduction:LOAN', CONTRACT))).toBeNull();
    click('payroll-column-add');
    click('payroll-column-LOAN');
    expect(dom.getByTestId(field('deduction:LOAN', CONTRACT))).toBeTruthy();
  });

  it('open in a form with what only a person knows, explained', async () => {
    const sent = vatBff({ ...runAnswers(), [`PUT ${path('/inputs/')}`]: { body: run() } });
    show('inputs');
    await ready('payroll-input-table');
    click(`payroll-input-open-${CONTRACT}`);
    await ready('payroll-input-form');
    expect(text('payroll-by-hand')).toContain('неплатеният отпуск');
    typeIn('payroll-form-unpaidDaysBefore', '5');
    click('payroll-input-save');
    await waitFor(() => {
      expect(sent.find((c) => c.method === 'PUT')?.body).toMatchObject({ unpaidDaysBefore: 5 });
    });
  });

  it('are cards on a phone and in a month that is not open', async () => {
    setWidth(390);
    vatBff(runAnswers());
    const phone = show('inputs');
    await ready('payroll-input-cards');
    click(`payroll-input-open-${CONTRACT}`);
    await ready('payroll-input-form');
    expect(dom.queryByTestId('payroll-input-cards')).toBeNull();
    click('payroll-input-back');
    expect(dom.getByTestId('payroll-input-cards')).toBeTruthy();
    phone.unmount();
    setWidth(1280);
    vatBff(runAnswers(view({ run: run('closed', []) })));
    show('inputs', PAYROLL_WRITER);
    await ready('payroll-input-cards');
    click(`payroll-input-open-${CONTRACT}`);
    await ready('payroll-input-locked');
    expect(dom.queryByTestId('payroll-input-save')).toBeNull();
  });
});

describe('the payslips', () => {
  it('are a table with the total, and one opens with an explanation under each line', async () => {
    vatBff(runAnswers());
    show('payslips');
    await ready('payroll-sheet');
    expect(text('payroll-sheet')).toContain('2 340,00');
    click(`payroll-sheet-${CONTRACT}`);
    await ready('payroll-slip');
    expect(text('payroll-line-BASIC')).toContain('За 18 от 20 дни');
    expect(text('payroll-insurable-why')).toContain('минималният осигурителен доход е 700,00 €');
    expect(text('payroll-contribution-PENSION')).toContain('56,00 €');
    expect(text('payroll-tax-line')).toContain('Процент от основата');
    click('payroll-slip-back');
    expect(dom.getByTestId('payroll-sheet')).toBeTruthy();
  });

  it('say how social expenses come on top of the minimum income', async () => {
    const insurable = {
      ...pay().insurable,
      pay: '650.00',
      amount: '850.00',
      reason: 'floor',
      outsideFloor: '150.00',
    };
    const detail = payslip({ pay: pay({ insurable }) });
    vatBff({
      ...runAnswers(),
      [SLIP_AT]: {
        body: { revision: null, currency: 'EUR', packVersion: '1', payslip: detail },
      },
    });
    show('payslips');
    await ready('payroll-sheet');
    click(`payroll-sheet-${CONTRACT}`);
    await ready('payroll-slip');
    expect(text('payroll-insurable-why')).toContain('Социалните разходи, 150,00 €');
  });

  it('of a civil contract show what a person has to check about the tax', async () => {
    const { contributions, tax, verify, notChecked } = pay();
    const civil = {
      pack: { currency: 'EUR', packVersion: '1', packChecksum: 'c' },
      income: '1000.00',
      expensePercent: '25',
      expenses: '250.00',
      base: '750.00',
      insurance: 'insured',
      insurable: '750.00',
      contributions,
      tax,
      employeeContributions: '89.85',
      payerContributions: '118.65',
      paidOut: '844.13',
      payerCost: '1118.65',
      findings: [finding({ code: 'civil.reduced_capacity', severity: 'warning' })],
      verify,
      notChecked,
    };
    vatBff({
      ...runAnswers(),
      [SLIP_AT]: {
        body: {
          revision: null,
          currency: 'EUR',
          packVersion: '1',
          payslip: payslip({ kind: 'civil', pay: null, civil }),
        },
      },
    });
    show('payslips');
    await ready('payroll-sheet');
    click(`payroll-sheet-${CONTRACT}`);
    await ready('payroll-slip');
    expect(text('payroll-slip-findings')).toContain('Измислена грешка');
    expect(dom.getByTestId('payroll-civil-why')).toBeTruthy();
  });

  it('are cards on a phone', async () => {
    setWidth(390);
    vatBff(runAnswers());
    show('payslips');
    await ready('payroll-sheet-cards');
    expect(dom.queryByTestId('payroll-sheet')).toBeNull();
  });
});

describe('the checks', () => {
  it('say what is missing, what is found with the way to it, and what nobody confirmed or checked', async () => {
    const shown: RunView = view({
      missing: [{ code: 'person_identifier', count: 2, blocking: true }],
      findings: [finding()],
    });
    vatBff(runAnswers(shown));
    const { container } = show('checks');
    await ready('payroll-missing-person_identifier');
    expect(text('payroll-missing-person_identifier')).toContain('2');
    expect(container.textContent).toContain('Измислена грешка');
    expect(container.textContent).toContain('поле 21: Осигурителен доход');
    expect(text('payroll-checks-verify-list')).toContain('Непотвърдено правило');
    expect(text('payroll-checks-unchecked-list')).toContain('Непроверено нещо');
    click(`payroll-finding-go-P90-${CONTRACT}`);
    await ready('payroll-slip');
  });
});

describe('the declarations and payments', () => {
  it('show declaration 1 by field and declaration 6 by kind, and say first that there is no file', async () => {
    vatBff(runAnswers());
    show('declarations');
    await ready('payroll-no-file');
    expect(text('payroll-no-file')).toContain('не прави файл');
    click(`payroll-d1-${CONTRACT}`);
    const fields = text(`payroll-d1-fields-${CONTRACT}`);
    expect(fields.indexOf('Месец')).toBeLessThan(fields.indexOf('Осигурителен доход'));
    expect(text('payroll-d6-5')).toContain('98,00 €');
  });

  it('show what differs from the filed month', async () => {
    const correction = {
      ofRevision: 1,
      declaration1: [{ ref: `${CONTRACT}:deleted`, fields: { '21': '700.00' } }],
      accounts: [{ account: 'social', filed: '600.00', now: '650.00', difference: '50.00' }],
      findings: [],
      verify: [],
    };
    vatBff({
      ...runAnswers(view({ hasCorrection: true })),
      [`GET ${path('/declarations')}`]: { body: declarations({ correction }) },
    });
    show();
    await ready('payroll-to-correction');
    click('payroll-to-correction');
    await ready('payroll-correction-social');
    expect(text('payroll-correction-social')).toContain('+50,00 €');
    expect(text(`payroll-d1-${CONTRACT}:deleted`)).toContain('за заличаване');
  });

  it('give each account its sum and last day, and start no payment', async () => {
    vatBff(runAnswers());
    const { container } = show('payments');
    await ready('payroll-payment-social');
    expect(text('payroll-payment-social')).toContain('600,00 €');
    expect(text('payroll-payment-due-tax')).toContain('28');
    expect(dom.getByTestId('payroll-due-declaration_1_monthly')).toBeTruthy();
    expect(container.textContent).toContain('не превежда пари');
  });
});

const compared = (period: string, gross: string) => ({
  runId: RUN,
  period,
  revision: null,
  currency: 'EUR',
  totals: totals({ gross }),
});

describe('the month before and the history', () => {
  const rows = [
    {
      ref: CONTRACT_2,
      personName: 'Second Worker',
      contractNumber: '8',
      before: null,
      now: slip(),
    },
    {
      ref: CONTRACT,
      personName: 'Sample Worker',
      contractNumber: '7',
      before: slip({ gross: '1000.00' }),
      now: slip(),
    },
  ];

  it('puts a large change first and says it in words', async () => {
    const large = finding({ code: 'P11', severity: 'warning', text: said('Голяма разлика') });
    vatBff({
      ...runAnswers(view({ findings: [large] })),
      [`GET ${path('/comparison')}`]: {
        body: { now: compared('2026-11', '3000.00'), before: compared('2026-10', '2500.00'), rows },
      },
    });
    show('compare');
    await ready('payroll-compare-table');
    expect(text('payroll-compare-totals')).toContain('+500,00');
    const [, first, second] = within(dom.getByTestId('payroll-compare-table')).getAllByRole('row');
    expect(first?.textContent).toContain('Голяма промяна');
    expect(second?.textContent).toContain('Нов в този месец');
  });

  it('says when there is no month before', async () => {
    vatBff({
      ...runAnswers(),
      [`GET ${path('/comparison')}`]: {
        body: { now: compared('2026-11', '3000.00'), before: null, rows: [] },
      },
    });
    show('compare');
    await ready('payroll-compare-none');
    expect(dom.queryByTestId('payroll-compare-table')).toBeNull();
  });

  it('keeps every close and opens its payslips as they were', async () => {
    const snapshot = {
      revision: 1,
      packVersion: '2026.5.0',
      packChecksum: 'abc',
      currency: 'EUR',
      totals: totals(),
      checksum: 'abc',
      closedAt: '2026-12-05T10:00:00Z',
      closedBy: MEMBER,
    };
    const sent = vatBff({
      ...runAnswers(view({ run: run('open', [], { closes: 1, filedRevision: 1 }) })),
      [`GET ${path('/snapshots')}`]: { body: { items: [snapshot] } },
      [`GET ${path('/history')}`]: { body: { items: [] } },
      [`GET ${path('/payslips?revision=1')}`]: {
        body: { revision: 1, currency: 'EUR', items: [slip()], totals: totals() },
      },
    });
    show('history');
    await ready('payroll-close-1');
    expect(text('payroll-close-1')).toContain('подадено');
    click('payroll-close-payslips-1');
    await ready('payroll-sheet-revision');
    expect(sent.some((c) => c.path.endsWith('/payslips?revision=1'))).toBe(true);
  });
});
