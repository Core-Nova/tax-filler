// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { type ProposalsApi, ProposalsApiContext } from '../src/features/portal/api/proposalsApi';
import { ProposalScreen, ProposalsScreen } from '../src/features/portal/components/ProposalsScreen';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

beforeEach(() => {
  router.push.mockReset();
});

const ID = '11111111-2222-4333-8444-555555555555';
const CLIENT = '22222222-3333-4444-8555-666666666666';
const answers = (value: unknown) => vi.fn().mockResolvedValue(value);
const unused = () => vi.fn().mockRejectedValue(new Error('not used'));

const proposal = {
  id: ID,
  clientId: CLIENT,
  status: 'viewed' as const,
  title: 'Bookkeeping and VAT',
  letter: 'Example letter text',
  lines: [],
  open: true,
};

const sentLetter = {
  id: '11111111-2222-4333-8444-555555555561',
  clientId: CLIENT,
  proposalId: ID,
  status: 'sent' as const,
  createdAt: '2026-12-10T09:00:00Z',
  sentAt: '2026-12-11T09:00:00Z',
  lines: [
    {
      serviceKey: 'vat_monthly',
      periodFrom: '2026-01-01',
      periodTo: null,
      previousFee: { amount: '150.00', currency: 'EUR' },
      newFee: { amount: '155.25', currency: 'EUR' },
      effectiveFrom: '2027-02-01',
    },
  ],
};

function fakeApi(over: Partial<ProposalsApi>): ProposalsApi {
  return {
    list: unused(),
    get: unused(),
    accept: unused(),
    decline: unused(),
    feeLetter: unused(),
    feeLetters: unused(),
    contractCopy: unused(),
    withdraw: unused(),
    ...over,
  };
}

function show(api: ProposalsApi, ui: ReactElement) {
  return renderPortal(
    <ProposalsApiContext.Provider value={api}>{ui}</ProposalsApiContext.Provider>,
    fakePortalApi(),
  );
}

describe('Fee-change letter in the portal', () => {
  it('shows the sent letter on the proposal page, read-only', async () => {
    show(
      fakeApi({ get: answers(proposal), feeLetter: answers(sentLetter) }),
      <ProposalScreen id={ID} />,
    );
    await waitFor(() => dom.getByTestId('proposal-fee-letter'));
    const letter = dom.getByTestId('proposal-fee-letter').textContent;
    expect(letter).toContain('150,00 €');
    expect(letter).toContain('155,25 €');
    expect(letter).toContain('01.02.2027');
    expect(dom.getByTestId('fee-letter-state').textContent).toContain('Изпратено');
    expect(dom.queryByTestId('fee-change-form')).toBeNull();
    expect(dom.getByRole('heading', { name: /Писмо за промяна|Fee-change letter/ })).toBeTruthy();
  });

  it('shows no letter section when the proposal has none or the firm has the flow off', async () => {
    show(
      fakeApi({
        get: answers(proposal),
        feeLetter: vi.fn().mockRejectedValue(new ApiError(404, 'not_found')),
      }),
      <ProposalScreen id={ID} />,
    );
    await waitFor(() => dom.getByTestId('proposal-letter'));
    await waitFor(() => {
      expect(dom.queryByTestId('proposal-fee-letter')).toBeNull();
    });
  });

  it('reaches the letters from the proposals list, and a tap opens the proposal they belong to', async () => {
    show(
      fakeApi({
        list: answers({ items: [proposal] }),
        feeLetters: answers({ items: [sentLetter] }),
      }),
      <ProposalsScreen />,
    );
    await waitFor(() => dom.getByTestId(`fee-letter-link-${ID}`));
    fireEvent.click(dom.getByTestId(`fee-letter-link-${ID}`));
    expect(router.push).toHaveBeenCalledWith(`/portal/proposals/${ID}`);
  });

  it('has no letters block without letters', async () => {
    show(
      fakeApi({ list: answers({ items: [proposal] }), feeLetters: answers({ items: [] }) }),
      <ProposalsScreen />,
    );
    await waitFor(() => dom.getByTestId(`proposal-${ID}`));
    expect(dom.queryByTestId('fee-letter-links')).toBeNull();
  });
});
