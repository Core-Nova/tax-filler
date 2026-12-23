// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Area, DangerButton } from '../src/components/buttons';
import { ConfirmDialog, DangerAction } from '../src/components/ConfirmDialog';
import { isDestructiveAction, needsReason } from '../src/components/destructive';
import { LinkButton, PrimaryButton, SecondaryButton } from '../src/components/ui';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { TeamScreen } from '../src/features/firm/components/TeamScreen';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { DocumentsScreen } from '../src/features/portal/components/DocumentsScreen';
import { RecordPanel } from '../src/features/records';
import { renderDom } from './dom';
import { fakeApi, me, record, renderFirm } from './firmFixtures';
import { entity, fakePortalApi, page, renderPortal } from './portalFixtures';
import { dangerTriggers, dangerWithoutConfirm, hierarchyProblems } from './support/buttonHierarchy';

vi.mock('expo-router', () => ({
  useNavigation: () => ({ setParams: vi.fn() }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const variant = (id: string) => dom.getByTestId(id).getAttribute('data-variant');
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);

describe('AF48 the hierarchy helper', () => {
  it('flags two primaries in one area, accepts one per area, and flags a primary in a row', () => {
    const { container } = renderDom(
      <>
        <Area name="a">
          <PrimaryButton label="One" onPress={vi.fn()} />
          <SecondaryButton label="Two" onPress={vi.fn()} />
          <LinkButton label="Three" onPress={vi.fn()} />
        </Area>
        <Area name="b">
          <PrimaryButton label="Four" onPress={vi.fn()} />
        </Area>
      </>,
    );
    expect(hierarchyProblems(container)).toEqual([]);
    const two = renderDom(
      <Area name="a">
        <PrimaryButton label="One" onPress={vi.fn()} />
        <PrimaryButton label="Two" onPress={vi.fn()} />
      </Area>,
    );
    expect(hierarchyProblems(two.container).join()).toContain('2 primaries');
    const row = renderDom(
      <Area name="row" kind="row">
        <PrimaryButton label="One" onPress={vi.fn()} />
      </Area>,
    );
    expect(hierarchyProblems(row.container).join()).toContain('a row holds a primary');
  });

  it('danger buttons carry the variant and a danger button never counts as primary', () => {
    const { container } = renderDom(<DangerButton label="Delete" onPress={vi.fn()} testID="d" />);
    expect(container.querySelector('[data-variant="danger"]')).not.toBeNull();
    expect(hierarchyProblems(container)).toEqual([]);
  });
});

describe('AF48 which actions are destructive', () => {
  it('recognises the destructive keys and the delete kind; a write-off asks for a reason', () => {
    for (const key of [
      'remove',
      'revoke',
      'withdraw',
      'write_off',
      'writeoff',
      'credit',
      'deactivate',
      'delete',
    ]) {
      expect(isDestructiveAction({ key }), key).toBe(true);
    }
    expect(isDestructiveAction({ key: 'archive', kind: 'delete' })).toBe(true);
    for (const key of ['approve', 'issue', 'reactivate', 'send', 'reopen']) {
      expect(isDestructiveAction({ key }), key).toBe(false);
    }
    expect(needsReason({ key: 'write_off' })).toBe(true);
    expect(needsReason({ key: 'remove' })).toBe(false);
  });
});

describe('AF48 confirm dialog', () => {
  it('a danger action only asks; it runs from the confirm and can be cancelled', () => {
    const onConfirm = vi.fn();
    renderDom(<DangerAction testID="rm" label="Премахни" onConfirm={onConfirm} />);
    click('rm');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(dom.getByTestId('confirm-rm').getAttribute('role')).toBe('alertdialog');
    click('confirm-rm-no');
    expect(dom.queryByTestId('confirm-rm')).toBeNull();
    click('rm');
    click('confirm-rm-yes');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('with a required reason the confirm waits for one and passes it on trimmed', () => {
    const onConfirm = vi.fn();
    renderDom(
      <ConfirmDialog
        confirmLabel="Отпиши"
        reasonRequired
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    click('confirm-dialog-yes');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(dom.getByTestId('field-error')).toBeTruthy();
    fireEvent.change(dom.getByTestId('confirm-dialog-reason'), {
      target: { value: '  Дубликат ' },
    });
    click('confirm-dialog-yes');
    expect(onConfirm).toHaveBeenCalledWith('Дубликат');
  });

  it('the confirm button is danger, never primary', () => {
    const { container } = renderDom(
      <ConfirmDialog confirmLabel="Изтрий" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(
      container.querySelector('[data-testid="confirm-dialog-yes"]')?.getAttribute('data-variant'),
    ).toBe('danger');
    expect(hierarchyProblems(container)).toEqual([]);
  });
});

const act = (key: string, kind: RecordAction['kind'], extra: Partial<RecordAction> = {}) =>
  ({ key, kind, ...extra }) as RecordAction;

function panel(actions: RecordAction[], onAction = ok({ ok: true as const, record: record() })) {
  const rec = record({ actions });
  const view = renderDom(
    <RecordPanel
      record={rec}
      fields={[]}
      language="bg"
      onSave={vi.fn()}
      onAction={onAction as never}
    />,
  );
  return { ...view, onAction };
}

describe('AF48 the record footer', () => {
  const actions = [
    act('edit', 'edit'),
    act('approve', 'transition', { to: 'approved' }),
    act('send', 'transition', { to: 'sent' }),
    act('comment', 'command', { input: ['comment'] }),
    act('write_off', 'transition', { to: 'written_off' }),
    act('delete', 'delete'),
  ];

  it('carries one primary, the first next step; the rest are secondary and destructive ones are red', () => {
    const { container } = panel(actions);
    const footer = container.querySelector('[data-area="record-footer"]') as HTMLElement;
    expect(variant('action-approve')).toBe('primary');
    expect(variant('action-send')).toBe('secondary');
    expect(variant('action-comment')).toBe('secondary');
    expect(variant('record-edit-button')).toBe('secondary');
    expect(variant('action-write_off')).toBe('danger');
    expect(variant('action-delete')).toBe('danger');
    expect(footer.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
    expect(hierarchyProblems(container)).toEqual([]);
    expect(dangerWithoutConfirm(container)).toEqual([]);
  });

  it('a write-off asks for a reason and sends it; a delete only asks to be confirmed', async () => {
    const { container, onAction } = panel(actions);
    click('action-write_off');
    expect(dom.getByTestId('record-action-form').getAttribute('role')).toBe('alertdialog');
    expect(dom.getByTestId('action-confirm').getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(dom.getByTestId('input-reason'), { target: { value: 'Uncollectable' } });
    expect(hierarchyProblems(container)).toEqual([]);
    click('action-confirm');
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect((onAction.mock.calls[0] as unknown[])[1]).toEqual({ reason: 'Uncollectable' });
  });

  it('a record with only destructive actions has no primary', () => {
    const { container } = panel([act('delete', 'delete')]);
    expect(container.querySelector('[data-variant="primary"]')).toBeNull();
  });
});

const status = { key: 'active', label: 'active', tone: 'info' as const };
const member = (id: string, name: string): RecordEnvelope =>
  record({
    id,
    data: { userId: `u-${id}`, displayName: name, roles: ['partner'] },
    status,
    actions: [act('deactivate', 'transition', { to: 'inactive', input: ['handoverTo'] })],
  });

describe('AF48 screens: at most one primary per area and every danger button confirms', () => {
  it('firm Team: member rows hold no primary, deactivate is red and asks first', async () => {
    const list = vi.fn(async (kind: string) => ({
      items: kind === 'members' ? [member('m1', 'Ana'), member('m2', 'Boris')] : [],
      nextCursor: null,
    }));
    const { container } = renderFirm(
      <TeamScreen onOpen={vi.fn()} />,
      fakeApi({ list: list as FirmApi['list'] }),
      me({ permissions: ['firm.read', 'firm.members.manage', 'firm.manage', 'client.read'] }),
    );
    await waitFor(() => dom.getByTestId('deactivate-m1'));
    expect(dangerTriggers(container).length).toBeGreaterThanOrEqual(2);
    expect(hierarchyProblems(container)).toEqual([]);
    expect(dangerWithoutConfirm(container)).toEqual([]);
  });

  it('portal Documents and Account: the page has at most one primary per area', async () => {
    const docs = renderPortal(
      <DocumentsScreen />,
      fakePortalApi({ documents: ok(page([])), home: ok({ todos: [] }) }),
    );
    await waitFor(() => expect(docs.container.querySelector('[data-testid]')).not.toBeNull());
    expect(hierarchyProblems(docs.container)).toEqual([]);
    expect(dangerWithoutConfirm(docs.container)).toEqual([]);
    docs.unmount();
    const account = renderPortal(
      <AccountScreen />,
      fakePortalApi({ account: ok({ displayName: 'Sample Contact', firmName: 'Sample Firm' }) }),
      [entity('Sample Trade EOOD')],
    );
    await waitFor(() => expect(account.container.querySelector('[data-testid]')).not.toBeNull());
    expect(hierarchyProblems(account.container)).toEqual([]);
    expect(dangerWithoutConfirm(account.container)).toEqual([]);
  });
});
