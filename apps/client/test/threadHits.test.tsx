// @vitest-environment jsdom
import type { FirmSearchResult } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchHost } from '../src/features/firm/components/SearchHost';
import { recordEntry } from '../src/features/firm/model/palette';
import { clientNamesOf, hitPath } from '../src/features/firm/model/search';
import { copy } from '../src/i18n/copy';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const CLIENT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const T_OPEN = '33333333-3333-4333-8333-333333333333';
const T_OLD = '44444444-4444-4444-8444-444444444444';
const T_LOST = '55555555-5555-4555-8555-555555555555';

const thread = (id: string, clientId: string | undefined, state: string) => ({
  type: 'threads' as const,
  id,
  title: 'Conversation',
  ...(clientId ? { clientId } : {}),
  state,
});

const hits: FirmSearchResult = {
  items: [
    thread(T_OPEN, CLIENT, 'open'),
    thread(T_OLD, CLIENT, 'archived'),
    thread(T_LOST, OTHER, 'open'),
  ],
};

const clientsList = () =>
  vi.fn(() =>
    Promise.resolve({
      items: [record({ id: CLIENT, type: 'client', data: { name: 'Sample Trade EOOD' } })],
      nextCursor: null,
    }),
  );

const label = (key: string) => copy('bg', key);
const input = () => dom.getByTestId<HTMLInputElement>('search-input');

function open(result: FirmSearchResult = hits) {
  const list = clientsList();
  const api = fakeApi({
    search: vi.fn(() => Promise.resolve(result)),
    list,
  });
  renderFirm(
    <SearchHost>
      <div />
    </SearchHost>,
    api,
    me({ permissions: ['firm.read', 'client.read'] }),
  );
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  fireEvent.change(input(), { target: { value: 'Sample' } });
  return list;
}

beforeEach(() => {
  router.push.mockReset();
});

describe('conversation thread hits (AX12 follow-up)', () => {
  it('shows the fixed label with the client name and the state, never the raw key', async () => {
    open();
    await waitFor(() => {
      expect(dom.getByTestId(`hit-${T_OPEN}`).textContent).toContain('Sample Trade EOOD');
    });
    const text = dom.getByTestId(`hit-${T_OPEN}`).textContent;
    expect(text).toContain(`${label('firm.search.type.threads')} · Sample Trade EOOD`);
    expect(text).toContain(label('firm.search.thread.open'));
    expect(text).not.toContain('firm.search');
    expect(dom.getByTestId(`hit-${T_OLD}`).textContent).toContain(
      label('firm.search.thread.archived'),
    );
  });

  it('falls back to the label alone when the client is unknown', async () => {
    const list = open();
    await waitFor(() => dom.getByTestId(`hit-${T_LOST}`));
    await waitFor(() => {
      expect(list).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(dom.getByTestId(`hit-${T_OPEN}`).textContent).toContain('Sample Trade EOOD');
    });
    const text = dom.getByTestId(`hit-${T_LOST}`).textContent;
    expect(text).toContain(label('firm.search.type.threads'));
    expect(text).not.toContain('·  ·');
    expect(text).not.toContain(OTHER.slice(0, 8));
  });

  it('opens the thread in the inbox, filtered to its client, on press and on Enter', async () => {
    open();
    await waitFor(() => dom.getByTestId(`hit-${T_OPEN}`));
    fireEvent.click(dom.getByTestId(`hit-${T_OPEN}`));
    expect(router.push).toHaveBeenCalledWith(`/firm/inbox?thread=${T_OPEN}&client=${CLIENT}`);

    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    fireEvent.change(input(), { target: { value: 'Sample' } });
    await waitFor(() => dom.getByTestId(`hit-${T_OPEN}`));
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(router.push).toHaveBeenLastCalledWith(`/firm/inbox?thread=${T_OPEN}&client=${CLIENT}`);
  });

  it('takes the name from a client hit of the same answer without asking the directory', async () => {
    const list = open({
      items: [
        { type: 'clients', id: CLIENT, title: 'Sample Trade EOOD' },
        thread(T_OPEN, CLIENT, 'open'),
      ],
    });
    await waitFor(() => dom.getByTestId(`hit-${T_OPEN}`));
    expect(dom.getByTestId(`hit-${T_OPEN}`).textContent).toContain('Sample Trade EOOD');
    expect(list).not.toHaveBeenCalled();
  });

  it('leaves servers that never send threads alone: no directory call, hits as before', async () => {
    const list = open({ items: [{ type: 'jobs', id: 'j1', title: 'Sample VAT return' }] });
    await waitFor(() => dom.getByTestId('hit-j1'));
    expect(list).not.toHaveBeenCalled();
    fireEvent.click(dom.getByTestId('hit-j1'));
    expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/j1');
  });
});

describe('thread hits (model)', () => {
  it('opens the thread with its client, or the thread alone when the hit has no client', () => {
    expect(hitPath(thread(T_OPEN, CLIENT, 'open'))).toBe(
      `/firm/inbox?thread=${T_OPEN}&client=${CLIENT}`,
    );
    expect(hitPath(thread(T_OPEN, undefined, 'open'))).toBe(`/firm/inbox?thread=${T_OPEN}`);
  });

  it('builds a go entry with the label alone when no name is given', () => {
    const entry = recordEntry(thread(T_OPEN, CLIENT, 'open'), 'Conversation', {
      threadState: 'Open',
    });
    expect(entry.label).toBe('Conversation');
    expect(entry.detail).toBe('Conversation · Open');
    expect(entry.action).toEqual({
      kind: 'go',
      href: `/firm/inbox?thread=${T_OPEN}&client=${CLIENT}`,
    });
  });

  it('reads client names from the client hits only', () => {
    const names = clientNamesOf([
      { type: 'clients', id: CLIENT, title: 'Sample Trade EOOD' },
      thread(T_OPEN, CLIENT, 'open'),
    ]);
    expect([...names]).toEqual([[CLIENT, 'Sample Trade EOOD']]);
  });

  it('has the type and state words in both languages', () => {
    for (const lang of ['bg', 'en'] as const) {
      for (const key of ['type.threads', 'thread.open', 'thread.archived']) {
        expect(copy(lang, `firm.search.${key}`)).not.toBe(`firm.search.${key}`);
      }
    }
  });
});
