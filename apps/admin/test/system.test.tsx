import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatBuiltAt, shortCommit } from '../src/features/system/model/system';
import { type Handler, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const BUILT = '2026-12-01T10:00:00Z';
const row = (service: string, version = '1.4.0', commit = 'aaa1111bbbb', drift = false) => ({
  service,
  status: 'up',
  version,
  commit,
  builtAt: BUILT,
  drift,
});

const IN_STEP = {
  environment: 'prod',
  drift: false,
  services: [row('bff'), row('filing-service')],
};

const DRIFTED = {
  environment: 'prod',
  drift: true,
  services: [
    row('bff'),
    row('filing-service'),
    row('tax-engine', '1.3.9', 'ccc3333ddd', true),
    {
      service: 'audit-service',
      status: 'unreachable',
      version: '',
      commit: '',
      builtAt: '',
      drift: false,
    },
  ],
};

const versionsApi =
  (reply: { status: number; body: unknown }): Handler =>
  (url) =>
    url === '/api/admin/system/versions' ? reply : undefined;

const flag = (key: string, effective: boolean, removeBy: string, rule: unknown = null) => ({
  flag: {
    key,
    description: 'd',
    owner: 'o',
    type: 'boolean',
    default: false,
    client: false,
    removeBy,
    variants: [],
    rule,
  },
  effective,
});

describe('System page', () => {
  it('lists service, version, short commit and built time with the environment', async () => {
    mockFetch(signedInAs('ADMIN'), versionsApi({ status: 200, body: IN_STEP }));
    renderApp('/system');
    expect(await screen.findByText('filing-service')).toBeTruthy();
    expect(screen.getByTestId('environment').textContent).toBe('prod');
    const rows = screen.getAllByTestId('version-row');
    expect(rows).toHaveLength(2);
    const cells = within(rows[1] as HTMLElement).getAllByRole('cell');
    expect(cells.map((c) => c.textContent)).toEqual([
      '1.4.0',
      'aaa1111',
      '2026-12-01 10:00 UTC',
      'In step',
    ]);
    expect(screen.getByText('Every reachable service runs the same build.')).toBeTruthy();
  });

  it('marks the service that drifted, in words, and says how many', async () => {
    mockFetch(signedInAs('ADMIN'), versionsApi({ status: 200, body: DRIFTED }));
    renderApp('/system');
    expect(await screen.findByText('1 service runs a different build than the rest.')).toBeTruthy();
    const drifted = screen.getAllByTestId('version-row').filter((r) => r.dataset.drift === 'true');
    expect(drifted).toHaveLength(1);
    expect(within(drifted[0] as HTMLElement).getByText('tax-engine')).toBeTruthy();
    expect(within(drifted[0] as HTMLElement).getByText('Drift')).toBeTruthy();
  });

  it('shows an unreachable service without a version', async () => {
    mockFetch(signedInAs('ADMIN'), versionsApi({ status: 200, body: DRIFTED }));
    renderApp('/system');
    const audit = (await screen.findByText('audit-service')).closest('tr') as HTMLElement;
    expect(within(audit).getByText('Unreachable')).toBeTruthy();
    expect(audit.dataset.drift).toBe('false');
  });

  it('asks again on Refresh', async () => {
    const calls = mockFetch(signedInAs('ADMIN'), versionsApi({ status: 200, body: IN_STEP }));
    renderApp('/system');
    await screen.findByText('filing-service');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/api/admin/system/versions')).toHaveLength(2),
    );
  });

  it('shows the problem when the BFF refuses', async () => {
    mockFetch(
      signedInAs('ADMIN'),
      versionsApi({ status: 403, body: { code: 'staff_role_required' } }),
    );
    renderApp('/system');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Only the ADMIN role may see the system versions.',
    );
  });

  it('is not opened by a role that may not use it', async () => {
    const calls = mockFetch(signedInAs('ANALYST'), versionsApi({ status: 200, body: IN_STEP }));
    renderApp('/system');
    expect(await screen.findByText('Your role cannot open this section.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/admin/system/versions')).toBe(false);
  });
});

describe('formatting', () => {
  it('writes the built time and commit for people and keeps unknown as it is', () => {
    expect(formatBuiltAt(BUILT)).toBe('2026-12-01 10:00 UTC');
    expect(formatBuiltAt('unknown')).toBe('unknown');
    expect(formatBuiltAt('not a date')).toBe('not a date');
    expect(shortCommit('abcdef0123456')).toBe('abcdef0');
    expect(shortCommit('unknown')).toBe('unknown');
  });

  it('adds a flags summary from the flag list (counts only)', async () => {
    mockFetch(signedInAs('ADMIN'), versionsApi({ status: 200, body: IN_STEP }), (url) =>
      url === '/api/admin/flags'
        ? {
            status: 200,
            body: {
              environment: 'prod',
              flags: [
                flag('a.one', true, '2999-01-01', { everyone: true }),
                flag('b.two', false, '2999-01-01'),
                flag('c.old', false, '2020-01-01'),
              ],
            },
          }
        : undefined,
    );
    renderApp('/system');
    const card = await screen.findByTestId('flags-summary');
    expect(card.textContent).toContain(
      '3 flags: 1 on, 2 off, 1 with a rule set here, 1 past their removal date.',
    );
  });
});
