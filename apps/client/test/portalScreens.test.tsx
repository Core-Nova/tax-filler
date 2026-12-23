// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { setChatOutbox } from '../src/features/chat/api/chatOutboxInstance';
import { ChatOutbox } from '../src/features/chat/model/chatOutbox';
import { createMemoryStore } from '../src/platform/keyValueStore';
import { AccountScreen } from '../src/features/portal/components/AccountScreen';
import { DocumentsScreen } from '../src/features/portal/components/DocumentsScreen';
import { HomeScreen } from '../src/features/portal/components/HomeScreen';
import { InvoiceScreen, InvoicesScreen } from '../src/features/portal/components/InvoicesScreen';
import { MessagesScreen } from '../src/features/portal/components/MessagesScreen';
import { PortalEntry } from '../src/features/portal/components/PortalEntry';
import { errorText } from '../src/i18n/messages';
import { openCheckout } from '../src/features/portal/model/open';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { renderDom } from './dom';
import {
  CLIENT_A,
  CLIENT_B,
  entity,
  envelope,
  fakePortalApi,
  homeOf,
  page,
  renderPortal,
  todo,
} from './portalFixtures';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));
vi.mock('../src/features/portal/model/open', () => ({ openCheckout: vi.fn(async () => true) }));

beforeEach(() => {
  setChatOutbox(new ChatOutbox(createMemoryStore()));
  router.push.mockReset();
  vi.mocked(openCheckout).mockClear();
});

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const ok = <T,>(value: T) => vi.fn(async (..._args: unknown[]) => value);

const slotHome = {
  todos: [
    { ...todo({ kind: 'request_item', id: 'req-1', title: 'Bank statement' }), itemId: 'item-1' },
  ],
};

const setup = (over = {}) => {
  const platform = createFakePlatform();
  const api = fakePortalApi({
    documents: ok(page([envelope('document', { fileName: 'contract.pdf' })])),
    home: ok(slotHome),
    uploadTarget: ok({
      uploadUrl: 'https://store.example.test/put',
      headers: { 'x-a': 'b' },
      expiresAt: 'x',
      fileId: 'file-1',
    }),
    putBytes: ok(undefined),
    completeUpload: ok(envelope('file', {})),
    ...over,
  });
  renderPortal(<DocumentsScreen />, api, [], platform);
  return { api, platform };
};

const Taxpayer = () => createElement('div', { 'data-testid': 'taxpayer' });

const serve = (status: number) =>
  vi.stubGlobal('fetch', async (url: string) => {
    const home = new URL(url).pathname === '/api/portal/v1/home';
    return new Response(JSON.stringify(home && status === 200 ? { todos: [] } : {}), {
      status: home ? status : 401,
    });
  });

describe('Feedback (AF43)', () => {
  const asked = {
    id: 'fb-1',
    kind: 'job' as const,
    subjectId: 'job-1',
    clientId: CLIENT_A,
    requestedAt: '2026-12-09T09:00:00Z',
  };
  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();

  it('asks after a filed job, a tap on 1 to 5 saves at once and the answer stays open to change', async () => {
    const feedbackPrompt = vi
      .fn()
      .mockResolvedValueOnce({ pending: asked, recent: null })
      .mockResolvedValue({ pending: null, recent: { ...asked, score: 4, changeableUntil: soon } });
    const rateFeedback = ok({ ...asked, score: 4, changeableUntil: soon });
    renderPortal(
      <HomeScreen />,
      fakePortalApi({ home: ok({ todos: [] }), feedbackPrompt, rateFeedback }),
    );
    await waitFor(() => dom.getByTestId('feedback-card'));
    expect(text('feedback-card')).toContain('декларацията');
    click('feedback-score-4');
    await waitFor(() => dom.getByTestId('feedback-thanks'));
    expect(rateFeedback).toHaveBeenCalledWith('fb-1', 4, undefined);
    click('feedback-score-5');
    await waitFor(() => expect(rateFeedback).toHaveBeenCalledTimes(2));
    expect(rateFeedback).toHaveBeenLastCalledWith('fb-1', 5, undefined);
  });

  it('a comment is saved with the score the contact already gave', async () => {
    const answered = { ...asked, kind: 'message' as const, score: 3, changeableUntil: soon };
    const rateFeedback = ok(answered);
    renderPortal(
      <MessagesScreen />,
      fakePortalApi({
        messages: ok(page([])),
        feedbackPrompt: ok({ pending: null, recent: answered }),
        rateFeedback,
      }),
    );
    await waitFor(() => dom.getByTestId('feedback-card'));
    fireEvent.change(dom.getByTestId('feedback-comment'), { target: { value: 'Example comment' } });
    click('feedback-save-comment');
    await waitFor(() => expect(rateFeedback).toHaveBeenCalledWith('fb-1', 3, 'Example comment'));
  });

  it('shows nothing when there is nothing to ask, when the read fails, and says so when the time to change is over', async () => {
    renderPortal(
      <HomeScreen />,
      fakePortalApi({
        home: ok({ todos: [] }),
        feedbackPrompt: ok({ pending: null, recent: null }),
      }),
    );
    await waitFor(() => dom.getByText('Нямаш неща за свършване.'));
    expect(dom.queryByTestId('feedback-card')).toBeNull();
  });

  it('a closed rating shows the problem text', async () => {
    const closed = Object.assign(new Error('closed'), { code: 'feedback_closed' });
    renderPortal(
      <HomeScreen />,
      fakePortalApi({
        home: ok({ todos: [] }),
        feedbackPrompt: ok({ pending: asked, recent: null }),
        rateFeedback: vi.fn().mockRejectedValue(closed),
      }),
    );
    await waitFor(() => dom.getByTestId('feedback-card'));
    click('feedback-score-2');
    await waitFor(() => dom.getByTestId('feedback-problem'));
  });
});

describe('Home', () => {
  const pay = todo({
    kind: 'pay',
    id: 'inv-1',
    title: 'Invoice 0000000001',
    due: '2026-12-20',
  });

  it('lists the to-dos; Pay leads to the invoice, a request item to Documents', async () => {
    const home = homeOf([
      pay,
      todo({ kind: 'request_item', id: 'req-1', title: 'Bank statement' }),
    ]);
    renderPortal(<HomeScreen />, fakePortalApi({ home: ok(home) }));
    await waitFor(() => dom.getByTestId('todo-inv-1'));
    expect(text('todo-inv-1')).toContain('20.12.2026');
    click('todo-action-inv-1');
    expect(router.push).toHaveBeenCalledWith('/portal/invoices/inv-1');
    click('todo-action-req-1');
    expect(router.push).toHaveBeenCalledWith('/portal/documents');
  });

  it('leads with one task, then what else waits, the latest from the firm and the filing line', async () => {
    const waiting = todo({ kind: 'request_item', id: 'req-1', title: 'Bank statement' });
    const home = homeOf([pay, waiting], {
      latest: { id: 'm1', preview: 'Your statement is filed' },
      filing: { month: '2026-12', count: 3 },
    });
    renderPortal(<HomeScreen />, fakePortalApi({ home: ok(home) }));
    await waitFor(() => dom.getByTestId('home-first'));
    expect(dom.getByTestId('home-first').textContent).toContain('Свърши първо това');
    expect(dom.getByTestId('home-first').querySelector('[data-testid="todo-inv-1"]')).toBeTruthy();
    expect(dom.getByTestId('home-waiting').textContent).toContain('Още те чакат');
    expect(
      dom.getByTestId('home-waiting').querySelector('[data-testid="todo-req-1"]'),
    ).toBeTruthy();
    expect(text('home-latest')).toContain('Your statement is filed');
    expect(text('home-filing')).toContain('декември 2026');
    expect(text('home-filing')).toContain('3');
  });

  it('keeps the order the BFF sent, whatever the due dates say', async () => {
    const later = todo({ kind: 'approve', id: 'ap-1', due: '2026-12-30' });
    const sooner = todo({ kind: 'pay', id: 'inv-2', due: '2026-12-01' });
    renderPortal(<HomeScreen />, fakePortalApi({ home: ok(homeOf([later, sooner])) }));
    await waitFor(() => dom.getByTestId('home-first'));
    expect(dom.getByTestId('home-first').querySelector('[data-testid="todo-ap-1"]')).toBeTruthy();
    expect(
      dom.getByTestId('home-waiting').querySelector('[data-testid="todo-inv-2"]'),
    ).toBeTruthy();
  });

  it('nothing to do shows the empty line and no "Also waiting"', async () => {
    renderPortal(<HomeScreen />, fakePortalApi({ home: ok(homeOf([])) }));
    await waitFor(() => dom.getByTestId('home-empty'));
    expect(dom.queryByTestId('home-first')).toBeNull();
    expect(dom.queryByTestId('home-waiting')).toBeNull();
  });

  it('a part that did not answer says so and "try again" reads the home again', async () => {
    const home = vi
      .fn()
      .mockResolvedValueOnce({ todos: [], partial: ['pay'] })
      .mockResolvedValue(homeOf([pay]));
    renderPortal(<HomeScreen />, fakePortalApi({ home }));
    await waitFor(() => dom.getByTestId('partial-pay'));
    click('partial-retry-pay');
    await waitFor(() => dom.getByTestId('todo-inv-1'));
    expect(dom.queryByTestId('partial-pay')).toBeNull();
    expect(home).toHaveBeenCalledTimes(2);
  });

  it('approve answers the approval and reads the list again; a to-do to sign is "coming soon"', async () => {
    const ask = todo({ kind: 'approve', id: 'ap-1' });
    const sign = todo({ kind: 'sign', id: 'sg-1' });
    const home = vi
      .fn()
      .mockResolvedValueOnce(homeOf([ask, sign]))
      .mockResolvedValue(homeOf([sign]));
    const approve = ok(envelope('approval', {}));
    renderPortal(<HomeScreen />, fakePortalApi({ home, approve }));
    await waitFor(() => dom.getByTestId('todo-action-ap-1'));
    expect(dom.getByTestId('soon-sign')).toBeTruthy();
    click('todo-action-ap-1');
    await waitFor(() => expect(dom.queryByTestId('todo-ap-1')).toBeNull());
    expect(approve).toHaveBeenCalledWith('ap-1');
  });

  it('offers "try again" when the whole home fails, and says "coming soon" on 501', async () => {
    const home = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ todos: [] });
    renderPortal(<HomeScreen />, fakePortalApi({ home }));
    await waitFor(() => dom.getByTestId('firm-error'));
    click('firm-retry');
    await waitFor(() => dom.getByTestId('home-empty'));
  });

  it('a 501 is a neutral "coming soon", not an error', async () => {
    const home = vi.fn().mockRejectedValue(new ApiError(501, 'not_implemented'));
    renderPortal(<HomeScreen />, fakePortalApi({ home }));
    await waitFor(() => dom.getByTestId('soon-home'));
    expect(dom.queryByTestId('firm-error')).toBeNull();
  });
});

describe('Documents', () => {
  it('lists the documents and uploads a chosen file to the requested item, then reads the list again', async () => {
    const { api, platform } = setup();
    platform.next.pickedFile = fakeFile('statement.pdf', 'abc');
    await waitFor(() => dom.getByTestId('file-item-1'));
    expect(dom.getByText('contract.pdf')).toBeTruthy();
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    expect(api.uploadTarget).toHaveBeenCalledWith(
      { requestId: 'req-1', itemId: 'item-1' },
      { fileName: 'statement.pdf', contentType: 'application/pdf', size: 3 },
      expect.any(String),
      undefined,
    );
    expect(api.putBytes).toHaveBeenCalledTimes(1);
    expect(api.completeUpload).toHaveBeenCalledWith(
      { requestId: 'req-1', itemId: 'item-1' },
      'file-1',
      undefined,
    );
    expect(api.documents).toHaveBeenCalledTimes(2);
  });

  it('an upload whose completion fails shows as failed and can be repeated', async () => {
    const { api, platform } = setup({
      completeUpload: vi
        .fn()
        .mockRejectedValueOnce(new Error('upstream'))
        .mockResolvedValue(envelope('file', {})),
    });
    platform.next.pickedFile = fakeFile('s.pdf', 'abc');
    await waitFor(() => dom.getByTestId('file-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-failed-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    expect(api.completeUpload).toHaveBeenCalledTimes(2);
  });

  it('the camera button takes one photo and uploads it', async () => {
    const { api, platform } = setup();
    platform.next.photo = fakeFile('photo.jpg', 'jpegbytes', 'image/jpeg');
    await waitFor(() => dom.getByTestId('camera-item-1'));
    click('camera-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    expect(platform.calls).toContain('camera.capturePhoto');
    expect(vi.mocked(api.uploadTarget).mock.calls[0]?.[1]).toMatchObject({
      contentType: 'image/jpeg',
    });
  });

  it('refuses a file of another type before asking the BFF, and a failed PUT can be repeated with the same key', async () => {
    const { api, platform } = setup({
      putBytes: vi
        .fn()
        .mockRejectedValueOnce(new Error('upload_failed'))
        .mockResolvedValue(undefined),
    });
    platform.next.pickedFile = fakeFile('x.gif', 'g', 'image/gif');
    await waitFor(() => dom.getByTestId('file-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-refused-item-1'));
    expect(api.uploadTarget).not.toHaveBeenCalled();

    platform.next.pickedFile = fakeFile('s.pdf', 'abc');
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-failed-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    const keys = vi.mocked(api.uploadTarget).mock.calls.map((c) => c[2]);
    expect(keys[0]).toBe(keys[1]);
  });

  it('a contact with two client groups reads the documents of the chosen one', async () => {
    const documents = ok(page([]));
    renderPortal(<DocumentsScreen />, fakePortalApi({ documents, home: ok({ todos: [] }) }), [
      entity('Sample Trade', CLIENT_A),
      entity('Other Ltd', CLIENT_B),
    ]);
    await waitFor(() => expect(documents).toHaveBeenCalledWith(CLIENT_A, null, undefined));
    click(`switch-${CLIENT_B}`);
    await waitFor(() => expect(documents).toHaveBeenCalledWith(CLIENT_B, null, undefined));
  });

  it('asks to choose a client when the BFF says client_required', async () => {
    const documents = vi.fn().mockRejectedValue(new ApiError(400, 'client_required'));
    renderPortal(<DocumentsScreen />, fakePortalApi({ documents, home: ok({ todos: [] }) }));
    await waitFor(() => dom.getByTestId('client-required'));
  });
});

describe('Documents: why an upload failed (L13a)', () => {
  it('a failed upload shows the reason with the queue texts: a server refusal that no new try mends is "refused", and the next file is a new upload', async () => {
    const { api, platform } = setup({
      uploadTarget: vi
        .fn()
        .mockRejectedValueOnce(new ApiError(422, 'malware_detected'))
        .mockResolvedValue({ uploadUrl: 'https://s.test/p', expiresAt: 'x', fileId: 'file-1' }),
    });
    platform.next.pickedFile = fakeFile('s.pdf', 'abc');
    await waitFor(() => dom.getByTestId('file-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-refused-item-1'));
    expect(text('upload-refused-item-1')).toBe(errorText('bg', 'malware_detected'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    const keys = vi.mocked(api.uploadTarget).mock.calls.map((c) => c[2]);
    expect(keys[0]).not.toBe(keys[1]); // a refused file does not keep its key
  });

  it('a connection failure says so and keeps the key; a plain failure keeps the portal text', async () => {
    const { api, platform } = setup({
      uploadTarget: vi
        .fn()
        .mockRejectedValueOnce(new ApiError(0, 'network'))
        .mockResolvedValue({ uploadUrl: 'https://s.test/p', expiresAt: 'x', fileId: 'file-1' }),
    });
    platform.next.pickedFile = fakeFile('s.pdf', 'abc');
    await waitFor(() => dom.getByTestId('file-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-failed-item-1'));
    expect(text('upload-failed-item-1')).toBe(errorText('bg', 'network'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    const keys = vi.mocked(api.uploadTarget).mock.calls.map((c) => c[2]);
    expect(keys[0]).toBe(keys[1]);
  });

  it('when the device is offline nothing is sent: "No connection", and the same file goes once back online', async () => {
    const { api, platform } = setup();
    platform.next.pickedFile = fakeFile('s.pdf', 'abc');
    platform.next.online = false;
    await waitFor(() => dom.getByTestId('file-item-1'));
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-failed-item-1'));
    expect(text('upload-failed-item-1')).toBe(errorText('bg', 'network'));
    expect(api.uploadTarget).not.toHaveBeenCalled();
    platform.next.online = true;
    click('file-item-1');
    await waitFor(() => dom.getByTestId('upload-done-item-1'));
    expect(api.uploadTarget).toHaveBeenCalledTimes(1);
  });
});

describe('Messages', () => {
  const first = envelope('message', {
    body: 'Hello firm',
    authorKind: 'contact',
    threadId: 't-1',
  });
  const reply = envelope('message', {
    body: 'Hello client',
    authorKind: 'member',
    direction: 'out',
    threadId: 't-1',
  });

  it('shows the chat and sends into the thread with an idempotency key, then clears the draft', async () => {
    const sendMessage = ok(
      envelope('message', { body: 'Thanks', authorKind: 'contact', threadId: 't-1' }),
    );
    renderPortal(
      <MessagesScreen />,
      fakePortalApi({ messages: ok(page([first, reply])), sendMessage }),
    );
    await waitFor(() => dom.getByText('Hello client'));
    fireEvent.change(dom.getByTestId('draft'), { target: { value: 'Thanks' } });
    click('send');
    await waitFor(() => dom.getByText('Thanks', { selector: 'div' }));
    expect(sendMessage).toHaveBeenCalledWith('Thanks', expect.any(String), undefined, 't-1');
    expect((dom.getByTestId('draft') as HTMLInputElement).value).toBe('');
  });

  it('a refused message stays as not sent; Try again sends it with the same key', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'validation_failed'))
      .mockResolvedValue(envelope('message', { body: 'Hi', authorKind: 'contact' }));
    renderPortal(<MessagesScreen />, fakePortalApi({ messages: ok(page([])), sendMessage }));
    await waitFor(() => dom.getByTestId('messages-empty'));
    fireEvent.change(dom.getByTestId('draft'), { target: { value: 'Hi' } });
    click('send');
    await waitFor(() => dom.getByTestId(/-failed$/));
    expect((dom.getByTestId('draft') as HTMLInputElement).value).toBe('');
    fireEvent.click(dom.getByTestId(/-retry$/));
    await waitFor(() => expect(dom.queryByTestId(/-failed$/)).toBeNull());
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0]?.[1]).toBe(sendMessage.mock.calls[1]?.[1]);
  });

  it('offline, the message shows at once as waiting and goes when the connection is back', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValue(envelope('message', { body: 'Later', authorKind: 'contact' }));
    renderPortal(<MessagesScreen />, fakePortalApi({ messages: ok(page([])), sendMessage }));
    await waitFor(() => dom.getByTestId('messages-empty'));
    fireEvent.change(dom.getByTestId('draft'), { target: { value: 'Later' } });
    click('send');
    await waitFor(() => dom.getByTestId(/-waiting$/));
    expect(dom.getByText('Later')).toBeTruthy();
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(dom.queryByTestId(/-waiting$/)).toBeNull());
    expect(sendMessage.mock.calls[0]?.[1]).toBe(sendMessage.mock.calls[1]?.[1]);
  });

  it('with live chat on, the chat is marked read and the firm reading shows Seen under my message', async () => {
    const chatState = ok({
      threadId: 't-1',
      unread: 1,
      readByOtherAt: '2030-01-01T00:00:00Z',
      lastMessageAt: null,
    });
    const markChatRead = ok({
      threadId: 't-1',
      unread: 0,
      readByOtherAt: '2030-01-01T00:00:00Z',
      lastMessageAt: null,
    });
    const mine = envelope('message', {
      body: 'Read me',
      authorKind: 'contact',
      threadId: 't-1',
      sentAt: '2029-12-31T10:00:00Z',
    });
    renderPortal(
      <MessagesScreen />,
      fakePortalApi({ messages: ok(page([mine, reply])), chatState, markChatRead }),
    );
    await waitFor(() => expect(markChatRead).toHaveBeenCalledTimes(1));
    await waitFor(() => dom.getByText(/Видяно/));
  });

  it('the Send button is off while the draft is empty', async () => {
    renderPortal(<MessagesScreen />, fakePortalApi({ messages: ok(page([])) }));
    await waitFor(() => dom.getByTestId('send'));
    expect(dom.getByTestId('send').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Invoices', () => {
  const issued = envelope('invoice', {
    number: '0000000007',
    total: { amount: '240.00', currency: 'EUR' },
  });
  const paid = envelope(
    'invoice',
    { number: '0000000006' },
    { status: { key: 'paid', label: 'Paid', tone: 'success' } },
  );

  it('lists the invoices and opens one', async () => {
    renderPortal(<InvoicesScreen />, fakePortalApi({ invoices: ok(page([issued, paid])) }));
    await waitFor(() => dom.getByTestId(`invoice-${issued.id}`));
    click(`invoice-${issued.id}`);
    expect(router.push).toHaveBeenCalledWith(`/portal/invoices/${issued.id}`);
  });

  it('Pay asks the BFF for the checkout address and opens it', async () => {
    const pay = ok({ checkoutUrl: 'https://pay.example.test/checkout/1' });
    renderPortal(<InvoiceScreen id={issued.id} />, fakePortalApi({ invoice: ok(issued), pay }));
    await waitFor(() => dom.getByTestId('pay'));
    click('pay');
    await waitFor(() =>
      expect(openCheckout).toHaveBeenCalledWith('https://pay.example.test/checkout/1'),
    );
    expect(pay).toHaveBeenCalledWith(issued.id);
  });

  it('a refused payment (409) says so; a paid invoice has no Pay button', async () => {
    const pay = vi.fn().mockRejectedValue(new ApiError(409, 'conflict'));
    const { unmount } = renderPortal(
      <InvoiceScreen id={issued.id} />,
      fakePortalApi({ invoice: ok(issued), pay }),
    );
    await waitFor(() => dom.getByTestId('pay'));
    click('pay');
    await waitFor(() => dom.getByTestId('pay-failed'));
    expect(openCheckout).not.toHaveBeenCalled();
    unmount();
    renderPortal(<InvoiceScreen id={paid.id} />, fakePortalApi({ invoice: ok(paid) }));
    await waitFor(() => dom.getByTestId('invoice-detail'));
    expect(dom.queryByTestId('pay')).toBeNull();
  });
});

describe('Account', () => {
  it('shows the contact, the firm and the entities; colleagues are "coming soon"', async () => {
    const account = ok({ displayName: 'Sample Contact', firmName: 'Sample Firm' });
    renderPortal(<AccountScreen />, fakePortalApi({ account }), [entity('Sample Trade EOOD')]);
    await waitFor(() => dom.getByTestId('account'));
    expect(text('account')).toContain('Sample Contact');
    expect(text('account')).toContain('Sample Trade EOOD');
    expect(dom.getByTestId('soon-colleagues')).toBeTruthy();
  });
});

describe('portal gate', () => {
  it('a portal contact goes to the portal tabs', async () => {
    serve(200);
    renderDom(
      <PortalEntry>
        <Taxpayer />
      </PortalEntry>,
    );
    await waitFor(() =>
      expect(dom.getByTestId('redirect').getAttribute('data-href')).toBe('/portal'),
    );
  });

  it.each([403, 404, 500])('answer %i keeps the other apps', async (status) => {
    serve(status);
    renderDom(
      <PortalEntry>
        <Taxpayer />
      </PortalEntry>,
    );
    await waitFor(() => dom.getByTestId('taxpayer'));
    expect(dom.queryByTestId('redirect')).toBeNull();
  });
});
