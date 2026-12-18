import type { BffFirmApi, RecordEnvelope } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import type { Api } from '../../../api/client';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';

/** The part of `Api` the inbox tools use; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

const BASE = '/api/firm/v1';
const READ = { retries: 0 } as const;

/** The firm's inbox settings (`GET /inbox/settings`); a 404 means the inbox tools are off for the firm. */
export type InboxSettings = BffFirmApi.components['schemas']['InboxSettings'];

export const inboxSettingsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.firmInbox.settings(),
    queryFn: () => api.request<InboxSettings>('GET', `${BASE}/inbox/settings`, undefined, READ),
    staleTime: STALE_MS.list,
    retry: false,
  });

/** The firm's live canned replies (snippets of conversation-service): name and body, `{{client}}` filled in by the app. */
export interface CannedReply {
  id: string;
  name: string;
  body: string;
}

export const cannedRepliesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.firmInbox.canned(),
    queryFn: async (): Promise<CannedReply[]> => {
      const page = await api.request<{ items: RecordEnvelope[] }>(
        'GET',
        `${BASE}/templates?kind=snippet&status=live&sort=name&limit=100`,
        undefined,
        READ,
      );
      return page.items.flatMap((item) => {
        const data = item.data as { name?: unknown; body?: unknown };
        return typeof data.name === 'string' && typeof data.body === 'string'
          ? [{ id: item.id, name: data.name, body: data.body }]
          : [];
      });
    },
    staleTime: STALE_MS.list,
  });

/** The writes of the inbox tools. */
export const inboxCalls = (api: Requester) => ({
  saveSettings: (settings: InboxSettings) =>
    api.request<InboxSettings>('PUT', `${BASE}/inbox/settings`, settings),
  /** A reply to the item's thread (`POST /messages`): the client sees it; internal notes never go this way. */
  reply: (threadId: string, body: string, key: string) =>
    api.request<RecordEnvelope>(
      'POST',
      `${BASE}/messages`,
      { threadId, body },
      { idempotencyKey: key },
    ),
});

/** A conversation thread as the BFF labels it (AF13): the states are there only while the firm's `firm.thread_states` is on. */
export const threadQuery = (api: Requester, threadId: string) =>
  queryOptions({
    queryKey: queryKeys.firmInbox.thread(threadId),
    queryFn: () =>
      api.request<RecordEnvelope>('GET', `${BASE}/threads/${threadId}`, undefined, READ),
    staleTime: STALE_MS.list,
    retry: false,
  });

/** The messages of one thread, for their attachment links. */
export const threadMessagesQuery = (api: Requester, threadId: string, enabled: boolean) =>
  queryOptions({
    queryKey: queryKeys.firmInbox.threadMessages(threadId),
    queryFn: () =>
      api.request<{ items: RecordEnvelope[] }>(
        'GET',
        `${BASE}/messages?thread=${threadId}&limit=100`,
        undefined,
        READ,
      ),
    enabled,
    staleTime: STALE_MS.list,
  });

/** The caller's own read marker of a thread (`POST /threads/{id}/read|unread`). */
export const threadCalls = (api: Requester) => ({
  mark: (threadId: string, read: boolean) =>
    api.request<RecordEnvelope>(
      'POST',
      `${BASE}/threads/${threadId}/${read ? 'read' : 'unread'}`,
      {},
    ),
});
