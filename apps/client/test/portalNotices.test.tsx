// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { NoticesApi } from '../src/features/portalNotices/api/noticesApi';
import { NoticesEntry } from '../src/features/portalNotices/components/NoticesEntry';
import { NoticesScreen } from '../src/features/portalNotices/components/NoticesScreen';
import {
  PAGE_SIZE,
  noticeText,
  plainKey,
  type NoticeCatalogue,
  type SentNotice,
} from '../src/features/portalNotices/model/notices';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

type Mocks = { [K in keyof NoticesApi]: Mock };
const notice = (n: number, over: Partial<SentNotice> = {}): SentNotice => ({
  eventId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  eventKey: 'practice.proposal.to_sign',
  at: `2026-12-${String(30 - (n % 28)).padStart(2, '0')}T08:30:00Z`,
  readAt: null,
  read: false,
  link: '/portal/proposals',
  channels: [
    { channel: 'email', status: 'sent', at: '2026-12-20T08:30:00Z' },
    { channel: 'in_app', status: 'sent', at: '2026-12-20T08:30:00Z' },
  ],
  title: `Title ${String(n)}`,
  body: `Body ${String(n)}`,
  ...over,
});
const fakeApi = (over: Partial<Mocks> = {}): Mocks => ({
  sent: vi.fn().mockResolvedValue({ items: [] }),
  catalogue: vi.fn().mockRejectedValue(new Error('not faked')),
  markRead: vi.fn().mockResolvedValue(undefined),
  ...over,
});
const catalogue: NoticeCatalogue = {
  keys: [
    {
      key: 'practice.proposal.to_sign',
      label: 'To sign',
      title: 'Something to sign',
      body: 'Your firm sent you a document to sign.',
      channels: { defaults: {} },
    },
  ],
};

beforeEach(() => {
  router.push.mockClear();
  setFlagOverride('portal.notices_page', true);
});
afterEach(() => {
  setFlagOverride('portal.notices_page', undefined);
});

describe('the flag', () => {
  it('off: the page goes back home and the More entry is absent', () => {
    setFlagOverride('portal.notices_page', false);
    const api = fakeApi();
    const first = renderDom(createElement(NoticesScreen, { api }));
    expect(dom.getByTestId('redirect').getAttribute('data-href')).toContain('/portal');
    expect(api.sent).not.toHaveBeenCalled();
    first.unmount();
    renderDom(createElement(NoticesEntry));
    expect(dom.queryByTestId('portal-more-notices')).toBeNull();
  });

  it('on: the More entry opens the page', () => {
    renderDom(createElement(NoticesEntry));
    fireEvent.click(dom.getByTestId('portal-more-notices'));
    expect(router.push).toHaveBeenCalledWith('/portal/notifications');
  });
});

describe('the list', () => {
  it('shows each notice with its text, time, channels and unread mark, under one page title', async () => {
    const api = fakeApi({ sent: vi.fn().mockResolvedValue({ items: [notice(1)] }) });
    renderDom(createElement(NoticesScreen, { api }));
    const row = await dom.findByTestId(`notice-${notice(1).eventId}`);
    expect(row.textContent).toContain('Title 1');
    expect(row.textContent).toContain('Body 1');
    expect(row.textContent).toContain('Имейл: изпратено');
    expect(row.textContent).toContain('В приложението: изпратено');
    expect(row.textContent).toContain('Непрочетено');
    expect(dom.getByTestId(`notice-when-${notice(1).eventId}`).textContent).toMatch(/\d{2}:\d{2}/);
    expect(dom.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('without texts it reads the catalogue, and without the catalogue shows the key in plain words', async () => {
    const bare = notice(1, { title: null, body: null });
    const withCatalogue = fakeApi({
      sent: vi.fn().mockResolvedValue({ items: [bare], partial: ['catalogue'] }),
      catalogue: vi.fn().mockResolvedValue(catalogue),
    });
    const first = renderDom(createElement(NoticesScreen, { api: withCatalogue }));
    await waitFor(() => {
      expect(dom.getByTestId(`notice-${bare.eventId}`).textContent).toContain('Something to sign');
    });
    first.unmount();
    renderDom(
      createElement(NoticesScreen, {
        api: fakeApi({
          sent: vi.fn().mockResolvedValue({ items: [bare], partial: ['catalogue'] }),
        }),
      }),
    );
    await waitFor(() => {
      expect(dom.getByTestId(`notice-${bare.eventId}`).textContent).toContain(
        'practice proposal to sign',
      );
    });
  });

  it('empty: says nothing was sent', async () => {
    renderDom(createElement(NoticesScreen, { api: fakeApi() }));
    expect((await dom.findByTestId('notices-empty')).textContent).toContain('Още не са');
  });

  it('error: an alert with Try again that reads again', async () => {
    const sent = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ items: [notice(1)] });
    renderDom(createElement(NoticesScreen, { api: fakeApi({ sent }) }));
    const error = await dom.findByTestId('notices-error');
    expect(error.getAttribute('role')).toBe('alert');
    fireEvent.click(dom.getByTestId('notices-retry'));
    await dom.findByTestId('notices-list');
    expect(sent).toHaveBeenCalledTimes(2);
  });
});

describe('paging', () => {
  const full = Array.from({ length: PAGE_SIZE }, (_, i) => notice(i + 1));

  it('a full page offers older ones, read from the time of the last item', async () => {
    const sent = vi
      .fn()
      .mockResolvedValueOnce({ items: full })
      .mockResolvedValueOnce({ items: [notice(99)] });
    renderDom(createElement(NoticesScreen, { api: fakeApi({ sent }) }));
    fireEvent.click(await dom.findByTestId('notices-more'));
    await dom.findByTestId(`notice-${notice(99).eventId}`);
    expect(sent).toHaveBeenLastCalledWith(full.at(-1)?.at);
    expect(dom.queryByTestId('notices-more')).toBeNull();
    expect(dom.getAllByTestId(/^notice-0/)).toHaveLength(PAGE_SIZE + 1);
  });

  it('a short page offers nothing more, and a failed older page says so and keeps the list', async () => {
    const sent = vi
      .fn()
      .mockResolvedValueOnce({ items: full })
      .mockRejectedValueOnce(new Error('down'));
    renderDom(createElement(NoticesScreen, { api: fakeApi({ sent }) }));
    fireEvent.click(await dom.findByTestId('notices-more'));
    expect((await dom.findByTestId('notices-more-error')).getAttribute('role')).toBe('alert');
    expect(dom.getByTestId('notices-list')).toBeTruthy();
  });
});

describe('the model', () => {
  it('prefers the notice text, then the catalogue, then the key', () => {
    const base = { eventKey: 'practice.proposal.to_sign', title: null, body: null };
    expect(noticeText({ ...base, title: 'A', body: 'B' }, catalogue)).toEqual({
      title: 'A',
      body: 'B',
    });
    expect(noticeText(base, catalogue).title).toBe('Something to sign');
    expect(noticeText(base, null)).toEqual({ title: 'practice proposal to sign', body: null });
    expect(plainKey('a_b-c.d')).toBe('a b c d');
  });
});

describe('read state', () => {
  const unread = notice(1, { inboxItemId: '00000000-0000-4000-8000-0000000000aa' });

  it('an unread notice is marked with words and has "Mark as read"; marking sends its inbox id and updates the row', async () => {
    const api = fakeApi({ sent: vi.fn().mockResolvedValue({ items: [unread] }) });
    renderDom(createElement(NoticesScreen, { api }));
    expect((await dom.findByTestId(`notice-unread-${unread.eventId}`)).textContent).toContain(
      'Непрочетено',
    );
    fireEvent.click(dom.getByTestId(`notice-read-${unread.eventId}`));
    await waitFor(() => {
      expect(api.markRead).toHaveBeenCalledWith('00000000-0000-4000-8000-0000000000aa');
    });
    await waitFor(() => {
      expect(dom.queryByTestId(`notice-unread-${unread.eventId}`)).toBeNull();
    });
    expect(dom.queryByTestId(`notice-read-${unread.eventId}`)).toBeNull();
  });

  it('no button without an in-app copy or when already read', async () => {
    const none = notice(2, { inboxItemId: null });
    const done = notice(3, { inboxItemId: 'x', read: true, readAt: '2026-12-21T08:00:00Z' });
    const api = fakeApi({ sent: vi.fn().mockResolvedValue({ items: [none, done] }) });
    renderDom(createElement(NoticesScreen, { api }));
    await dom.findByTestId(`notice-${none.eventId}`);
    expect(dom.queryByTestId(`notice-read-${none.eventId}`)).toBeNull();
    expect(dom.queryByTestId(`notice-read-${done.eventId}`)).toBeNull();
    expect(dom.queryByTestId(`notice-unread-${done.eventId}`)).toBeNull();
  });

  it('a refused mark shows an alert and keeps the notice unread', async () => {
    const api = fakeApi({
      sent: vi.fn().mockResolvedValue({ items: [unread] }),
      markRead: vi.fn().mockRejectedValue(new Error('no')),
    });
    renderDom(createElement(NoticesScreen, { api }));
    fireEvent.click(await dom.findByTestId(`notice-read-${unread.eventId}`));
    expect((await dom.findByTestId('notices-read-error')).getAttribute('role')).toBe('alert');
    expect(dom.getByTestId(`notice-unread-${unread.eventId}`)).toBeTruthy();
  });
});
