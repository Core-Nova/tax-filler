// @vitest-environment jsdom
import { screen as dom } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HomeView } from '../src/features/portal/components/HomeView';
import { homeOf, renderPortal, fakePortalApi, todo } from './portalFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const noop = () => undefined;
const home = homeOf([
  todo({ kind: 'pay', id: 'p1', status: { key: 'overdue', tone: 'danger' } }),
  todo({ kind: 'approve', id: 'a1' }),
  todo({ kind: 'request_item', id: 'r1' }),
]);

const view = (width: number) =>
  renderPortal(
    <HomeView
      home={home}
      busy={null}
      width={width}
      onRetry={noop}
      onPay={noop}
      onUpload={noop}
      onApprove={noop}
    />,
    fakePortalApi(),
  );

describe('portal home layout (AF51)', () => {
  it('web: first task and the rest sit in two columns', () => {
    view(1280);
    expect(dom.getByTestId('home-columns')).toBeTruthy();
    expect(dom.queryByTestId('home-stack')).toBeNull();
    expect(dom.getByTestId('home-first').textContent).toContain('Свърши първо това');
  });

  it('phone: one column, the same order', () => {
    view(375);
    expect(dom.getByTestId('home-stack')).toBeTruthy();
    expect(dom.queryByTestId('home-columns')).toBeNull();
    const ids = [...document.querySelectorAll('[data-testid^="todo-"]')]
      .map((e) => e.getAttribute('data-testid'))
      .filter((id) => !id?.startsWith('todo-action'));
    expect(ids).toEqual(['todo-p1', 'todo-a1', 'todo-r1']);
  });

  it('only the first task has a primary button', () => {
    view(375);
    expect(document.querySelectorAll('[data-variant="primary"]').length).toBe(1);
    expect(dom.getByTestId('home-first').querySelector('[data-variant="primary"]')).toBeTruthy();
  });
});
