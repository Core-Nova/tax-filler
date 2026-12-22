// @vitest-environment jsdom
import type { RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ProposalDetailScreen } from '../src/features/firm/components/ProposalDetailScreen';
import type { FeeLetter } from '../src/features/feeLetter';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => vi.useRealTimers());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = (value: unknown) => vi.fn().mockResolvedValue(value);
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const status = (key: string) => ({ key, label: key, tone: 'info' as const });

const manager = me({ permissions: ['firm.read', 'firm.manage', 'client.read'] });
const PROPOSAL = '11111111-2222-4333-8444-555555555553';

const proposal = (key: 'draft' | 'sent') =>
  record({
    id: PROPOSAL,
    data: {
      title: 'Renewal offer',
      lines: [
        {
          serviceKey: 'vat_monthly',
          from: '2027-01-01',
          fee: { amount: '155.25', currency: 'EUR' },
        },
        { serviceKey: 'payroll', from: '2027-01-01', fee: { amount: '90.00', currency: 'EUR' } },
      ],
    },
    status: status(key),
    actions: [],
  });

const letter = (state: 'draft' | 'sent'): FeeLetter => ({
  id: '11111111-2222-4333-8444-555555555551',
  clientId: '11111111-2222-4333-8444-555555555552',
  proposalId: PROPOSAL,
  status: state,
  createdAt: '2026-12-10T09:00:00Z',
  sentAt: state === 'sent' ? '2026-12-11T09:00:00Z' : null,
  lines: [
    {
      serviceKey: 'vat_monthly',
      periodFrom: '2025-01-01',
      periodTo: '2025-12-31',
      previousFee: { amount: '100.00', currency: 'BGN' },
      newFee: { amount: '103.50', currency: 'BGN' },
      effectiveFrom: '2027-02-01',
    },
    {
      serviceKey: 'payroll',
      periodFrom: '2026-01-01',
      periodTo: null,
      previousFee: { amount: '87.00', currency: 'EUR' },
      newFee: { amount: '90.00', currency: 'EUR' },
      effectiveFrom: '2027-02-01',
    },
  ],
});

function api(state: 'draft' | 'sent', over: Partial<FirmApi>): FirmApi {
  const list = vi.fn(() => Promise.resolve(page([])));
  const get = vi.fn(() => Promise.resolve(proposal(state)));
  const history = vi.fn(() => Promise.resolve({ items: [], nextCursor: null }));
  return fakeApi({ list, get, history, ...over });
}

async function openSection(state: 'draft' | 'sent', over: Partial<FirmApi>) {
  const fake = api(state, over);
  renderFirm(<ProposalDetailScreen id={PROPOSAL} />, fake, manager);
  await waitFor(() => dom.getByTestId(`fee-letter-toggle-${PROPOSAL}`));
  click(`fee-letter-toggle-${PROPOSAL}`);
  return fake;
}

describe('Fee-change letter on the proposal screen', () => {
  it('reads nothing until the section is opened, then shows each line with its own currency', async () => {
    const feeLetter = ok(letter('sent'));
    const fake = api('sent', { feeLetter });
    renderFirm(<ProposalDetailScreen id={PROPOSAL} />, fake, manager);
    await waitFor(() => dom.getByTestId(`fee-letter-toggle-${PROPOSAL}`));
    expect(feeLetter).not.toHaveBeenCalled();
    click(`fee-letter-toggle-${PROPOSAL}`);
    await waitFor(() => dom.getByTestId(`fee-letter-${PROPOSAL}`));
    expect(feeLetter).toHaveBeenCalledWith(PROPOSAL);
    expect(text('fee-letter-state')).toContain('Изпратено');
    expect(text('fee-letter-line-0-vat_monthly')).toContain('100,00 лв.');
    expect(text('fee-letter-line-0-vat_monthly')).toContain('103,50 лв.');
    expect(text('fee-letter-line-1-payroll')).toContain('87,00 €');
    expect(text('fee-letter-line-1-payroll')).toContain('90,00 €');
    expect(text('fee-letter-line-1-payroll')).toContain('01.02.2027');
    // a sent letter is read-only: no form to change the fees
    expect(dom.queryByTestId('fee-change-form')).toBeNull();
  });

  it('says so when the proposal has no letter, and when it cannot be read', async () => {
    const none = vi.fn().mockRejectedValue(new ApiError(404, 'not_found'));
    await openSection('draft', { feeLetter: none });
    await waitFor(() => dom.getByTestId('fee-letter-none'));
    expect(dom.getByTestId('fee-change-form')).toBeTruthy();
  });

  it('shows a failed read as unavailable', async () => {
    await openSection('sent', { feeLetter: vi.fn().mockRejectedValue(new ApiError(503, 'down')) });
    expect(await dom.findByTestId('fee-letter-error')).toBeTruthy();
  });

  it('applies a percent to a draft with If-Match data, then reads the letter again', async () => {
    const feeLetter = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(404, 'not_found'))
      .mockResolvedValue(letter('draft'));
    const changeProposalFees = ok(proposal('draft'));
    await openSection('draft', { feeLetter, changeProposalFees });
    await waitFor(() => dom.getByTestId('fee-letter-none'));
    expect(dom.getByTestId('fee-change-apply').hasAttribute('disabled')).toBe(true);
    type('fee-change-percent', '3,5');
    await waitFor(() => {
      expect(dom.getByTestId('fee-change-apply').hasAttribute('disabled')).toBe(false);
    });
    click('fee-change-apply');
    await waitFor(() => {
      expect(changeProposalFees).toHaveBeenCalledWith(PROPOSAL, 3, '3.5');
    });
    await waitFor(() => {
      expect(text(`fee-letter-${PROPOSAL}`)).toContain('Чернова');
    });
    expect(feeLetter).toHaveBeenCalledTimes(2);
    dom.getByTestId('fee-change-done');
  });

  it('shows the notice-period refusal next to the date of the refused line', async () => {
    const refused = new ApiError(400, 'notice_period', undefined, [
      { field: 'lines[1].from', code: 'notice_period' },
    ]);
    const changeProposalFees = vi.fn().mockRejectedValue(refused);
    await openSection('draft', {
      feeLetter: vi.fn().mockRejectedValue(new ApiError(404, 'not_found')),
      changeProposalFees,
    });
    await waitFor(() => dom.getByTestId('fee-change-percent'));
    type('fee-change-percent', '5');
    await waitFor(() => {
      expect(dom.getByTestId('fee-change-apply').hasAttribute('disabled')).toBe(false);
    });
    click('fee-change-apply');
    await waitFor(() => dom.getByTestId('fee-change-date-error-1'));
    expect(dom.queryByTestId('fee-change-date-error-0')).toBeNull();
    expect(dom.getByTestId('fee-change-date-error-1').getAttribute('role')).toBe('alert');
    expect(text('fee-change-date-error-1')).toContain('твърде близо');
    expect(dom.queryByTestId('fee-change-problem')).toBeNull();
  });

  it('says when the percent is out of range or the proposal changed meanwhile', async () => {
    const changeProposalFees = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'out_of_range'))
      .mockRejectedValueOnce(new ApiError(409, 'version_conflict'));
    await openSection('draft', {
      feeLetter: vi.fn().mockRejectedValue(new ApiError(404, 'not_found')),
      changeProposalFees,
    });
    await waitFor(() => dom.getByTestId('fee-change-percent'));
    type('fee-change-percent', '99');
    await waitFor(() => {
      expect(dom.getByTestId('fee-change-apply').hasAttribute('disabled')).toBe(false);
    });
    click('fee-change-apply');
    await waitFor(() => {
      expect(text('fee-change-problem')).toContain('от -50 до 100');
    });
    await waitFor(() => {
      expect(dom.getByTestId('fee-change-apply').hasAttribute('disabled')).toBe(false);
    });
    click('fee-change-apply');
    await waitFor(() => {
      expect(text('fee-change-problem')).toContain('променено');
    });
  });
});
