import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFlag, FlagRule } from '../src/features/flags/model/flag';
import { CSRF, type Handler, type Recorded, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

const NO_RULE: FlagRule = {
  everyone: false,
  percentage: null,
  allowList: [],
  roles: [],
  variant: null,
};

function flag(key: string, removeBy: string, rule: FlagRule | null, extra = {}): AdminFlag {
  return {
    flag: {
      key,
      description: `About ${key}`,
      owner: 'documents',
      type: 'boolean',
      default: false,
      client: true,
      removeBy,
      variants: [],
      rule,
      ...extra,
    },
    effective: false,
    updatedBy: null,
    updatedAt: null,
  };
}

let flags: AdminFlag[] = [];
let putStatus = 200;
let calls: Recorded[] = [];

const flagsApi: Handler = (url, init) => {
  const method = init.method ?? 'GET';
  if (url === '/api/admin/flags' && method === 'GET') {
    return { status: 200, body: { environment: 'dev', flags } };
  }
  if (url.endsWith('/history')) {
    return {
      status: 200,
      body: [
        {
          id: 1,
          changedBy: 'admin-9',
          changedAt: '2026-11-01T10:30:00Z',
          oldRule: null,
          newRule: { ...NO_RULE, everyone: true },
        },
      ],
    };
  }
  if (method === 'PUT') {
    if (putStatus !== 200) return { status: putStatus, body: { code: 'forbidden' } };
    const key = decodeURIComponent(url.split('/').pop() ?? '');
    const rule = JSON.parse(String(init.body)) as FlagRule;
    flags = flags.map((item) =>
      item.flag.key === key ? { ...item, flag: { ...item.flag, rule } } : item,
    );
    return { status: 200, body: {} };
  }
  return undefined;
};

beforeEach(() => {
  putStatus = 200;
  flags = [
    flag('documents.qr_handoff', '2099-01-01', null),
    flag('questionnaire.guide', '2020-01-01', { ...NO_RULE, percentage: 25, roles: ['ADMIN'] }),
    flag(
      'accountant.network',
      '2099-01-01',
      { ...NO_RULE, everyone: true },
      { type: 'variant', variants: ['a', 'b'] },
    ),
  ];
  calls = mockFetch(signedInAs('ADMIN'), flagsApi);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openFlag(key: string) {
  renderApp('/flags');
  fireEvent.click(await screen.findByRole('button', { name: key }));
  return screen.findByRole('dialog', { name: `Flag ${key}` });
}

function puts() {
  return calls.filter((call) => call.method === 'PUT');
}

describe('flag table', () => {
  it('lists key, description, owner, default and a summary of the current rule', async () => {
    renderApp('/flags');
    const row = (await screen.findByRole('button', { name: 'questionnaire.guide' })).closest('tr');
    expect(row).toBeTruthy();
    const cells = within(row as HTMLElement).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'questionnaire.guide Stale',
      'About questionnaire.guide',
      'documents',
      'false',
      '25% · roles ADMIN',
    ]);
    const summaries = screen
      .getAllByRole('row')
      .slice(1)
      .map((tr) => within(tr).getAllByRole('cell')[4]?.textContent);
    expect(summaries).toEqual(['Default', '25% · roles ADMIN', 'Everyone']);
  });

  it('marks only the flag past its removal date as stale', async () => {
    renderApp('/flags');
    await screen.findByRole('button', { name: 'documents.qr_handoff' });
    expect(screen.getAllByText('Stale')).toHaveLength(1);
    const badge = screen.getByText('Stale');
    expect(badge.className).toContain('warn');
    expect(badge.closest('tr')?.textContent).toContain('questionnaire.guide');
  });
});

describe('flag drawer', () => {
  it('shows details and the history, and keeps Save off until something changed', async () => {
    const drawer = await openFlag('documents.qr_handoff');
    expect(within(drawer).getByText(/Owner documents/)).toBeTruthy();
    expect(await within(drawer).findByText(/admin-9/)).toBeTruthy();
    expect(within(drawer).getByText(/Default → Everyone/)).toBeTruthy();
    expect(
      (within(drawer).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('switches everyone on after a confirm that shows old and new', async () => {
    const drawer = await openFlag('documents.qr_handoff');
    fireEvent.click(within(drawer).getByLabelText('Switch on for everyone'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change documents.qr_handoff?' });
    expect(within(dialog).getByText('Everyone')).toBeTruthy();
    expect(within(dialog).getByText('off → on')).toBeTruthy();
    expect(puts()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]?.body).toEqual({ ...NO_RULE, everyone: true });
    expect(puts()[0]?.headers['x-csrf-token']).toBe(CSRF);
    expect(puts()[0]?.url).toBe('/api/admin/flags/documents.qr_handoff');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Change/ })).toBeNull());
    await waitFor(() => expect(screen.getAllByText('Everyone').length).toBeGreaterThan(1));
  });

  it('sends nothing when the confirm is cancelled', async () => {
    const drawer = await openFlag('documents.qr_handoff');
    fireEvent.click(within(drawer).getByLabelText('Switch on for everyone'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: /Change/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: /Change/ })).toBeNull();
    expect(puts()).toHaveLength(0);
  });

  it('shows the error and stays open when the save is refused', async () => {
    putStatus = 403;
    const drawer = await openFlag('documents.qr_handoff');
    fireEvent.click(within(drawer).getByLabelText('Switch on for everyone'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: /Change/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(within(dialog).getByRole('alert').textContent).toContain('may not');
  });
});

describe('rule editing', () => {
  it('keeps slider and number together and clamps to 0-100', async () => {
    const drawer = await openFlag('questionnaire.guide');
    const slider = within(drawer).getByLabelText('Percentage slider') as HTMLInputElement;
    const number = within(drawer).getByLabelText('Percentage') as HTMLInputElement;
    expect(number.value).toBe('25');
    fireEvent.change(slider, { target: { value: '60' } });
    expect(number.value).toBe('60');
    fireEvent.change(number, { target: { value: '150' } });
    expect(slider.value).toBe('100');
    fireEvent.change(number, { target: { value: '-5' } });
    expect(number.value).toBe('0');
  });

  it('saves the percentage, the allow list and the roles together', async () => {
    const drawer = await openFlag('documents.qr_handoff');
    fireEvent.click(within(drawer).getByLabelText('Roll out to a percentage of users'));
    fireEvent.change(within(drawer).getByLabelText('Percentage'), { target: { value: '30' } });
    fireEvent.change(within(drawer).getByLabelText(/Allow list/), {
      target: { value: 'u-1, u-2\nu-1\n\nu-3' },
    });
    fireEvent.click(within(drawer).getByLabelText('SUPPORT'));
    fireEvent.click(within(drawer).getByLabelText('ADMIN'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: /Change/ });
    expect(within(dialog).getByText('none → 30%')).toBeTruthy();
    expect(within(dialog).getByText('none → u-1, u-2, u-3')).toBeTruthy();
    expect(within(dialog).getByText('none → SUPPORT, ADMIN')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]?.body).toEqual({
      everyone: false,
      percentage: 30,
      allowList: ['u-1', 'u-2', 'u-3'],
      roles: ['SUPPORT', 'ADMIN'],
      variant: null,
    });
  });

  it('turns the percentage off again and unchecks a role', async () => {
    const drawer = await openFlag('questionnaire.guide');
    fireEvent.click(within(drawer).getByLabelText('Roll out to a percentage of users'));
    fireEvent.click(within(drawer).getByLabelText('ADMIN'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: /Change/ });
    expect(within(dialog).getByText('25% → none')).toBeTruthy();
    expect(within(dialog).getByText('ADMIN → none')).toBeTruthy();
  });

  it('offers the variants of a variant flag', async () => {
    const drawer = await openFlag('accountant.network');
    fireEvent.change(within(drawer).getByLabelText('Variant for matching users'), {
      target: { value: 'b' },
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: /Change/ });
    expect(within(dialog).getByText('none → b')).toBeTruthy();
  });
});
