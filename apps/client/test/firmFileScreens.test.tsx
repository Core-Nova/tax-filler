// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ClientOverviewScreen } from '../src/features/firm/components/ClientOverviewScreen';
import { EngagementsScreen } from '../src/features/firm/components/EngagementsScreen';
import { MoreScreen } from '../src/features/firm/components/MoreScreen';
import { RegistersScreen } from '../src/features/firm/components/RegistersScreen';
import { TeamScreen } from '../src/features/firm/components/TeamScreen';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
  vi.useRealTimers();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
// test-quality: allow-sleep shared settle helper: the screen reads mocked requests with no event that marks the end, a short real wait lets them finish
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const move = (key: string, to: string, input?: string[]): RecordAction =>
  ({ key, kind: 'transition', to, ...(input ? { input } : {}) }) as RecordAction;
const status = (key: string) => ({ key, label: key, tone: 'info' as const });

/** A fake list: answers by record type, anything else is empty. */
function lists(byType: Record<string, RecordEnvelope[]>, over: Partial<FirmApi> = {}): FirmApi {
  const list = vi.fn(async (kind: string) => page(byType[kind] ?? []));
  return fakeApi({ list: list as FirmApi['list'], ...over });
}

const manager = me({
  permissions: ['firm.read', 'firm.members.manage', 'firm.manage', 'client.read'],
});

const ana = record({
  id: 'm1',
  data: { userId: 'u1', displayName: 'Ana', roles: ['partner'] },
  status: status('active'),
  actions: [move('deactivate', 'inactive', ['handoverTo'])],
});
const boris = record({
  id: 'm2',
  data: { userId: 'u2', displayName: 'Boris', roles: ['accountant'] },
  status: status('active'),
  actions: [move('deactivate', 'inactive', ['handoverTo'])],
});
const vera = record({
  id: 'm3',
  data: { userId: 'u3', displayName: 'Vera', roles: ['assistant'] },
  status: status('inactive'),
  actions: [move('reactivate', 'active')],
});

describe('Team (AF03, AF05)', () => {
  it('lists colleagues with roles; a member without firm.members.manage sees no management', async () => {
    renderFirm(<TeamScreen onOpen={vi.fn()} />, lists({ members: [ana, boris, vera] }));
    await waitFor(() => dom.getByTestId('member-m1'));
    expect(text('member-m1')).toContain('Съдружник');
    expect(dom.queryByTestId('deactivate-m1')).toBeNull();
    expect(dom.queryByTestId('reactivate-m3')).toBeNull();
    expect(dom.queryByTestId('invite-form')).toBeNull();
    expect(dom.getByTestId('absence-form')).toBeTruthy();
  });

  it('invites by e-mail with roles, and checks the form first', async () => {
    const create = ok(record());
    renderFirm(<TeamScreen onOpen={vi.fn()} />, lists({ members: [ana] }, { create }), manager);
    await waitFor(() => dom.getByTestId('invite-form'));
    click('invite-send');
    expect(create).not.toHaveBeenCalled();
    type('invite-email', 'new@example.bg');
    click('invite-send');
    await waitFor(() => dom.getByTestId('invite-roles-error'));
    click('invite-role-accountant');
    click('invite-send');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('invites', {
        email: 'new@example.bg',
        roles: ['accountant'],
      }),
    );
  });

  it('deactivates with a handover to a colleague and reactivates with the server move', async () => {
    const transition = ok(ana);
    renderFirm(
      <TeamScreen onOpen={vi.fn()} />,
      lists({ members: [ana, boris, vera] }, { transition }),
      manager,
    );
    await waitFor(() => dom.getByTestId('deactivate-m1'));
    click('deactivate-m1');
    expect(dom.queryByTestId('handover-to-m1-m1')).toBeNull();
    click('handover-to-m1-m2');
    click('deactivate-confirm-m1');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('members', 'm1', 3, {
        to: 'inactive',
        input: { handoverTo: 'm2' },
      }),
    );
    await settle();
    click('reactivate-m3');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('members', 'm3', 3, { to: 'active' }),
    );
  });

  it('shows the last-partner refusal in its own words', async () => {
    const transition = vi.fn().mockRejectedValue(new ApiError(409, 'last_partner'));
    renderFirm(
      <TeamScreen onOpen={vi.fn()} />,
      lists({ members: [ana, boris] }, { transition }),
      manager,
    );
    await waitFor(() => dom.getByTestId('deactivate-m1'));
    click('deactivate-m1');
    click('deactivate-confirm-m1');
    await waitFor(() => dom.getByTestId('call-notice'));
    expect(text('call-notice')).toContain('поне един съдружник');
  });

  it('records an absence with cover and shows "away until" on the member', async () => {
    const create = ok(record());
    const absence = record({
      id: 'a1',
      data: {
        membershipId: 'm1',
        startsOn: '2000-01-01',
        endsOn: '2999-01-01',
        coverMembershipId: 'm2',
      },
      status: status('set'),
      actions: [{ key: 'delete', kind: 'delete' } as RecordAction],
    });
    const remove = ok(undefined);
    renderFirm(
      <TeamScreen onOpen={vi.fn()} />,
      lists({ members: [ana, boris], absences: [absence] }, { create, remove }),
      manager,
    );
    await waitFor(() => dom.getByTestId('away-m1'));
    expect(text('away-m1')).toContain('Замества: Boris');
    click('absence-member-m2');
    type('absence-from', '2026-12-20');
    type('absence-to', '2026-12-10');
    click('absence-save');
    expect(create).not.toHaveBeenCalled();
    type('absence-to', '2026-12-24');
    click('absence-cover-m1');
    click('absence-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('absences', {
        membershipId: 'm2',
        startsOn: '2026-12-20',
        endsOn: '2026-12-24',
        coverMembershipId: 'm1',
      }),
    );
    await settle();
    click('absence-remove-a1');
    click('confirm-absence-remove-a1-yes');
    await waitFor(() => expect(remove).toHaveBeenCalledWith('absences', 'a1', 3));
  });
});

describe('Powers of attorney and KEP (AF33)', () => {
  const poa = record({
    id: 'p1',
    data: { scope: 'tax_authority', entityId: 'e1', expiresOn: '2020-01-01' },
    status: status('active'),
    actions: [move('renew', 'renewing')],
  });
  const kep = record({
    id: 'k1',
    data: { provider: 'Provider', holderId: 'u1', expiresOn: '2999-01-01' },
    status: status('valid'),
  });

  it('lists both registers, the soonest first, and runs the moves the server offers', async () => {
    const transition = ok(poa);
    const api = lists({ poas: [poa], keps: [kep] }, { transition });
    renderFirm(<RegistersScreen />, api);
    await waitFor(() => dom.getByTestId('poa-p1'));
    expect(text('expiry-p1')).toContain('Изтекло');
    expect(dom.getByTestId('kep-k1')).toBeTruthy();
    expect(dom.queryByTestId('move-k1-renew')).toBeNull();
    click('move-p1-renew');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('poas', 'p1', 3, { to: 'renewing' }),
    );
  });

  it('asks the server for what expires within 30 days', async () => {
    const api = lists({ poas: [poa], keps: [kep] });
    renderFirm(<RegistersScreen />, api);
    await waitFor(() => dom.getByTestId('poa-p1'));
    click('poa-within-30');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(
        'poas',
        expect.objectContaining({ expiringWithin: 30 }),
      ),
    );
    expect(api.list).not.toHaveBeenCalledWith(
      'keps',
      expect.objectContaining({ expiringWithin: 30 }),
    );
  });
});

const service = record({
  id: 's1',
  data: { key: 'vat_monthly', name: 'VAT monthly', recurrence: 'monthly' },
  status: status('live'),
  actions: [move('retire', 'retired')],
});
const company = record({ id: 'e1', data: { name: 'Sample Ltd' } });

describe('Services, engagements and proposals (AF07, AF32)', () => {
  it('the catalogue is edited only with firm.manage', async () => {
    const create = ok(service);
    renderFirm(<EngagementsScreen />, lists({ services: [service] }, { create }), manager);
    click('eng-tab-services');
    await waitFor(() => dom.getByTestId('service-s1'));
    type('service-key', 'Bad Key');
    click('service-save');
    expect(create).not.toHaveBeenCalled();
    type('service-key', 'payroll');
    type('service-name', 'Payroll');
    type('service-amount', '50');
    click('service-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('services', {
        key: 'payroll',
        name: 'Payroll',
        recurrence: 'yearly',
        defaultFee: { amount: '50', currency: 'EUR' },
      }),
    );
  });

  it('a member without firm.manage reads the catalogue only', async () => {
    renderFirm(
      <EngagementsScreen />,
      lists({ services: [service] }),
      me({ permissions: ['client.read'] }),
    );
    click('eng-tab-services');
    await waitFor(() => dom.getByTestId('service-s1'));
    expect(dom.queryByTestId('service-form')).toBeNull();
    expect(dom.queryByTestId('move-s1-retire')).toBeNull();
  });

  it('creates an engagement per company x service x period with the fee in the year currency', async () => {
    const create = ok(record());
    const api = lists({ entities: [company], services: [service] }, { create });
    renderFirm(<EngagementsScreen />, api, manager);
    await waitFor(() => dom.getByTestId('eng-entity-e1'));
    click('eng-entity-e1');
    click('eng-service-vat_monthly');
    type('eng-from', '2026-01-01');
    type('eng-amount', '120.50');
    click('eng-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('engagements', {
        entityId: 'e1',
        serviceKey: 'vat_monthly',
        from: '2026-01-01',
        fee: { amount: '120.50', currency: 'EUR' },
        feeUnit: 'per_period',
      }),
    );
    click('eng-filter-e1');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(
        'engagements',
        expect.objectContaining({ entity: 'e1' }),
      ),
    );
  });
});

describe('Proposals (AF32)', () => {
  it('writes a proposal with lines and a total, sends it, and shows the signed lock', async () => {
    const create = ok(record());
    const sendProposal = ok(record());
    const draft = record({
      id: 'd1',
      data: { title: 'Draft offer', lines: [{}], total: { amount: '10.00', currency: 'EUR' } },
      status: status('draft'),
      actions: [{ key: 'send', kind: 'command', to: 'sent' } as RecordAction],
    });
    const signed = record({
      id: 'g1',
      data: { title: 'Signed offer', lines: [{}] },
      status: status('signed'),
      lock: { reason: 'proposal_signed' } as never,
    });
    const api = lists(
      {
        proposals: [draft, signed],
        services: [service],
        clients: [record({ id: 'c1', data: { name: 'Client' } })],
      },
      { create, sendProposal },
    );
    renderFirm(<EngagementsScreen />, api, manager);
    click('eng-tab-proposals');
    await waitFor(() => dom.getByTestId('proposal-d1'));
    expect(text('proposal-lock-g1')).toContain('подписана');
    expect(dom.queryByTestId('proposal-send-g1')).toBeNull();
    click('proposal-send-d1');
    await waitFor(() => expect(sendProposal).toHaveBeenCalledWith('d1', 3, {}));
    await waitFor(() => dom.getByTestId('prop-client-c1'));
    click('prop-client-c1');
    type('prop-title', 'New offer');
    click('prop-line-0-service-vat_monthly');
    type('prop-line-0-from', '2026-03-01');
    type('prop-line-0-amount', '10.10');
    click('prop-add-line');
    click('prop-line-1-service-vat_monthly');
    type('prop-line-1-from', '2026-04-01');
    type('prop-line-1-amount', '5');
    expect(text('prop-total')).toContain('15.10 EUR');
    click('prop-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        'proposals',
        expect.objectContaining({ clientId: 'c1', title: 'New offer' }),
      ),
    );
  });

  it('a locked proposal that cannot be sent again reports the conflict with a reload', async () => {
    const draft = record({
      id: 'd1',
      data: { title: 'Offer', lines: [] },
      status: status('draft'),
      actions: [{ key: 'send', kind: 'command', to: 'sent' } as RecordAction],
    });
    const sendProposal = vi.fn().mockRejectedValue(new ApiError(409, 'record_changed'));
    renderFirm(<EngagementsScreen />, lists({ proposals: [draft] }, { sendProposal }), manager);
    click('eng-tab-proposals');
    await waitFor(() => dom.getByTestId('proposal-send-d1'));
    click('proposal-send-d1');
    await waitFor(() => dom.getByTestId('call-notice-reload'));
  });
});

const e1 = record({ id: 'e1', data: { name: 'First Ltd' } });
const e2 = record({ id: 'e2', data: { name: 'Second Ltd' } });
const contact1 = record({
  id: 'p1',
  data: { name: 'Owner One', roles: [{ role: 'owner', entityId: 'e1' }, { role: 'billing' }] },
});
const contact2 = record({
  id: 'p2',
  data: { name: 'Director Two', roles: [{ role: 'director', entityId: 'e2' }] },
});
const fact = record({
  id: 'f1',
  data: { text: 'Pays by the 5th', entityId: 'e1' },
  actions: [{ key: 'delete', kind: 'delete' } as RecordAction],
});
const overview = screen([
  { key: 'group', items: [record({ id: 'c1', data: { name: 'Group' } })] },
  { key: 'entities', items: [e1, e2] },
  { key: 'people', items: [contact1, contact2] },
  { key: 'facts', items: [fact] },
]);
const permitted = me({ permissions: ['firm.read', 'client.assign'] });
const team = [ana, boris];

describe('Client file (AF04, AF06, AF39)', () => {
  it('filters people by company with the entity chips', async () => {
    const api = lists({ members: team }, { clientOverview: ok(overview) });
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('entity-filter-e1'));
    expect(dom.getByTestId('row-p2')).toBeTruthy();
    click('entity-filter-e1');
    await waitFor(() => expect(dom.queryByTestId('row-p2')).toBeNull());
    expect(dom.getByTestId('row-p1')).toBeTruthy();
    click('entity-filter-none');
    await waitFor(() => dom.getByTestId('row-p2'));
  });

  it('saves lead, backup, team and restricted access as one assignment', async () => {
    const create = ok(record());
    const api = lists({ members: team }, { clientOverview: ok(overview), create });
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('assign-lead-u1'));
    click('assign-save');
    await waitFor(() => dom.getByTestId('assign-error'));
    click('assign-lead-u1');
    click('assign-backup-u2');
    click('assign-restricted');
    click('assign-save');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('assignments', {
        clientId: 'c1',
        leadId: 'u1',
        backupId: 'u2',
        teamIds: [],
        restricted: true,
      }),
    );
  });

  it('shows the assignment, and edits it with the version read; without client.assign there is no form', async () => {
    const assignment = record({
      id: 'as1',
      version: 5,
      data: { clientId: 'c1', leadId: 'u1', backupId: 'u2', teamIds: [], restricted: true },
    });
    const edit = ok(assignment);
    const api = lists(
      { members: team, assignments: [assignment] },
      { clientOverview: ok(overview), edit },
    );
    const view = renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('assignment-restricted'));
    expect(text('assignment-current')).toContain('Водещ: Ana');
    click('assign-restricted');
    click('assign-save');
    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith(
        'assignments',
        'as1',
        expect.objectContaining({ restricted: false, leadId: 'u1' }),
        5,
      ),
    );
    view.unmount();
    renderFirm(<ClientOverviewScreen id="c1" />, api, me({ permissions: ['firm.read'] }));
    await waitFor(() => dom.getByTestId('assignment-current'));
    expect(dom.queryByTestId('assignment-form')).toBeNull();
  });

  it('offers only active colleagues, keeps a leaver on the team removable, and explains a refusal (AF04)', async () => {
    const assignment = record({
      id: 'as1',
      version: 2,
      data: { clientId: 'c1', leadId: 'u1', teamIds: ['u3'], restricted: false },
    });
    const refused = vi.fn().mockRejectedValue(new ApiError(400, 'validation_failed'));
    const api = lists(
      { members: [ana, boris, vera], assignments: [assignment] },
      { clientOverview: ok(overview), edit: refused },
    );
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('assign-team-u3'));
    expect(text('assign-team-u3')).toContain('напуснал');
    expect(dom.queryByTestId('assign-backup-u3')).not.toBeNull();
    expect(text('assign-restricted-note')).toContain('съдружниците');
    expect(text('assign-firm-owns')).toContain('кантората');
    click('assign-save');
    await waitFor(() => expect(text('assign-notice')).toContain('вече не е в кантората'));
  });

  it('does not offer a colleague who left for a client they were never on', async () => {
    const api = lists({ members: [ana, boris, vera] }, { clientOverview: ok(overview) });
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('assign-lead-u1'));
    expect(dom.queryByTestId('assign-lead-u3')).toBeNull();
    expect(dom.queryByTestId('assign-team-u3')).toBeNull();
  });
});

describe('Client file facts and contacts (AF39)', () => {
  it('pins and unpins facts, and adds or removes a contact role with the version read', async () => {
    const create = ok(record());
    const remove = ok(undefined);
    const edit = ok(contact1);
    const api = lists({ members: team }, { clientOverview: ok(overview), create, remove, edit });
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('fact-f1'));
    type('fact-text', 'Prefers e-mail');
    click('fact-pin');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('facts', { clientId: 'c1', text: 'Prefers e-mail' }),
    );
    await settle();
    click('fact-unpin-f1');
    click('confirm-fact-unpin-f1-yes');
    await waitFor(() => expect(remove).toHaveBeenCalledWith('facts', 'f1', 3));
    click('role-pick-approver');
    click('role-entity-e2');
    await settle();
    click('role-add-p1');
    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith(
        'contacts',
        'p1',
        { roles: [...(contact1.data.roles as object[]), { role: 'approver', entityId: 'e2' }] },
        3,
      ),
    );
    await settle();
    click('role-remove-p1-1');
    click('confirm-role-remove-p1-1-yes');
    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith(
        'contacts',
        'p1',
        { roles: [{ role: 'owner', entityId: 'e1' }] },
        3,
      ),
    );
  });

  it('adds a contact with one role for the whole group', async () => {
    const create = ok(record());
    const api = lists({ members: team }, { clientOverview: ok(overview), create });
    renderFirm(<ClientOverviewScreen id="c1" />, api, permitted);
    await waitFor(() => dom.getByTestId('contact-add'));
    click('contact-add');
    await waitFor(() => dom.getByText('Въведи име.'));
    type('contact-name', 'New Person');
    click('role-pick-billing');
    click('contact-add');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('contacts', {
        clientId: 'c1',
        name: 'New Person',
        language: 'bg',
        roles: [{ role: 'billing' }],
      }),
    );
  });
});

describe('More', () => {
  it('opens team for every member and the registers and engagements with client.read', () => {
    renderFirm(<MoreScreen />, fakeApi(), me({ permissions: ['firm.read', 'client.read'] }));
    click('more-team');
    expect(router.push).toHaveBeenCalledWith('/firm/team');
    click('more-engagements');
    expect(router.push).toHaveBeenCalledWith('/firm/engagements');
    click('more-registers');
    expect(router.push).toHaveBeenCalledWith('/firm/registers');
  });

  it('hides engagements and registers without client.read', () => {
    renderFirm(<MoreScreen />, fakeApi(), me({ permissions: ['firm.read'] }));
    expect(dom.queryByTestId('more-engagements')).toBeNull();
    expect(dom.queryByTestId('more-registers')).toBeNull();
    expect(dom.getByTestId('more-team')).toBeTruthy();
  });
});
