import type { RecordEnvelope, RecordPage } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import type { ChatState } from '../model/types';

type Requester = Pick<Api, 'request'>;

const BASE = '/api/firm/v1';
const READ = { retries: 0 } as const;

/**
 * The firm side of a client's chat (AF15): the chat's messages (`messages` records of the client), a member's message
 * into it, and the member's unread count and read marker (`/clients/{id}/chat`, 404 while `firm.live_chat` is off).
 */
export const firmChatCalls = (api: Requester, clientId: string) => {
  const client = encodeURIComponent(clientId);
  return {
    list: () =>
      api.request<RecordPage>(
        'GET',
        `${BASE}/messages?client=${client}&limit=100`,
        undefined,
        READ,
      ),
    send: (body: string, key: string, threadId?: string) =>
      api.request<RecordEnvelope>(
        'POST',
        `${BASE}/messages`,
        threadId ? { threadId, body } : { clientId, body },
        { idempotencyKey: key },
      ),
    state: () => api.request<ChatState>('GET', `${BASE}/clients/${client}/chat`, undefined, READ),
    markRead: () => api.request<ChatState>('POST', `${BASE}/clients/${client}/chat/read`),
  };
};
