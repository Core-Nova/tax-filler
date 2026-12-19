// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { LeadsScreen } from '../src/features/firm/components/LeadsScreen';
import { ReferralCard, RelatedPeopleCard } from '../src/features/firm/components/CrmCards';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

beforeEach(() => vi.useRealTimers());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
// test-quality: allow-sleep shared settle helper: the screen reads mocked requests with no event that marks the end, a short real wait lets them finish
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const move = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}), label: key }) as RecordAction;
const stage = (key: string) => ({ key, label: key, tone: 'info' as const });
const permitted = me({ permissions: ['firm.read', 'client.read', 'client.write'] });

function lists(byType: Record<string, RecordEnvelope[] | ApiError>, over: Partial<FirmApi> = {}) {
  const list = vi.fn(async (kind: string) => {
    const answer = byType[kind] ?? [];
    if (answer instanceof ApiError) throw answer;
    return page(answer);
  });
  return fakeApi({ list: list as FirmApi['list'], ...over });
}

const open = record({
  type: 'lead',
  version: 2,
  data: {
    name: 'Example Prospect',
    kind: 'company',
    nextStepOn: '2020-01-01',
    referralSource: 'web',
  },
  status: stage('contacted'),
  actions: [
    move('propose', 'proposal_sent'),
    move('win', 'won'),
    move('lose', 'lost', ['lostReason']),
  ],
});
const won = record({
  type: 'lead',
  data: { name: 'Won Example', kind: 'person', clientId: 'c9' },
  status: stage('won'),
  actions: [],
});

describe('Leads (AF39)', () => {
  it('lists leads by stage with counts, flags an overdue step and filters by stage', async () => {
    renderFirm(
      <LeadsScreen onOpenClient={vi.fn()} />,
      lists({ leads: [open, won], members: [] }),
      permitted,
    );
    await waitFor(() => dom.getByText('Example Prospect'));
    expect(dom.getByTestId('lead-stage-contacted').textContent).toContain('(1)');
    expect(dom.getByTestId('lead-stage-won').textContent).toContain('(1)');
    expect(dom.getByTestId(`leads-warn-${open.id}`)).toBeTruthy();
    click('lead-stage-won');
    await waitFor(() => expect(dom.queryByText('Example Prospect')).toBeNull());
    expect(dom.getByText('Won Example')).toBeTruthy();
  });

  it('moves a lead with the buttons the server offers, and loses it only with a reason', async () => {
    const transition = ok(open);
    const api = lists(
      { leads: [open], members: [] },
      { transition: transition as FirmApi['transition'] },
    );
    renderFirm(<LeadsScreen onOpenClient={vi.fn()} />, api, permitted);
    await waitFor(() => dom.getByTestId(`move-${open.id}-win`));
    click(`move-${open.id}-propose`);
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('leads', open.id, 2, { to: 'proposal_sent' }),
    );
    await settle();
    expect((dom.getByTestId(`lead-lose-go-${open.id}`) as HTMLButtonElement).disabled).toBe(true);
    click(`lead-reason-${open.id}-price`);
    await settle();
    click(`lead-lose-go-${open.id}`);
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('leads', open.id, 2, {
        to: 'lost',
        input: { lostReason: 'price' },
      }),
    );
  });

  it('opens the client a won lead made', async () => {
    const onOpenClient = vi.fn();
    renderFirm(
      <LeadsScreen onOpenClient={onOpenClient} />,
      lists({ leads: [won], members: [] }),
      permitted,
    );
    await waitFor(() => dom.getByTestId(`lead-open-${won.id}`));
    click(`lead-open-${won.id}`);
    expect(onOpenClient).toHaveBeenCalledWith('c9');
  });

  it('adds a lead after checking the form', async () => {
    const create = ok(open);
    renderFirm(
      <LeadsScreen onOpenClient={vi.fn()} />,
      lists({ leads: [], members: [] }, { create }),
      permitted,
    );
    await waitFor(() => dom.getByTestId('lead-add'));
    click('lead-add');
    await waitFor(() => dom.getByText('Въведи име.'));
    type('lead-name', 'New Prospect');
    click('lead-kind-company');
    click('lead-referral-partner');
    click('lead-add');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('leads', {
        name: 'New Prospect',
        kind: 'company',
        referralSource: 'partner',
      }),
    );
  });

  it('says so when the CRM flag is off for the firm', async () => {
    const api = lists({ leads: new ApiError(404, 'not_found') });
    renderFirm(<LeadsScreen onOpenClient={vi.fn()} />, api, permitted);
    await waitFor(() => dom.getByTestId('leads-off'));
  });
});

describe('Client file referral and related people (AF39)', () => {
  const client = record({
    type: 'client',
    version: 5,
    data: { name: 'Example Family', kind: 'family' },
    status: stage('client'),
    actions: [{ key: 'edit', kind: 'edit' } as RecordAction],
  });
  const other = record({
    type: 'client',
    data: { name: 'Other Family', kind: 'family' },
    status: stage('client'),
  });

  it('saves the referral source and note on the client group', async () => {
    const edit = ok(client);
    const api = fakeApi({ get: ok(client) as FirmApi['get'], edit: edit as FirmApi['edit'] });
    renderFirm(<ReferralCard clientId={client.id} />, api, permitted);
    await waitFor(() => dom.getByTestId('referral-save'));
    click('referral-source-partner');
    type('referral-note', 'Met at a breakfast');
    await settle();
    click('referral-save');
    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith(
        'clients',
        client.id,
        { referralSource: 'partner', referralNote: 'Met at a breakfast' },
        5,
      ),
    );
  });

  it('links and unlinks related clients, and a hidden one stays hidden', async () => {
    const link = record({
      type: 'related_person',
      data: { relation: 'spouse', relatedClientId: other.id, label: 'wife' },
      status: stage('active'),
      actions: [{ key: 'delete', kind: 'delete' } as RecordAction],
    });
    const stranger = record({
      type: 'related_person',
      data: { relation: 'child', relatedClientId: 'not-in-the-list' },
      status: stage('active'),
      actions: [],
    });
    const create = ok(link);
    const remove = ok(undefined);
    const api = lists(
      { 'related-people': [link, stranger], clients: [client, other], members: [] },
      { create, remove },
    );
    renderFirm(<RelatedPeopleCard clientId={client.id} />, api, permitted);
    await waitFor(() => dom.getByText(/Съпруг\(а\), Other Family/));
    expect(dom.getByText(/Дете, Скрит клиент/)).toBeTruthy();
    click(`related-remove-${link.id}`);
    click(`confirm-related-remove-${link.id}-yes`);
    await waitFor(() => expect(remove).toHaveBeenCalledWith('related-people', link.id, 3));
    await settle();
    click(`related-target-${other.id}`);
    click('related-relation-sibling');
    await settle();
    click('related-add');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('related-people', {
        clientId: client.id,
        relatedClientId: other.id,
        relation: 'sibling',
      }),
    );
  });

  it('shows no related-people section when the flag is off', async () => {
    const api = lists({ 'related-people': new ApiError(404, 'not_found'), clients: [client] });
    renderFirm(<RelatedPeopleCard clientId={client.id} />, api, permitted);
    await settle();
    expect(dom.queryByTestId('client-related')).toBeNull();
  });
});
