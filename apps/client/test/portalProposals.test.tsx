// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import {
  type PortalProposal,
  type ProposalsApi,
  ProposalsApiContext,
} from '../src/features/portal/api/proposalsApi';
import { ProposalScreen, ProposalsScreen } from '../src/features/portal/components/ProposalsScreen';
import { canAccept, proposalRow } from '../src/features/portal/model/proposals';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

beforeEach(() => router.push.mockReset());

const HASH = 'b'.repeat(64);
const ID = '11111111-2222-4333-8444-555555555555';
const never = () => vi.fn(async (..._args: unknown[]) => Promise.reject(new Error('not used')));
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);

const proposal = (over: Partial<PortalProposal> = {}): PortalProposal => ({
  id: ID,
  clientId: '22222222-3333-4444-8555-666666666666',
  status: 'viewed',
  title: 'Bookkeeping and VAT',
  letter: 'Example letter text',
  validUntil: '2027-01-31',
  lines: [
    {
      serviceKey: 'vat_monthly',
      from: '2027-02-01',
      fee: { amount: '155.25', currency: 'EUR' },
      previousFee: { amount: '150.00', currency: 'EUR' },
    },
  ],
  total: { amount: '155.25', currency: 'EUR' },
  contentHash: HASH,
  open: true,
  ...over,
});

const fakeApi = (over: Partial<ProposalsApi> = {}): ProposalsApi => ({
  list: never(),
  get: never(),
  accept: never(),
  decline: never(),
  feeLetter: never(),
  feeLetters: never(),
  contractCopy: never(),
  withdraw: never(),
  ...over,
});

const withApi = (api: ProposalsApi, ui: ReactElement) => (
  <ProposalsApiContext.Provider value={api}>{ui}</ProposalsApiContext.Provider>
);
const show = (api: ProposalsApi, ui: ReactElement) =>
  renderPortal(withApi(api, ui), fakePortalApi());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });

describe('proposal model (AF32)', () => {
  it('shows amounts as grouped decimal text with the previous fee beside the new one', () => {
    const row = proposalRow(proposal(), 'en');
    expect(row.total).toBe('155.25 €');
    expect(row.lines[0]).toMatchObject({ fee: '155.25 €', previousFee: '150.00 €' });
    expect(proposalRow(proposal(), 'bg').total).toBe('155,25 €');
  });

  it('allows accepting only with the tick, a name of 2 to 120 characters and a known text version', () => {
    expect(canAccept('Example Signer', true, HASH)).toBe(true);
    expect(canAccept('Example Signer', false, HASH)).toBe(false);
    expect(canAccept(' X ', true, HASH)).toBe(false);
    expect(canAccept('x'.repeat(121), true, HASH)).toBe(false);
    expect(canAccept('Example Signer', true, undefined)).toBe(false);
  });
});

describe('Proposals in the portal (AF32)', () => {
  it('lists the proposals with their status and opens one', async () => {
    show(fakeApi({ list: ok({ items: [proposal()] }) }), <ProposalsScreen />);
    await waitFor(() => dom.getByTestId(`proposal-${ID}`));
    expect(dom.getByTestId(`proposal-${ID}`).textContent).toContain('Чака твоя отговор');
    click(`proposal-${ID}`);
    expect(router.push).toHaveBeenCalledWith(`/portal/proposals/${ID}`);
  });

  it('says so when there are none, and when the firm has the flow off', async () => {
    const { unmount } = show(fakeApi({ list: ok({ items: [] }) }), <ProposalsScreen />);
    await waitFor(() => dom.getByTestId('proposals-empty'));
    unmount();
    show(
      fakeApi({ list: vi.fn().mockRejectedValue(new ApiError(404, 'not_found')) }),
      <ProposalsScreen />,
    );
    await waitFor(() => dom.getByTestId('proposals-unavailable'));
  });

  it('accepts with the typed name, the tick and the content hash it read', async () => {
    const accept = ok(proposal({ status: 'signed', open: false, signerName: 'Example Signer' }));
    show(fakeApi({ get: ok(proposal()), accept }), <ProposalScreen id={ID} />);
    await waitFor(() => dom.getByTestId('proposal-letter'));
    expect(dom.getByTestId('accept').hasAttribute('disabled')).toBe(true);
    type('signer-name', 'Example Signer');
    click('consent');
    await waitFor(() => expect(dom.getByTestId('accept').hasAttribute('disabled')).toBe(false));
    click('accept');
    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith(ID, {
        consent: true,
        signerName: 'Example Signer',
        contentHash: HASH,
      }),
    );
  });

  it('declines only with a reason, and says when the text changed meanwhile', async () => {
    const decline = ok(proposal({ status: 'declined', open: false }));
    show(
      fakeApi({
        get: ok(proposal()),
        decline,
        accept: vi.fn().mockRejectedValue(new ApiError(409, 'content_changed')),
      }),
      <ProposalScreen id={ID} />,
    );
    await waitFor(() => dom.getByTestId('accept'));
    type('signer-name', 'Example Signer');
    click('consent');
    await waitFor(() => expect(dom.getByTestId('accept').hasAttribute('disabled')).toBe(false));
    click('accept');
    await waitFor(() => dom.getByTestId('proposal-problem'));
    expect(dom.getByTestId('proposal-problem').textContent).toContain('променено');
    click('decline');
    expect(dom.getByTestId('decline-send').hasAttribute('disabled')).toBe(true);
    type('decline-reason', 'Too expensive');
    click('decline-send');
    await waitFor(() => expect(decline).toHaveBeenCalledWith(ID, 'Too expensive'));
  });

  it('offers no answer once the proposal is signed, declined or expired', async () => {
    show(
      fakeApi({
        get: ok(proposal({ status: 'signed', open: false, signerName: 'Example Signer' })),
      }),
      <ProposalScreen id={ID} />,
    );
    await waitFor(() => dom.getByTestId('proposal-signed'));
    expect(dom.queryByTestId('accept')).toBeNull();
    expect(dom.queryByTestId('decline')).toBeNull();
  });
});

const INFO = 'c'.repeat(64);
const statement = (bg: string) => ({ version: '2027-01', bg, en: bg });
type Consumer = NonNullable<PortalProposal['consumer']>;
const consumer = (over: Partial<Consumer> = {}): Consumer => ({
  informationVersion: '2027-01',
  informationHash: INFO,
  text: { bg: 'Примерна информация', en: 'Example information' },
  trader: {
    name: 'Test Firm Ltd',
    seat: 'Example City',
    address: '1 Example Street',
    phone: '+359 2 000 000',
    email: 'office@example.test',
    registerEntry: 'Register 000000000',
    vatRegistered: true,
    vatNumber: 'BG000000000',
  },
  lines: [],
  total: { amount: '186.30', currency: 'EUR' },
  withdrawalDays: 14,
  refundDays: 14,
  expressRequest: statement('Искам работата да започне веднага'),
  withdrawalAcknowledgement: statement('Знам какво значи това'),
  withdrawalStatement: statement('Отказвам се от договора'),
  modelForm: { bg: 'Формуляр', en: 'Form' },
  contract: null,
  ...over,
});
const contract = (over: Record<string, unknown> = {}) => ({
  concludedAt: '2027-01-01T10:00:00Z',
  withdrawalEndsAt: '2027-01-16T00:00:00Z',
  lastDay: '2027-01-15',
  earlyStart: false,
  startsAt: '2027-01-16T00:00:00Z',
  started: false,
  canWithdraw: true,
  withdrawal: null,
  ...over,
});

const fill = () => {
  type('signer-name', 'Example Signer');
  click('consent');
};

const withConsumer = () => proposal({ consumer: consumer() });
const signedWith = (over: Record<string, unknown>) =>
  proposal({ status: 'signed', open: false, consumer: consumer({ contract: contract(over) }) });

describe('a private person (V44)', () => {
  it('reads the information above the order button, with both early-start boxes unticked', async () => {
    const accept = ok(proposal({ status: 'signed', open: false }));
    show(fakeApi({ get: ok(withConsumer()), accept }), <ProposalScreen id={ID} />);
    await dom.findByTestId('consumer-text');
    expect(dom.getByTestId('consumer-text').textContent).toBe('Примерна информация');
    expect(dom.getByTestId('accept').textContent).toBe('Поръчка със задължение за плащане');
    expect(dom.getByTestId('consumer-early-note').textContent).toContain('14 дни');
    for (const id of ['consumer-express', 'consumer-acknowledge']) {
      expect(dom.getByTestId(id).getAttribute('aria-checked')).toBe('false');
    }
    fill();
    click('accept');
    await waitFor(() => {
      expect(accept).toHaveBeenCalledWith(ID, {
        consent: true,
        signerName: 'Example Signer',
        contentHash: HASH,
        consumerInformationHash: INFO,
      });
    });
  });

  it('takes both early-start statements or neither', async () => {
    const accept = ok(proposal({ status: 'signed', open: false }));
    show(fakeApi({ get: ok(withConsumer()), accept }), <ProposalScreen id={ID} />);
    await dom.findByTestId('consumer-text');
    fill();
    click('consumer-express');
    click('accept');
    expect(await dom.findByTestId('consumer-acknowledge-error')).toBeTruthy();
    expect(accept).not.toHaveBeenCalled();
    click('consumer-acknowledge');
    click('accept');
    await waitFor(() => {
      expect(accept).toHaveBeenCalledWith(
        ID,
        expect.objectContaining({
          expressRequest: { textVersion: '2027-01' },
          withdrawalAcknowledgement: { textVersion: '2027-01' },
        }),
      );
    });
  });

  it('reads the proposal again after content_changed', async () => {
    const get = ok(withConsumer());
    const accept = vi.fn(async () => Promise.reject(new ApiError(409, 'content_changed')));
    show(fakeApi({ get, accept }), <ProposalScreen id={ID} />);
    await dom.findByTestId('consumer-text');
    fill();
    click('accept');
    expect((await dom.findByTestId('proposal-problem')).textContent).toBeTruthy();
    await waitFor(() => {
      expect(get.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('withdraws in two steps and shows the receipt', async () => {
    const done = contract({
      canWithdraw: false,
      withdrawal: {
        receivedAt: '2027-01-02T10:00:00Z',
        statementVersion: '2027-01',
        consumerName: 'Example Signer',
        lines: [],
        payable: { amount: '0.00', currency: 'EUR' },
        notOwed: { amount: '186.30', currency: 'EUR' },
        refundBy: '2027-01-16',
        settled: true,
      },
    });
    const get = vi
      .fn()
      .mockResolvedValueOnce(signedWith({}))
      .mockResolvedValue(
        proposal({ status: 'signed', open: false, consumer: consumer({ contract: done }) }),
      );
    const withdraw = ok(consumer({ contract: done }));
    show(fakeApi({ get, withdraw }), <ProposalScreen id={ID} />);
    expect((await dom.findByTestId('consumer-last-day')).textContent).toContain('15.01.2027');
    expect(dom.getByTestId('withdraw-start').textContent).toBe('Откажете се от договора тук');
    click('withdraw-start');
    expect(withdraw).not.toHaveBeenCalled();
    expect(dom.getByTestId('withdraw-confirm').textContent).toBe('Потвърждавам отказа от договора');
    type('withdraw-name', 'Example Signer');
    click('withdraw-confirm');
    await waitFor(() => {
      expect(withdraw).toHaveBeenCalledWith(ID, {
        statementVersion: '2027-01',
        consumerName: 'Example Signer',
      });
    });
    expect((await dom.findByTestId('withdraw-refund-by')).textContent).toContain('16.01.2027');
  });

  it('shows the confirmation of the contract to read and save', async () => {
    const copy = ok({ proposalId: ID, fileName: 'c.txt', mediaType: 'text/plain', document: 'Д' });
    const signed = proposal({
      status: 'signed',
      open: false,
      consumer: consumer({ contract: contract() }),
    });
    show(fakeApi({ get: ok(signed), contractCopy: copy }), <ProposalScreen id={ID} />);
    await dom.findByTestId('contract-read');
    click('contract-read');
    expect((await dom.findByTestId('contract-document')).textContent).toBe('Д');
    expect(dom.getByTestId('contract-save')).toBeTruthy();
  });
});
