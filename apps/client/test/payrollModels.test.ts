import { afterEach, describe, expect, it } from 'vitest';
import { tabsFor } from '../src/features/firm/model/clientTabs';
import { navGroups } from '../src/features/firm/model/workspaceNav';
import {
  absenceProblem,
  absenceDraft,
  nextPart,
} from '../src/features/firm/payroll/model/absenceDraft';
import { seesPayroll } from '../src/features/firm/payroll/model/access';
import { absenceOn, daysOf } from '../src/features/firm/payroll/model/calendar';
import {
  blockersOf,
  findingText,
  missingKey,
  orderedFindings,
} from '../src/features/firm/payroll/model/checks';
import {
  difference,
  largeChanges,
  signed,
  stateOf,
} from '../src/features/firm/payroll/model/comparison';
import {
  amendmentChanges,
  contractCreate,
  contractDraft,
  contractPatch,
  stepProblems,
} from '../src/features/firm/payroll/model/contractDraft';
import {
  inputBody,
  inputDraft,
  inputProblems,
} from '../src/features/firm/payroll/model/inputDraft';
import { payrollNotice } from '../src/features/firm/payroll/model/notices';
import { declarationsDue, paymentsOf } from '../src/features/firm/payroll/model/payments';
import {
  personDraft,
  personPatch,
  personProblem,
} from '../src/features/firm/payroll/model/personDraft';
import { parseSection } from '../src/features/firm/payroll/model/sections';
import {
  settingsDraft,
  settingsPatch,
  settingsProblem,
} from '../src/features/firm/payroll/model/taxPaidDraft';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { payrollMessages } from '../src/i18n/payrollMessages';
import { me } from './firmFixtures';
import {
  CONTRACT,
  PAYROLL_READER,
  absence,
  contract,
  due,
  finding,
  input,
  layout,
  person,
  run,
  slip,
  totals,
} from './payrollFixtures';

const problem = (code: string, details: Record<string, unknown> = {}, status = 409) => ({
  status,
  code,
  errors: [],
  details,
});

afterEach(() => {
  setFlagOverride('firm.payroll', undefined);
  setFlagOverride('firm.accounting', undefined);
});

const menuOf = (who: Parameters<typeof navGroups>[0]) =>
  navGroups(who).flatMap((g) => g.items.map((i) => i.key));

describe('who sees payroll', () => {
  const reader = me({ permissions: PAYROLL_READER });

  it('needs both flags and its own right, in the menu and in the client tabs', () => {
    setFlagOverride('firm.payroll', true);
    setFlagOverride('firm.accounting', false);
    expect(seesPayroll(reader)).toBe(false);
    setFlagOverride('firm.accounting', true);
    expect(seesPayroll(reader)).toBe(true);
    expect(seesPayroll(me({ permissions: ['firm.read', 'accounting.read'] }))).toBe(false);
    expect(menuOf(reader)).toContain('payroll');
    setFlagOverride('firm.payroll', false);
    expect(menuOf(reader)).not.toContain('payroll');
  });

  it('opens the Accounting tab for a member who may read only payroll', () => {
    setFlagOverride('firm.payroll', true);
    setFlagOverride('firm.accounting', true);
    const only = me({ permissions: ['firm.read', 'client.read', 'accounting.payroll.read'] });
    expect(tabsFor(only)).toContain('accounting');
    expect(tabsFor(me({ permissions: ['firm.read', 'client.read'] }))).not.toContain('accounting');
  });
});

describe('a person', () => {
  it('may be entered without a number, never with a wrong one, and an edit does not erase the stored one', () => {
    const draft = personDraft(person());
    expect(draft.identifier).toBe('');
    expect(personProblem(draft)).toBeNull();
    expect(personPatch(draft)).not.toHaveProperty('identifier');
    expect(personProblem({ ...draft, identifier: '12' })).toBe('identifier');
    expect(personProblem({ ...draft, lastName: ' ' })).toBe('lastName');
    expect(personPatch({ ...draft, identifier: '0000000000' })).toMatchObject({
      identifierKind: 'personal_number',
      identifier: '0000000000',
    });
  });
});

describe('a contract', () => {
  const { terms: first } = contract().data;
  const later = first.map((t) => ({ ...t, from: '2026-06-01', basicPay: '1800.00' }));
  const raised = contract({ terms: [...first, ...later] });

  it('is checked step by step', () => {
    const empty = contractDraft(null, '2026-11-01');
    expect(stepProblems(empty, 'contract')).toEqual({ number: 'required', startedOn: 'required' });
    const typed = { ...empty, number: '9', startedOn: '05.01.2026', endedOn: '01.01.2026' };
    expect(stepProblems(typed, 'contract')).toEqual({ endedOn: 'order' });
    expect(stepProblems({ ...typed, basicPay: 'a lot' }, 'pay')).toMatchObject({
      basicPay: 'amount',
    });
    expect(
      contractCreate({ ...typed, endedOn: '', basicPay: '1 500,5' }, 'p').terms[0],
    ).toMatchObject({ from: '2026-01-05', basicPay: '1500.50' });
  });

  it('sends with an agreement only what differs from the terms of the day before it', () => {
    const draft = {
      ...contractDraft(raised, '2026-11-30'),
      basicPay: '2000',
      agreementNumber: '2',
    };
    expect(amendmentChanges(raised, draft, '2026-12-01')).toEqual({
      basicPay: '2000.00',
      agreementNumber: '2',
    });
    const same = contractDraft(raised, '2026-11-30');
    expect(amendmentChanges(raised, same, '2026-12-01')).toEqual({});
  });

  it('corrects the terms in force and leaves the earlier ones', () => {
    const draft = { ...contractDraft(raised, '2026-11-30'), basicPay: '1900' };
    const { terms = [] } = contractPatch(raised, draft, '2026-11-30');
    expect(terms.map((t) => t.basicPay)).toEqual(['1500.00', '1900.00']);
  });
});

describe('an absence', () => {
  it('needs a contract, a kind and an order of days, and the next part starts a day later', () => {
    const draft = absenceDraft(absence());
    expect(absenceProblem(draft)).toBeNull();
    expect(absenceProblem({ ...draft, kind: '' })).toBe('kind');
    expect(absenceProblem({ ...draft, to: '01.11.2026' })).toBe('to');
    expect(nextPart(draft)).toMatchObject({ contractId: CONTRACT, kind: '', from: '05.11.2026' });
  });

  it('is found on its days in a calendar that knows the days off', () => {
    const days = daysOf('2026-11', layout.daysOff);
    expect(days).toHaveLength(30);
    expect(days.filter((d) => d.off).map((d) => d.number)).toEqual([
      1, 2, 7, 8, 14, 15, 21, 22, 28, 29,
    ]);
    expect(absenceOn([absence()], CONTRACT, '2026-11-04')?.id).toBe(absence().id);
    expect(absenceOn([absence()], CONTRACT, '2026-11-05')).toBeUndefined();
  });
});

describe('the numbers of a month', () => {
  it('keep every amount, also of a kind stored twice, and drop only zeros', () => {
    const stored = input({
      input: {
        items: [
          { kind: 'BONUS', amount: '10.10' },
          { kind: 'BONUS', amount: '0.20' },
        ],
        deductions: [{ kind: 'LOAN', amount: '5.00', consent: true }],
        unpaidDaysBefore: 4,
        leaveBalance: 0,
      },
    });
    const draft = inputDraft(stored);
    expect(draft.items).toEqual({ BONUS: '10.30' });
    expect(inputBody({ ...draft, items: { ...draft.items, OVERTIME: '0' } })).toMatchObject({
      items: [{ kind: 'BONUS', amount: '10.30' }],
      deductions: [{ kind: 'LOAN', amount: '5.00', consent: true }],
      unpaidDaysBefore: 4,
      leaveBalance: 0,
      daysWorked: null,
    });
  });

  it('refuse what is not a number, too many days and half an averaging period', () => {
    const draft = inputDraft(input());
    expect(inputProblems(draft)).toEqual({});
    const numbers = { ...draft.numbers, daysWorked: '32', averagingOrder: '2' };
    expect(inputProblems({ ...draft, numbers, items: { BONUS: 'x' } })).toEqual({
      daysWorked: 'number',
      averagingOrder: 'averaging',
      'item:BONUS': 'amount',
    });
  });
});

describe('when the pay was paid', () => {
  it('cannot be before its month, and each tax row needs a month and an amount', () => {
    const draft = settingsDraft(run());
    expect(settingsProblem({ ...draft, paidIn: '10.2026' }, '2026-11')).toBe('paidIn');
    const row = { month: '10.2026', withheld: '', advance: '' };
    expect(settingsProblem({ ...draft, taxPaid: [row] }, '2026-11')).toBe('taxPaid');
    const typed = { ...draft, paidIn: '12.2026', taxPaid: [{ ...row, withheld: '12,5' }] };
    expect(settingsProblem(typed, '2026-11')).toBeNull();
    expect(settingsPatch(typed)).toEqual({
      paidIn: '2026-12',
      notAccrued: false,
      taxPaid: [{ month: '2026-10', withheld: '12.50', advance: null }],
    });
  });
});

describe('what stops a month', () => {
  it('counts what is missing and what blocks, and puts the blocking findings first', () => {
    const warning = finding({ code: 'P11', severity: 'warning' });
    const missing = [
      { code: 'no_people', count: 0, blocking: true },
      { code: 'previous_month_open', count: 1, blocking: false },
    ] as const;
    expect(blockersOf({ missing: [...missing], blockingFindings: 2 })).toBe(3);
    expect(orderedFindings([warning, finding()]).map((f) => f.code)).toEqual(['P90', 'P11']);
    expect(findingText('P91', [], layout, 'bg')).toBe('Правило от пакета');
    expect(findingText('P00', [], layout, 'bg')).toBeNull();
    expect(missingKey('something_new')).toBe('firm.payroll.missing.other');
  });

  it('has a sentence for every refusal of the service in both languages', () => {
    const codes = [
      'period_incomplete',
      'payroll_blocked',
      'payroll_month_locked',
      'payroll_not_computed',
      'entries_changed',
      'reviewer_must_differ',
      'approval_required',
      'engine_unavailable',
    ];
    for (const code of codes) {
      const { key } = payrollNotice(problem(code));
      expect(key).toBe(`firm.payroll.problem.${code}`);
      expect(payrollMessages.bg).toHaveProperty([key]);
      expect(payrollMessages.en).toHaveProperty([key]);
    }
    expect(payrollNotice(problem('new_code', {}, 422)).key).toBe('firm.payroll.problem.invalid');
  });

  it('keeps the months, the findings and the reason behind a refusal', () => {
    const locked = payrollNotice(problem('payroll_month_locked', { months: ['2026-10'] }));
    expect(locked.missing).toEqual(['2026-10']);
    const refused = payrollNotice(problem('delete_not_allowed', { reason: 'in_use' }));
    expect(refused.key).toBe('firm.payroll.problem.delete_in_use');
  });
});

describe('payments and the month before', () => {
  it('gives each account its last day and keeps one without a deadline', () => {
    const paid = paymentsOf(totals().accounts, [
      due('declaration_6_monthly'),
      due('contributions_payment_monthly'),
    ]);
    expect(paid.map((p) => [p.account, p.due?.rule ?? null])).toEqual([
      ['social', 'contributions_payment_monthly'],
      ['health', 'contributions_payment_monthly'],
      ['tax', null],
    ]);
    expect(
      declarationsDue([due('declaration_1_monthly'), due('contributions_payment_monthly')]),
    ).toHaveLength(1);
  });

  it('subtracts exactly and names who is new, who left and what the engine calls large', () => {
    expect(difference('0.30', '0.10')).toBe('0.20');
    expect(difference('100.00', '250.50')).toBe('-150.50');
    expect(difference('5.00', '5.00')).toBe('');
    expect(signed('12.00', '12,00')).toBe('+12,00');
    expect(signed('-12.00', '-12,00')).toBe('-12,00');
    expect(signed('0.00', '0,00')).toBe('0,00');
    const row = { ref: CONTRACT, personName: 'Sample Worker', contractNumber: '7' };
    expect(stateOf({ ...row, before: null, now: slip() })).toBe('new');
    expect(stateOf({ ...row, before: slip(), now: null })).toBe('left');
    expect([...largeChanges([finding({ code: 'P11' }), finding()])]).toEqual([CONTRACT]);
  });
});

describe('the copy', () => {
  it('has the same keys in both languages and never says that a month is sent', () => {
    expect(Object.keys(payrollMessages.bg)).toEqual(Object.keys(payrollMessages.en));
    expect(Object.values(payrollMessages.bg).filter((t) => /изпратен/i.test(t))).toEqual([]);
    expect(Object.values(payrollMessages.en).filter((t) => /\bsent\b/i.test(t))).toEqual([]);
  });

  it('opens the overview for a section it does not know', () => {
    expect(parseSection('payslips')).toBe('payslips');
    expect(parseSection('nothing')).toBe('overview');
  });
});
