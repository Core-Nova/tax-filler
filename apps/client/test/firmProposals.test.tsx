// @vitest-environment jsdom
import type { RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ProposalDetailScreen } from '../src/features/firm/components/ProposalDetailScreen';
import { ProposalNewScreen } from '../src/features/firm/components/ProposalNewScreen';
import { ProposalsScreen } from '../src/features/firm/components/ProposalsScreen';
import {
  NEW_PROPOSAL_HREF,
  PROPOSAL_STATUSES,
  filterCounts,
  inFilter,
  proposalHref,
  proposalLines,
  serviceNameOf,
  signPath,
} from '../src/features/firm/model/proposals';
import { hrefOf, isCurrent, navGroups } from '../src/features/firm/model/workspaceNav';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  vi.useRealTimers();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const ok = <T,>(value: T) => vi.fn((..._args: unknown[]) => Promise.resolve(value));

const writer = me({ permissions: ['firm.read', 'client.read', 'proposal.write'] });
const reader = me({ permissions: ['firm.read', 'client.read'] });

const proposal = (id: string, key: string, data: Record<string, unknown> = {}, actions = []) =>
  record({
    id,
    type: 'proposal',
    data: { title: `Offer ${id}`, clientId: 'c1', lines: [], ...data },
    status: status(key),
    actions: actions,
  });

const service = record({ id: 's1', data: { key: 'vat_monthly', name: 'VAT, monthly' } });
const client = record({ id: 'c1', data: { name: 'Sample Client' } });
const entity = record({ id: 'e1', data: { name: 'Sample Ltd' } });

/** A fake API: lists answer by record type, anything else is empty. */
function lists(byType: Record<string, RecordEnvelope[]>, over: Partial<FirmApi> = {}): FirmApi {
  const list = vi.fn((kind: string) => Promise.resolve(page(byType[kind] ?? [])));
  return fakeApi({ list: list, ...over });
}

describe('proposals model', () => {
  const all = PROPOSAL_STATUSES.map((key, i) => proposal(`p${String(i)}`, key));

  it('sorts the statuses of practice-service into open, signed and ended', () => {
    expect(all.filter((r) => inFilter(r, 'open')).map((r) => r.status.key)).toEqual([
      'draft',
      'sent',
      'viewed',
    ]);
    expect(all.filter((r) => inFilter(r, 'ended')).map((r) => r.status.key)).toEqual([
      'declined',
      'withdrawn',
      'expired',
    ]);
    expect(filterCounts(all)).toEqual({ open: 3, signed: 1, ended: 3, all: 7 });
  });

  it('ticks the e-signature steps from the status and the times the server set', () => {
    const viewed = signPath(
      proposal('v', 'viewed', { sentAt: '2026-12-01T09:00:00Z', viewedAt: '2026-12-02T09:00:00Z' }),
    );
    expect(viewed.steps.map((s) => s.done)).toEqual([true, true, true, false]);
    expect(viewed.steps[1]?.at).toBe('2026-12-01T09:00:00Z');
    expect(viewed.ended).toBeNull();
    const declined = signPath(proposal('d', 'declined', { sentAt: '2026-12-01T09:00:00Z' }));
    expect(declined.steps.map((s) => s.done)).toEqual([true, true, false, false]);
    expect(declined.ended).toBe('declined');
    expect(signPath(proposal('s', 'signed')).steps.every((s) => s.done)).toBe(true);
  });

  it('reads the lines and names a service by its catalogue key', () => {
    const p = proposal('l', 'draft', {
      lines: [
        {
          serviceKey: 'vat_monthly',
          entityId: 'e1',
          from: '2027-01-01',
          fee: { amount: '90.00', currency: 'EUR' },
        },
      ],
    });
    expect(proposalLines(p)).toEqual([
      { serviceKey: 'vat_monthly', entityId: 'e1', from: '2027-01-01', fee: '90.00 EUR' },
    ]);
    expect(serviceNameOf([service], 'vat_monthly')).toBe('VAT, monthly');
    expect(serviceNameOf([service], 'payroll')).toBe('payroll');
    expect(proposalHref('a b')).toBe('/firm/proposals/a%20b');
  });
});

/** The keys of the Money group of the sidebar for a member with these permissions. */
const money = (permissions: string[]) =>
  navGroups(me({ permissions }))
    .find((g) => g.key === 'money')
    ?.items.map((i) => i.key) ?? [];

describe('Money in the sidebar', () => {
  it('lists Proposals for client readers and the Planner for report readers', () => {
    expect(money(['firm.read', 'client.read'])).toContain('proposals');
    expect(money(['firm.read', 'client.read'])).not.toContain('planner');
    expect(money(['firm.read', 'report.read'])).toContain('planner');
    expect(money(['firm.read', 'report.read'])).not.toContain('proposals');
  });

  it('keeps Proposals current on a proposal page and on New proposal', () => {
    expect(hrefOf('proposals')).toBe('/firm/proposals');
    expect(isCurrent(proposalHref('p1'), 'proposals')).toBe(true);
    expect(isCurrent(NEW_PROPOSAL_HREF, 'proposals')).toBe(true);
    expect(isCurrent('/firm/planner', 'planner')).toBe(true);
  });
});

describe('Proposals page', () => {
  const items = [
    proposal('d1', 'draft', { total: { amount: '10.00', currency: 'EUR' }, lines: [{}] }),
    proposal('g1', 'signed'),
    proposal('x1', 'expired'),
  ];

  it('shows the open proposals first, filters by status and opens a proposal page', async () => {
    renderFirm(<ProposalsScreen />, lists({ proposals: items, clients: [client] }), writer);
    await waitFor(() => dom.getByTestId('row-d1'));
    await waitFor(() => {
      expect(text('row-d1')).toContain('Sample Client');
    });
    expect(text('row-d1')).toContain('10.00 EUR');
    expect(dom.queryByTestId('row-g1')).toBeNull();
    click('proposal-filter-signed');
    await waitFor(() => dom.getByTestId('row-g1'));
    expect(dom.queryByTestId('row-d1')).toBeNull();
    click('proposal-filter-ended');
    await waitFor(() => dom.getByTestId('row-x1'));
    click('row-x1');
    expect(router.push).toHaveBeenCalledWith('/firm/proposals/x1');
  });

  it('offers New proposal only to a member who may write proposals', async () => {
    renderFirm(<ProposalsScreen />, lists({ proposals: items }), writer);
    await waitFor(() => dom.getByTestId('row-d1'));
    click('proposal-new');
    expect(router.push).toHaveBeenCalledWith(NEW_PROPOSAL_HREF);
  });

  it('hides New proposal from a reader and says when a filter is empty', async () => {
    renderFirm(<ProposalsScreen />, lists({ proposals: [] }), reader);
    await waitFor(() => dom.getByTestId('proposals-empty'));
    expect(dom.queryByTestId('proposal-new')).toBeNull();
  });
});

const draft = proposal(
  'd1',
  'draft',
  {
    validUntil: '2027-01-31',
    lines: [
      {
        serviceKey: 'vat_monthly',
        entityId: 'e1',
        from: '2027-01-01',
        fee: { amount: '90.00', currency: 'EUR' },
      },
    ],
    total: { amount: '90.00', currency: 'EUR' },
  },
  [{ key: 'send', kind: 'command', to: 'sent' }] as never,
);
const history = {
  items: [{ at: '2026-12-01T09:00:00Z', actorId: 'm1', kind: 'created' as const }],
  nextCursor: null,
};

/** Renders the page of a proposal with the catalogue, the companies and the clients it names. */
function show(over: Partial<FirmApi>, rec: RecordEnvelope = draft) {
  const api = lists(
    { services: [service], entities: [entity], clients: [client] },
    {
      get: ok(rec),
      history: ok(history),
      feeLetter: vi.fn().mockRejectedValue(new ApiError(404, 'not_found')),
      ...over,
    },
  );
  renderFirm(<ProposalDetailScreen id={rec.id} />, api, writer);
}

describe('Proposal page', () => {
  it('shows the client, the lines by name, the e-signature path and the history, and sends a draft', async () => {
    const sendProposal = ok(draft);
    const get = ok(draft);
    show({ sendProposal, get });
    await waitFor(() => dom.getByTestId('proposal-line-0'));
    expect(text('firm-title')).toBe('Offer d1');
    await waitFor(() => {
      expect(text('proposal-facts')).toContain('Sample Client');
    });
    await waitFor(() => {
      expect(text('proposal-line-0')).toContain('VAT, monthly');
    });
    expect(text('proposal-line-0')).toContain('Sample Ltd');
    expect(text('proposal-line-0')).toContain('90.00 EUR');
    expect(text('proposal-total')).toContain('90.00 EUR');
    expect(text('proposal-step-draft')).toContain('✓');
    expect(text('proposal-step-sent')).not.toContain('✓');
    expect(dom.getAllByTestId('history-line')).toHaveLength(1);
    click('proposal-send');
    await waitFor(() => {
      expect(sendProposal).toHaveBeenCalledWith('d1', 3, {});
    });
    await waitFor(() => {
      expect(get).toHaveBeenCalledTimes(2);
    });
  });

  it('runs the firm move of a sent proposal and says how a declined one ended', async () => {
    const sent = proposal('s1', 'sent', { sentAt: '2026-12-01T09:00:00Z' }, [
      { key: 'withdraw', kind: 'transition', to: 'withdrawn' },
    ] as never);
    const transition = ok(sent);
    show({ transition }, sent);
    await waitFor(() => dom.getByTestId('move-s1-withdraw'));
    expect(text('proposal-step-sent')).toContain('✓');
    click('move-s1-withdraw');
    // withdrawing is destructive: it runs only from the confirm
    expect(transition).not.toHaveBeenCalled();
    click('confirm-move-s1-withdraw-yes');
    await waitFor(() => {
      expect(transition).toHaveBeenCalledWith('proposals', 's1', 3, { to: 'withdrawn' });
    });
  });

  it('shows the end and the reason of a declined proposal, and a refused send as a conflict', async () => {
    const declined = proposal('n1', 'declined', { declineReason: 'Too expensive' });
    show({}, declined);
    await waitFor(() => dom.getByTestId('proposal-ended'));
    expect(text('proposal-decline-reason')).toContain('Too expensive');
    expect(dom.queryByTestId('proposal-send')).toBeNull();
  });

  it('reports a send refused because the proposal changed', async () => {
    show({ sendProposal: vi.fn().mockRejectedValue(new ApiError(409, 'record_changed')) });
    await waitFor(() => dom.getByTestId('proposal-send'));
    click('proposal-send');
    expect(await dom.findByTestId('call-notice-reload')).toBeTruthy();
  });

  it('goes back to the list', async () => {
    show({});
    await waitFor(() => dom.getByTestId('proposal-back'));
    click('proposal-back');
    expect(router.push).toHaveBeenCalledWith('/firm/proposals');
  });
});

describe('New proposal page', () => {
  it('creates the proposal and opens its page', async () => {
    const create = ok(proposal('n9', 'draft'));
    renderFirm(
      <ProposalNewScreen />,
      lists({ services: [service], clients: [client] }, { create }),
      writer,
    );
    await waitFor(() => dom.getByTestId('prop-client-c1'));
    click('prop-client-c1');
    type('prop-title', 'New offer');
    await waitFor(() => dom.getByTestId('prop-line-0-service-vat_monthly'));
    click('prop-line-0-service-vat_monthly');
    type('prop-line-0-from', '2027-03-01');
    type('prop-line-0-amount', '10.10');
    click('prop-save');
    await waitFor(() => {
      expect(create).toHaveBeenCalledWith(
        'proposals',
        expect.objectContaining({ clientId: 'c1', title: 'New offer' }),
      );
    });
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/firm/proposals/n9');
    });
  });
});
