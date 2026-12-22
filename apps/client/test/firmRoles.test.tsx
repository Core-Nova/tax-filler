// @vitest-environment jsdom
// The Roles tab of the firm settings (2026-12-22): every member sees roles × permission groups; a partner changes a
// colleague's roles after a review, and the last-partner refusal is shown.
import type { FirmRoleMatrix } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { SettingsTabScreen } from '../src/features/firm/components/SettingsTabs';
import {
  groupEffects,
  orderedRoles,
  roleChange,
  roleNames,
  rolesBody,
  rolesNotice,
  rolesProblem,
} from '../src/features/firm/model/roles';
import { ApiError } from '../src/api/client';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => router.push.mockReset());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const ok = <T,>(value: T) => vi.fn((..._args: unknown[]) => Promise.resolve(value));

const MATRIX: FirmRoleMatrix = {
  canChange: false,
  roles: [
    {
      key: 'partner',
      label: 'Съдружник',
      description: 'Управлява кантората.',
      permissions: ['firm.members.manage', 'invoice.read', 'invoice.issue'],
      coverage: { team: 'all', invoices: 'all' },
    },
    {
      key: 'accountant',
      label: 'Счетоводител',
      description: 'Подготвя работата.',
      permissions: ['invoice.read'],
      coverage: { team: 'none', invoices: 'some' },
    },
  ],
  groups: [
    {
      key: 'team',
      label: 'Екип и роли',
      permissions: [{ key: 'firm.members.manage', label: 'Сменя ролите' }],
    },
    {
      key: 'invoices',
      label: 'Фактури',
      permissions: [
        { key: 'invoice.read', label: 'Вижда фактури' },
        { key: 'invoice.issue', label: 'Издава фактури' },
      ],
    },
  ],
};

const boris = record({
  id: 'm2',
  type: 'member',
  data: { userId: 'u2', displayName: 'Boris', roles: ['accountant'] },
  status: { key: 'active', label: 'active', tone: 'info' },
  actions: [{ key: 'edit', kind: 'edit' }],
});

const partner = me({
  roles: ['partner'],
  permissions: ['firm.read', 'firm.manage', 'firm.members.manage'],
});

function api(over: Partial<FirmApi> = {}): FirmApi {
  return fakeApi({
    roles: ok(MATRIX),
    list: ok({ items: [boris], nextCursor: null }),
    ...over,
  });
}

describe('roles model', () => {
  it('orders, diffs and checks a change', () => {
    expect(orderedRoles(['assistant', 'partner'])).toEqual(['partner', 'assistant']);
    expect(roleChange(['accountant'], ['partner', 'accountant'])).toEqual({
      added: ['partner'],
      removed: [],
    });
    expect(rolesProblem(['accountant'], [])).toBe('empty');
    expect(rolesProblem(['accountant'], ['accountant'])).toBe('unchanged');
    expect(rolesProblem(['accountant'], ['partner'])).toBeNull();
    expect(rolesBody(['accountant', 'partner'])).toEqual({ roles: ['partner', 'accountant'] });
    expect(roleNames(MATRIX, ['accountant', 'partner'])).toBe('Съдружник, Счетоводител');
  });

  it('says which groups a change moves', () => {
    expect(groupEffects(MATRIX, ['accountant'], ['partner'])).toEqual([
      { key: 'team', label: 'Екип и роли', before: 'none', after: 'all' },
      { key: 'invoices', label: 'Фактури', before: 'some', after: 'all' },
    ]);
    expect(groupEffects(MATRIX, ['accountant'], ['accountant'])).toEqual([]);
  });

  it('maps the last-partner refusal to its own line', () => {
    expect(rolesNotice({ status: 409, code: 'last_partner' })?.key).toBe('firm.roles.lastPartner');
    expect(rolesNotice({ status: 400, code: 'role_unknown' })?.key).toBe('firm.roles.invalid');
    expect(rolesNotice({ status: 403, code: 'partner_only' })?.key).toBe('firm.guard.forbidden');
  });
});

describe('Roles tab', () => {
  it('shows the matrix to a member who does not manage the firm, read only', async () => {
    renderFirm(<SettingsTabScreen tab="roles" />, api());
    await waitFor(() => dom.getByTestId('roles-matrix'));
    expect(dom.queryByTestId('settings-no-manage')).toBeNull();
    expect(text('roles-head-partner')).toBe('Съдружник');
    expect(text('roles-cell-invoices-accountant')).toBe('◐');
    expect(text('roles-cell-team-partner')).toBe('✓');
    expect(text('roles-cell-team-accountant')).toBe('–');
    click('roles-group-open-invoices');
    expect(text('roles-perm-invoice.issue-accountant')).toBe('–');
    await waitFor(() => dom.getByTestId('roles-member-m2'));
    expect(text('roles-member-m2')).toContain('Счетоводител');
    expect(dom.queryByTestId('roles-change-m2')).toBeNull();
    expect(text('roles-members')).toContain('Само съдружник');
  });

  it('a partner changes roles after a review', async () => {
    const edit = ok(boris);
    renderFirm(<SettingsTabScreen tab="roles" />, api({ edit }), partner);
    await waitFor(() => dom.getByTestId('roles-change-m2'));
    click('roles-change-m2');
    click('roles-pick-accountant');
    click('roles-review-open');
    expect(text('roles-problem')).toContain('поне една роля');
    click('roles-pick-partner');
    click('roles-review-open');
    await waitFor(() => dom.getByTestId('roles-review'));
    expect(text('roles-review-to')).toContain('Съдружник');
    expect(text('roles-effect-team')).toContain('от нищо към всичко');
    expect(edit).not.toHaveBeenCalled();
    click('roles-save');
    await waitFor(() => {
      expect(edit).toHaveBeenCalledWith('members', 'm2', { roles: ['partner'] }, 3);
    });
    await waitFor(() => dom.getByTestId('roles-saved'));
  });

  it('shows the last-partner refusal and keeps the choice open', async () => {
    const edit = vi.fn(() => Promise.reject(new ApiError(409, 'last_partner')));
    renderFirm(<SettingsTabScreen tab="roles" />, api({ edit }), partner);
    await waitFor(() => dom.getByTestId('roles-change-m2'));
    click('roles-change-m2');
    click('roles-pick-partner');
    click('roles-review-open');
    click('roles-save');
    await waitFor(() => dom.getByTestId('roles-notice'));
    expect(text('roles-notice')).toContain('поне един активен съдружник');
    expect(dom.getByTestId('roles-editor-m2')).toBeTruthy();
  });

  it('says so when the roles cannot be read, and tries again', async () => {
    const roles = vi
      .fn<FirmApi['roles']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(MATRIX);
    renderFirm(<SettingsTabScreen tab="roles" />, api({ roles }));
    await waitFor(() => dom.getByTestId('roles-failed'));
    click('roles-retry');
    await waitFor(() => dom.getByTestId('roles-matrix'));
    expect(roles).toHaveBeenCalledTimes(2);
  });
});
