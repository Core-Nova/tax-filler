// @vitest-environment jsdom
// A full chat outbox: the new message shows as not sent (Retry / Remove) and nothing older is lost.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setChatOutbox } from '../src/features/chat/api/chatOutboxInstance';
import { useChatOutbox } from '../src/features/chat/hooks/useChatOutbox';
import {
  ChatOutbox,
  MAX_OUTBOX_MESSAGES,
  type QueuedMessage,
} from '../src/features/chat/model/chatOutbox';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';

const filler = (n: number): QueuedMessage => ({
  localId: `old-${n}`,
  key: `old-key-${n}`,
  userId: 'u-1',
  scope: 'portal:c-1',
  body: 'ok',
  createdAt: '2026-12-09T10:00:00Z',
  failed: 'validation_failed', // refused ones stay, so they fill the outbox without being sent
});

afterEach(() => setChatOutbox(undefined));

describe('chat outbox when full', () => {
  it('shows the refused message as not sent, keeps the older ones, and retries when there is room', async () => {
    const outbox = new ChatOutbox(createMemoryStore());
    for (let i = 1; i <= MAX_OUTBOX_MESSAGES; i++) await outbox.add(filler(i));
    setChatOutbox(outbox);
    const send = vi.fn(async () => undefined);
    const { result } = renderHook(() => useChatOutbox('u-1', 'portal:c-1', send, () => undefined));
    await waitFor(() => expect(result.current.queued).toHaveLength(MAX_OUTBOX_MESSAGES));

    await act(async () => result.current.write('Ново съобщение'));
    const last = result.current.queued.at(-1);
    expect(result.current.queued).toHaveLength(MAX_OUTBOX_MESSAGES + 1);
    expect(last?.body).toBe('Ново съобщение');
    expect(last?.failed).toBe('outbox_full');
    expect(await outbox.all()).toHaveLength(MAX_OUTBOX_MESSAGES);
    expect(send).not.toHaveBeenCalled();

    await act(async () => result.current.retry(last!.localId)); // still full: stays refused
    expect(result.current.queued.at(-1)?.failed).toBe('outbox_full');

    await act(async () => result.current.remove('old-1'));
    await act(async () => result.current.retry(last!.localId));
    expect(send).toHaveBeenCalledWith('Ново съобщение', last!.key);
    await waitFor(() =>
      expect(result.current.queued.some((q) => q.failed === 'outbox_full')).toBe(false),
    );
  });

  it('remove forgets a refused message', async () => {
    const outbox = new ChatOutbox(createMemoryStore());
    for (let i = 1; i <= MAX_OUTBOX_MESSAGES; i++) await outbox.add(filler(i));
    setChatOutbox(outbox);
    const { result } = renderHook(() =>
      useChatOutbox(
        'u-1',
        'portal:c-1',
        vi.fn(async () => undefined),
        () => undefined,
      ),
    );
    await act(async () => result.current.write('Друго'));
    const id = result.current.queued.at(-1)!.localId;
    await act(async () => result.current.remove(id));
    expect(result.current.queued).toHaveLength(MAX_OUTBOX_MESSAGES);
  });
});
