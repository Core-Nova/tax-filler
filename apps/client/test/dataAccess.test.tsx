// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountScreen } from '../src/features/account/components/AccountScreen';
import { DataAccessScreen } from '../src/features/account/components/DataAccessScreen';
import { didOf, whatOf, whoOf } from '../src/features/account/model/dataAccess';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));

const ACCOUNTANT = '0b7c4a52-2f1e-4d8a-9b3c-5e6f7a8b9c0d';
const entry = (id: string, extra: Record<string, unknown> = {}) => ({
  decisionId: id,
  time: '2026-11-29T09:30:00.000Z',
  actor: { relationship: 'delegate', bundle: 'delegate', id: ACCOUNTANT },
  service: 'filing-service',
  permission: 'case.read',
  resourceType: 'case',
  result: 'allow',
  ...extra,
});

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let urls: string[];

beforeEach(() => {
  urls = [];
  router.replace.mockClear();
  router.push.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'GET /api/v1/account/sessions': { status: 200, body: { sessions: [] } },
    'GET /api/v1/account/data-access': {
      status: 200,
      body: { items: [entry('e1')], nextCursor: 'c-2' },
    },
    'GET /api/v1/account/data-access?cursor=c-2': {
      status: 200,
      body: {
        items: [entry('e2', { permission: 'case.write', result: 'deny' })],
        nextCursor: null,
      },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    urls.push(u.pathname + u.search);
    const r = replies[`${init?.method ?? 'GET'} ${u.pathname}${u.search}`] ?? {
      status: 404,
      body: { code: 'not_found' },
    };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const accessKeys = (lang: 'bg' | 'en') =>
  Object.keys(messages[lang])
    .filter((k) => k.startsWith('account.access.'))
    .sort();

describe('Who saw my data', () => {
  it('lists who acted on my data, in Bulgarian, with a way to the next page', async () => {
    renderDom(<DataAccessScreen />);
    await waitFor(() => expect(screen.getByTestId('access-e1')).toBeTruthy());
    expect(text('access-title')).toBe('Кой е видял данните ми');
    expect(text('access-e1')).toContain('Твоят счетоводител отвори декларацията ти');
    expect(text('access-e1')).toContain(ACCOUNTANT);
    expect(screen.queryByTestId('access-refused-e1')).toBeNull();
    fireEvent.click(screen.getByTestId('access-more'));
    await waitFor(() => expect(screen.getByTestId('access-e2')).toBeTruthy());
    expect(text('access-e2')).toContain('промени декларацията ти');
    expect(text('access-refused-e2')).toContain('отказан');
    expect(screen.getByTestId('access-e1')).toBeTruthy();
    expect(screen.queryByTestId('access-more')).toBeNull();
    expect(urls).toContain('/api/v1/account/data-access?cursor=c-2');
  });

  it('nobody else: says so', async () => {
    replies['GET /api/v1/account/data-access'] = {
      status: 200,
      body: { items: [], nextCursor: null },
    };
    renderDom(<DataAccessScreen />);
    await waitFor(() => expect(screen.getByTestId('access-empty')).toBeTruthy());
    expect(text('access-empty')).toBe('Никой освен теб не е отварял данните ти.');
  });

  it('shows a retry when the list cannot be loaded, and goes back to the account', async () => {
    replies['GET /api/v1/account/data-access'] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<DataAccessScreen />);
    await waitFor(() => expect(screen.getByTestId('access-error')).toBeTruthy());
    replies['GET /api/v1/account/data-access'] = {
      status: 200,
      body: { items: [entry('e1')], nextCursor: null },
    };
    fireEvent.click(screen.getByTestId('access-retry'));
    await waitFor(() => expect(screen.getByTestId('access-e1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('access-back'));
    expect(router.replace).toHaveBeenCalledWith('/account');
  });

  it('is opened from the account screen', async () => {
    renderDom(<AccountScreen />);
    await waitFor(() => expect(screen.getByTestId('open-data-access')).toBeTruthy());
    fireEvent.click(screen.getByTestId('open-data-access'));
    expect(router.push).toHaveBeenCalledWith('/data-access');
  });

  it('names the actor from relationship and bundle', () => {
    const e = entry('x') as Parameters<typeof whoOf>[0];
    expect(whoOf(e).key).toBe('account.access.who.delegate');
    expect(whoOf({ ...e, actor: { relationship: 'staff', bundle: 'SUPPORT', id: 'a' } }).key).toBe(
      'account.access.who.support',
    );
    expect(whoOf({ ...e, actor: { relationship: 'staff', bundle: 'ADMIN', id: 'a' } }).key).toBe(
      'account.access.who.staff',
    );
    expect(
      whoOf({ ...e, actor: { relationship: 'service', bundle: 'filing-service', id: 'a' } }),
    ).toEqual({ key: 'account.access.who.service', name: 'filing-service' });
    expect(whoOf({ ...e, actor: { relationship: null, bundle: null, id: 'a' } }).key).toBe(
      'account.access.who.unknown',
    );
    expect(whatOf({ ...e, resourceType: 'mystery' })).toBe('account.access.what.other');
    expect(didOf({ ...e, permission: 'document.read' })).toBe('account.access.did.read');
    expect(didOf({ ...e, permission: 'case.personal.reveal' })).toBe('account.access.did.write');
  });

  it('every text exists in both languages', () => {
    expect(accessKeys('en')).toEqual(accessKeys('bg'));
    expect(messages.en['account.access.empty']).toBe('Nobody but you has opened your data.');
  });
});
