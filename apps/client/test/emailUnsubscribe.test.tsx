// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnsubscribeScreen } from '../src/features/emailLink/UnsubscribeScreen';
import { renderDom } from './dom';

const TOKEN = 'YWJj.ZGVm';
type Answer = { status: number; body: unknown };
let calls: { url: string; body: unknown }[];

/** The BFF answers by path: the view and the stop route each get their own answer. */
const answer = (byPath: Record<string, Answer>) =>
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ url, body });
    const path = new URL(url, 'http://app.test').pathname;
    const found = byPath[path] ?? { status: 500, body: {} };
    return Promise.resolve(
      new Response(JSON.stringify(found.body), {
        status: found.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });

const VIEW = '/api/v1/email/unsubscribe/view';
const STOP = '/api/v1/email/unsubscribe';
const sentTo = (path: string) =>
  calls.filter((c) => new URL(c.url, 'http://app.test').pathname === path);

describe('the page of the unsubscribe link in e-mail (U11)', () => {
  beforeEach(() => {
    calls = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it('names the category on opening without changing anything, and stops the mail on the button', async () => {
    answer({
      [VIEW]: { status: 200, body: { category: 'reminders', subscribed: true } },
      [STOP]: { status: 200, body: { category: 'reminders', subscribed: false } },
    });
    renderDom(<UnsubscribeScreen token={TOKEN} />);
    await waitFor(() => dom.getByTestId('unsub-subscribed'));
    expect(dom.getByTestId('unsub-subscribed').textContent).toContain('Напомняния');
    expect(sentTo(VIEW)).toHaveLength(1);
    expect(sentTo(VIEW)[0]?.body).toEqual({ token: TOKEN });
    expect(sentTo(STOP)).toHaveLength(0);

    fireEvent.click(dom.getByTestId('unsub-stop'));
    await waitFor(() => dom.getByTestId('unsub-done'));
    expect(dom.getByTestId('unsub-done').textContent).toContain('повече няма да получаваш');
    expect(sentTo(STOP)).toHaveLength(1);
    expect(sentTo(STOP)[0]?.body).toEqual({ token: TOKEN });
    // security and service mail is said to stay
    expect(dom.getByTestId('unsub-kept').textContent).toContain('сигурност');
  });

  it('says so when the category is already off and offers no button', async () => {
    answer({ [VIEW]: { status: 200, body: { category: 'digest', subscribed: false } } });
    renderDom(<UnsubscribeScreen token={TOKEN} />);
    await waitFor(() => dom.getByTestId('unsub-done'));
    expect(dom.getByTestId('unsub-done').textContent).toContain('Вече не получаваш');
    expect(dom.getByTestId('unsub-done').textContent).toContain('Дневен преглед');
    expect(dom.queryByTestId('unsub-stop')).toBeNull();
  });

  it('says why a link does not work: a bad or expired token, and the feature switched off', async () => {
    answer({ [VIEW]: { status: 400, body: { code: 'invalid_token', status: 400 } } });
    const first = renderDom(<UnsubscribeScreen token={TOKEN} />);
    await waitFor(() => dom.getByTestId('unsub-failed'));
    expect(dom.getByTestId('unsub-failed').textContent).toContain('не е валидна');
    first.unmount();

    answer({ [VIEW]: { status: 404, body: { code: 'not_found', status: 404 } } });
    renderDom(<UnsubscribeScreen token={TOKEN} />);
    await waitFor(() => dom.getByTestId('unsub-failed'));
    expect(dom.getByTestId('unsub-failed').textContent).toContain('още не е включено');
  });

  it('sends nothing without a token', async () => {
    answer({});
    renderDom(<UnsubscribeScreen token={undefined} />);
    await waitFor(() => dom.getByTestId('unsub-failed'));
    expect(calls.filter((c) => c.url.includes('/email/unsubscribe'))).toHaveLength(0);
  });
});
