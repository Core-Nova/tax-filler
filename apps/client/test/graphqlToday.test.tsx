// @vitest-environment jsdom
import { cleanup, screen as dom, waitFor, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PERSISTED_IDS } from '../src/graphql/generated';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const section = (partial: string[] | null) => ({
  me: { id: 'u1', roles: ['accountant'], via: 'cookie', csrfToken: 't' },
  firmToday: {
    sections: [{ key: 'my-work', count: null, items: [{ key: 'due-today', count: 2 }] }],
    partial,
  },
});

let posts: { body: Record<string, unknown> }[];
let answers: unknown[];

beforeEach(() => {
  posts = [];
  answers = [{ data: section(['risk']) }, { data: section(null) }];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!url.endsWith('/api/graphql')) return new Response('{}', { status: 401 });
    posts.push({ body: JSON.parse(String(init?.body)) });
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    return new Response(JSON.stringify(answer), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
});
afterEach(() => {
  cleanup();
  setFlagOverride('bff.graphql', undefined);
});

const renderToday = (today: ReturnType<typeof vi.fn>) =>
  renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me()} api={fakeApi({ today })}>
        <TodayScreen />
      </FirmProvider>
    </PlatformProvider>,
  );

describe('the Today screen and flag bff.graphql', () => {
  it('flag off: REST, no GraphQL request', async () => {
    const today = vi.fn().mockResolvedValue({
      sections: [{ key: 'my-work', items: [{ key: 'due-today', count: 2 }] }],
    });
    renderToday(today);
    await waitFor(() => expect(dom.getByTestId('count-my-work-due-today').textContent).toBe('2'));
    expect(today).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(0);
  });

  it('flag on: GraphQL by the persisted id, no REST read, and "try again" asks again', async () => {
    setFlagOverride('bff.graphql', true);
    const today = vi.fn();
    renderToday(today);
    await waitFor(() => dom.getByTestId('partial-risk'));
    expect(dom.getByTestId('count-my-work-due-today').textContent).toBe('2');
    expect(today).not.toHaveBeenCalled();
    expect(posts[0]!.body).toMatchObject({
      extensions: { persistedQuery: { sha256Hash: PERSISTED_IDS.FirmToday } },
    });
    expect(posts[0]!.body).not.toHaveProperty('query');
    fireEvent.click(dom.getByTestId('partial-retry-risk'));
    await waitFor(() => expect(dom.queryByTestId('partial-risk')).toBeNull());
    expect(posts).toHaveLength(2);
  });
});
