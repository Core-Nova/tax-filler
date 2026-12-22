// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { ClientOverviewScreen } from '../src/features/firm/components/ClientOverviewScreen';
import {
  PORTAL_RIGHTS,
  accessBody,
  accessOf,
  canInvite,
  invitedOn,
  moveOf,
  portalNotice,
  rightsOf,
  statusOf,
  toggledRight,
  wasInvited,
} from '../src/features/firm/model/portalAccess';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
// test-quality: allow-sleep shared settle helper: the screen reads mocked requests with no event that marks the end, a short real wait lets them finish
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const page = (items: RecordEnvelope[]) => ({ items, nextCursor: null });
const action = (key: string, kind: string, to?: string) =>
  ({ key, kind, ...(to ? { to } : {}) }) as RecordAction;
const state = (key: string) => ({ key, label: key, tone: 'info' as const });

const anna = record({ id: 'p1', data: { name: 'Anna Contact', roles: [{ role: 'owner' }] } });
const boris = record({ id: 'p2', data: { name: 'Boris Contact', roles: [{ role: 'billing' }] } });
const overview = screen([
  { key: 'group', items: [record({ id: 'c1', data: { name: 'Group' } })] },
  { key: 'entities', items: [] },
  { key: 'people', items: [anna, boris] },
  { key: 'facts', items: [] },
]);

const invitedNew = record({
  id: 'a1',
  version: 4,
  data: {
    clientId: 'c1',
    contactId: 'p1',
    rights: ['upload', 'pay'],
    invitedAt: '2026-12-03T09:00:00Z',
  },
  status: state('invited'),
  actions: [action('invite', 'command'), action('remove', 'transition', 'removed')],
});
const invitedSent = record({
  id: 'a2',
  version: 6,
  data: {
    clientId: 'c1',
    contactId: 'p2',
    rights: [],
    invitedAt: '2026-12-05T09:00:00Z',
    invitationId: '00000000-0000-4000-8000-0000000000aa',
  },
  status: state('invited'),
  actions: [action('invite', 'command')],
});
const writer = me({ permissions: ['firm.read', 'client.read', 'client.write'] });
const reader = me({ permissions: ['firm.read', 'client.read'] });

function api(accesses: RecordEnvelope[], over: Partial<FirmApi> = {}): FirmApi {
  const list = vi.fn(async (kind: string) => page(kind === 'portal-access' ? accesses : []));
  return fakeApi({
    list: list as FirmApi['list'],
    clientOverview: ok(overview) as FirmApi['clientOverview'],
    ...over,
  });
}

describe('portal access model', () => {
  it('reads the access of a contact, its status, rights and invitation', () => {
    expect(accessOf([invitedNew, invitedSent], 'p2')).toBe(invitedSent);
    expect(accessOf([invitedNew], 'p9')).toBeUndefined();
    expect(statusOf(invitedNew)).toBe('invited');
    expect(statusOf(record({ status: state('active') }))).toBe('active');
    expect(statusOf(record({ status: state('removed') }))).toBe('removed');
    expect(statusOf(record({ status: state('surprise') }))).toBe('invited');
    expect(rightsOf(invitedNew)).toEqual(['pay', 'upload']);
    expect(wasInvited(invitedNew)).toBe(false);
    expect(wasInvited(invitedSent)).toBe(true);
    expect(invitedOn(invitedNew)).toBeUndefined();
    expect(invitedOn(invitedSent)).toBe('2026-12-05T09:00:00Z');
    expect(
      invitedOn(record({ data: { invitedAt: '2026-12-01T00:00:00Z' }, status: state('active') })),
    ).toBe('2026-12-01T00:00:00Z');
  });

  it('offers what the record offers', () => {
    expect(canInvite(invitedNew)).toBe(true);
    expect(canInvite(record({ status: state('active') }))).toBe(false);
    expect(moveOf(invitedNew, 'remove')?.key).toBe('remove');
    expect(moveOf(invitedNew, 'reinvite')).toBeUndefined();
    expect(
      moveOf(record({ actions: [action('reinvite', 'transition', 'invited')] }), 'reinvite'),
    ).toBeTruthy();
  });

  it('builds the body and toggles rights in a fixed order', () => {
    expect(accessBody('c1', 'p1', ['upload', 'sign'])).toEqual({
      clientId: 'c1',
      contactId: 'p1',
      rights: ['sign', 'upload'],
    });
    expect(toggledRight([], 'pay')).toEqual(['pay']);
    expect(toggledRight(['sign', 'pay'], 'sign')).toEqual(['pay']);
    expect(PORTAL_RIGHTS).toHaveLength(4);
  });

  it('turns a refusal into a line', () => {
    expect(portalNotice({ status: 503, code: 'identity_unavailable' }).key).toBe(
      'firm.portal.identityDown',
    );
    expect(portalNotice({ status: 400, code: 'validation_failed' }).key).toBe(
      'firm.portal.noAddress',
    );
    expect(portalNotice({ status: 409, code: 'record_changed' })).toEqual({
      key: 'firm.portal.conflict',
      reload: true,
    });
    expect(portalNotice({ status: 403 }).key).toBe('firm.guard.forbidden');
    expect(portalNotice({ status: 500 }).key).toBe('firm.guard.failed');
  });
});

describe('Portal access in the client file', () => {
  it('shows status and date per contact, and invites or sends again with the version read', async () => {
    const invite = ok(invitedNew);
    renderFirm(
      <ClientOverviewScreen id="c1" tab="overview" />,
      api([invitedNew, invitedSent], { invitePortalAccess: invite }),
      writer,
    );
    await waitFor(() => dom.getByTestId('portal-status-a1'));
    expect(text('portal-status-a1')).toBe('Поканен');
    expect(dom.queryByTestId('portal-invited-a1')).toBeNull();
    expect(text('portal-invited-a2')).toBe('Поканен на 05.12.2026');
    expect(text('portal-invite-a1')).toBe('Покани в портала');
    expect(text('portal-invite-a2')).toBe('Изпрати отново');
    click('portal-invite-a2');
    await waitFor(() => expect(invite).toHaveBeenCalledWith('a2', 6));
    await waitFor(() => dom.getByTestId('portal-sent-a2'));
  });

  it('shows the invitation action only where the record offers it, and nothing to write without client.write', async () => {
    const active = record({
      id: 'a3',
      data: { clientId: 'c1', contactId: 'p1', rights: [], invitedAt: '2026-12-01T00:00:00Z' },
      status: state('active'),
      actions: [action('remove', 'transition', 'removed')],
    });
    const view = renderFirm(<ClientOverviewScreen id="c1" tab="overview" />, api([active]), writer);
    await waitFor(() => dom.getByTestId('portal-status-a3'));
    expect(text('portal-status-a3')).toBe('Активен');
    expect(text('portal-invited-a3')).toBe('Поканен на 01.12.2026');
    expect(dom.queryByTestId('portal-invite-a3')).toBeNull();
    view.unmount();
    renderFirm(<ClientOverviewScreen id="c1" tab="overview" />, api([invitedNew]), reader);
    await waitFor(() => dom.getByTestId('portal-status-a1'));
    expect(dom.queryByTestId('portal-invite-a1')).toBeNull();
    expect(dom.queryByTestId('portal-remove-a1')).toBeNull();
    expect(dom.queryByTestId('portal-prepare-p2')).toBeNull();
    expect(text('portal-contact-p2')).toContain('Няма достъп до портала');
  });

  it('prepares an access with the chosen rights, and removes one', async () => {
    const create = ok(invitedNew);
    const transition = ok(invitedNew);
    renderFirm(
      <ClientOverviewScreen id="c1" tab="overview" />,
      api([invitedNew], { create, transition }),
      writer,
    );
    await waitFor(() => dom.getByTestId('portal-prepare-p2'));
    click('portal-right-p2-upload');
    click('portal-right-p2-approve');
    click('portal-prepare-p2');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith('portal-access', {
        clientId: 'c1',
        contactId: 'p2',
        rights: ['upload', 'approve'],
      }),
    );
    await settle();
    click('portal-remove-a1');
    click('confirm-portal-remove-a1-yes');
    await waitFor(() =>
      expect(transition).toHaveBeenCalledWith('portal-access', 'a1', 4, { to: 'removed' }),
    );
  });

  it('says why an invitation was not sent: no address, sign-in service down, record changed', async () => {
    const invite = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'validation_failed'))
      .mockRejectedValueOnce(new ApiError(503, 'identity_unavailable'))
      .mockRejectedValueOnce(new ApiError(409, 'record_changed'));
    renderFirm(
      <ClientOverviewScreen id="c1" tab="overview" />,
      api([invitedNew], { invitePortalAccess: invite }),
      writer,
    );
    await waitFor(() => dom.getByTestId('portal-invite-a1'));
    click('portal-invite-a1');
    await waitFor(() => expect(text('portal-notice')).toContain('няма имейл адрес'));
    expect(dom.queryByTestId('portal-sent-a1')).toBeNull();
    await settle();
    click('portal-invite-a1');
    await waitFor(() => expect(text('portal-notice')).toContain('услугата за вход'));
    await settle();
    click('portal-invite-a1');
    await waitFor(() => expect(text('portal-notice')).toContain('променен'));
    expect(dom.getByTestId('portal-notice-reload')).toBeTruthy();
  });
});
