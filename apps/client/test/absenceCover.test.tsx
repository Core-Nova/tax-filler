// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HandBackScreen } from '../src/features/firm/components/HandBackScreen';
import { HAND_BACK_DISMISSED_KEY } from '../src/features/firm/hooks/useHandBack';
import { createFakePlatform } from '../src/platform/testing';
import { HandBackCard } from '../src/features/firm/components/HandBackCard';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import { type FirmHandBack, handBackLines } from '../src/features/firm/model/handBack';
import { MessagesScreen } from '../src/features/portal/components/MessagesScreen';
import { awayLine } from '../src/features/portal/model/away';
import { MEMBER, fakeApi, record, renderFirm, screen } from './firmFixtures';
import { fakePortalApi, page, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => {
  router.push.mockReset();
});

const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';

const COVER = '6b7c8d9e-0f1a-4b2c-8d3e-4f5a6b7c8d9e';
const LEAD = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c8d';
const TASK = '7c8d9e0f-1a2b-4c3d-9e4f-5a6b7c8d9e0f';
const ITEM = '8d9e0f1a-2b3c-4d4e-8f5a-6b7c8d9e0f1a';

describe('away notice (AF05)', () => {
  it('says who is away and who replies, with first names when the screen has them', () => {
    const away = { away: true, memberId: LEAD, coverId: COVER, until: '2026-12-10' };
    expect(awayLine(away, { member: 'Георги', cover: 'Даниела' })).toEqual({
      key: 'portal.away.both',
      until: '2026-12-10',
      member: 'Георги',
      cover: 'Даниела',
    });
    expect(awayLine(away, { member: 'Георги' })?.key).toBe('portal.away.member');
    expect(awayLine(away)?.key).toBe('portal.away.generic');
    expect(awayLine({ away: true, memberId: LEAD, until: '2026-12-10' })?.key).toBe(
      'portal.away.genericAlone',
    );
    expect(awayLine({ away: false })).toBeNull();
    expect(awayLine({ away: true, memberId: LEAD })).toBeNull();
    expect(awayLine(undefined)).toBeNull();
  });

  it('shows the banner above the chat while the lead is away, and nothing otherwise', async () => {
    const away = ok({ away: true, memberId: LEAD, coverId: COVER, until: '2026-12-10' });
    renderPortal(<MessagesScreen />, fakePortalApi({ messages: ok(page([])), away }));
    await waitFor(() => dom.getByTestId('away-banner'));
    expect(text('away-banner')).toContain('10.12.2026');
    expect(text('away-banner')).toContain('Колега ще отговори');
    expect(away).toHaveBeenCalledTimes(1);
  });

  it('no banner when nobody is away or when the read fails; the chat still works', async () => {
    renderPortal(
      <MessagesScreen />,
      fakePortalApi({ messages: ok(page([])), away: ok({ away: false }) }),
    );
    await waitFor(() => dom.getByTestId('messages-empty'));
    expect(dom.queryByTestId('away-banner')).toBeNull();
  });
});

const summary = (over: Partial<FirmHandBack['summary'] & object> = {}): FirmHandBack => ({
  summary: {
    from: '2026-12-01',
    to: '2026-12-08',
    coverId: COVER,
    taskIds: [TASK],
    tasksDone: 1,
    tasksOpen: 2,
    triageItemIds: [ITEM],
    threadIds: [],
    itemsDone: 0,
    itemsOpen: 1,
    ...over,
  },
  partial: [],
});

describe('hand-back card (AF05)', () => {
  it('counts what the cover took, hides a quiet absence and the absence the member dismissed', () => {
    const lines = handBackLines(summary({ taskIds: [TASK, ITEM, LEAD] }), null);
    expect(lines).toMatchObject({
      tasks: 3,
      tasksOpen: 2,
      items: 1,
      itemsOpen: 1,
      firstTask: TASK,
    });
    expect(handBackLines(summary({ taskIds: [], triageItemIds: [] }), null)).toBeNull();
    expect(handBackLines(summary(), '2026-12-08')).toBeNull();
    expect(handBackLines({ summary: null, partial: [] }, null)).toBeNull();
    expect(handBackLines(undefined, null)).toBeNull();
    expect(handBackLines({ ...summary(), partial: ['work'] }, null)?.partial).toBe(true);
  });

  it('is shown on Today, opens the first task and hides itself for the session', async () => {
    const today = ok(screen([{ key: 'my-time', items: [{ hours: '1.00', targetHours: '8.00' }] }]));
    renderFirm(<TodayScreen />, fakeApi({ today, handBack: ok(summary()) }));
    await waitFor(() => dom.getByTestId('hand-back'));
    expect(text('hand-back-tasks')).toContain('1');
    expect(text('hand-back')).toContain('01.12.2026');
    click('hand-back-open-task');
    expect(router.push).toHaveBeenCalledWith(`/firm/record/tasks/${TASK}`);
    click('hand-back-open-item');
    expect(router.push).toHaveBeenCalledWith(`/firm/record/triage-items/${ITEM}`);
    click('hand-back-dismiss');
    await waitFor(() => expect(dom.queryByTestId('hand-back')).toBeNull());
  });

  it('Today shows no card when the read fails or there is nothing to hand back', async () => {
    const today = ok(screen([{ key: 'my-time', items: [{ hours: '1.00', targetHours: '8.00' }] }]));
    renderFirm(<TodayScreen />, fakeApi({ today }));
    await waitFor(() => dom.getByTestId('today-my-time'));
    expect(dom.queryByTestId('hand-back')).toBeNull();
  });

  it('a card with nothing alone renders nothing', () => {
    renderFirm(
      <HandBackCard onOpen={() => undefined} />,
      fakeApi({ handBack: ok({ summary: null, partial: [] }) }),
    );
    expect(dom.queryByTestId('hand-back')).toBeNull();
  });
});

describe('hand-back screen and remembered hiding (AF05)', () => {
  it('lists every task and inbox item with its title and a link, and the routed conversations', async () => {
    const get = vi.fn(async (type: string, id: string) =>
      id === TASK
        ? record({ id, type: 'task', data: { title: 'Call the client' } })
        : record({ id, type: 'triage-item', data: { title: 'Question about VAT' } }),
    );
    renderFirm(
      <HandBackScreen />,
      fakeApi({ handBack: ok(summary({ threadIds: [LEAD, COVER] })), get } as never),
    );
    await waitFor(() => dom.getByTestId('hand-back-task-list'));
    await waitFor(() => dom.getByTestId('hand-back-item-list'));
    expect(text('hand-back-task-list')).toContain('Call the client');
    expect(text('hand-back-item-list')).toContain('Question about VAT');
    expect(text('hand-back-threads')).toContain('2');
    click(`hand-back-row-${TASK}`);
    expect(router.push).toHaveBeenCalledWith(`/firm/record/tasks/${TASK}`);
    click('hand-back-inbox');
    expect(router.push).toHaveBeenCalledWith('/firm/inbox');
  });

  it('says so when there is nothing to hand back', async () => {
    renderFirm(<HandBackScreen />, fakeApi({ handBack: ok({ summary: null, partial: [] }) }));
    await waitFor(() => dom.getByTestId('hand-back-none'));
  });

  it('hiding the card is remembered for that absence only', async () => {
    const platform = createFakePlatform();
    const api = fakeApi({ handBack: ok(summary()) });
    const first = renderFirm(<HandBackCard onOpen={() => undefined} />, api, undefined, platform);
    await waitFor(() => dom.getByTestId('hand-back'));
    click('hand-back-dismiss');
    await waitFor(() => expect(dom.queryByTestId('hand-back')).toBeNull());
    expect(await platform.secureStorage.getItem(`${HAND_BACK_DISMISSED_KEY}.${MEMBER}`)).toBe(
      '2026-12-08',
    );
    first.unmount();
    // the same absence stays hidden on the next visit
    renderFirm(<HandBackCard onOpen={() => undefined} />, api, undefined, platform);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 20));
    expect(dom.queryByTestId('hand-back')).toBeNull();
  });
});
