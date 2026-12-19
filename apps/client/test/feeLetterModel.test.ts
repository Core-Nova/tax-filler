import { describe, expect, it } from 'vitest';
import {
  PERCENT,
  feeChangeProblem,
  feeLetterRows,
  noticePeriodLines,
  percentOf,
  type FeeLetter,
} from '../src/features/feeLetter';

const letter: FeeLetter = {
  id: '11111111-2222-4333-8444-555555555551',
  clientId: '11111111-2222-4333-8444-555555555552',
  proposalId: '11111111-2222-4333-8444-555555555553',
  status: 'draft',
  createdAt: '2026-12-10T09:00:00Z',
  sentAt: null,
  lines: [
    {
      serviceKey: 'vat_monthly',
      entityId: null,
      periodFrom: '2026-01-01',
      periodTo: '2026-12-31',
      previousFee: { amount: '150.00', currency: 'EUR' },
      newFee: { amount: '155.25', currency: 'EUR' },
      effectiveFrom: '2027-02-01',
    },
    {
      serviceKey: 'payroll',
      periodFrom: '2025-01-01',
      periodTo: null,
      previousFee: { amount: '0.10', currency: 'BGN' },
      newFee: { amount: '0.11', currency: 'BGN' },
      effectiveFrom: '2026-03-01',
    },
  ],
};

const refusal = (status: number, code: string, errors: { field: string; code: string }[] = []) =>
  feeChangeProblem({ status, code, errors });

describe('fee-change letter model', () => {
  it('shows each fee in its own line currency as regrouped text, never as a number', () => {
    const rows = feeLetterRows(letter, 'en', (key) => (key === 'payroll' ? 'Payroll' : key));
    expect(rows[0]).toMatchObject({
      service: 'vat_monthly',
      period: { from: '01/01/2026', to: '31/12/2026' },
      previousFee: '150.00 €',
      newFee: '155.25 €',
      appliesFrom: '01/02/2027',
    });
    expect(rows[1]).toMatchObject({
      service: 'Payroll',
      previousFee: '0.10 лв.',
      newFee: '0.11 лв.',
    });
    expect(rows[1]?.period).toEqual({ from: '01/01/2025' });
    expect(feeLetterRows(letter, 'bg')[0]?.newFee).toBe('155,25 €');
  });

  it('finds the lines whose start date was refused for the notice period', () => {
    expect(
      noticePeriodLines([
        { field: 'lines[1].from', code: 'notice_period' },
        { field: 'lines[0].from', code: 'required' },
        { field: 'percent', code: 'notice_period' },
        { field: 'lines[12].from', code: 'notice_period' },
      ]),
    ).toEqual([1, 12]);
  });

  it('tells the refusals of a fee change apart', () => {
    expect(
      refusal(400, 'notice_period', [{ field: 'lines[0].from', code: 'notice_period' }]),
    ).toEqual({ kind: 'notice', lines: [0] });
    expect(refusal(400, 'out_of_range')).toEqual({ kind: 'percent' });
    expect(refusal(409, 'transition_not_allowed')).toEqual({ kind: 'notDraft' });
    expect(refusal(409, 'version_conflict')).toEqual({ kind: 'conflict' });
    expect(refusal(428, 'precondition_required')).toEqual({ kind: 'conflict' });
    expect(refusal(403, 'permission_missing')).toEqual({ kind: 'forbidden' });
    expect(refusal(500, 'boom')).toEqual({ kind: 'failed' });
  });

  it('takes a percent as decimal text with a point or a comma', () => {
    expect(percentOf(' 3,5 ')).toBe('3.5');
    for (const ok of ['3', '-12.5', '100', '0.25']) expect(PERCENT.test(ok)).toBe(true);
    for (const bad of ['', '3.555', '1e3', 'abc', '1000']) expect(PERCENT.test(bad)).toBe(false);
  });
});
