import type { RecordUpstream } from '../clients/records.js';
import type { UpstreamResponse } from '../upstream.js';

/**
 * Live chat (AF15): the caller's unread count and the other side's "seen" time in a client's chat, and their read marker,
 * from conversation-service with the caller's own token (a member's or a portal contact's). conversation-service decides
 * who may (`mail.read` on the client, a contact `portal.read` on their own) and the flag `firm.live_chat` (off: 404,
 * relayed). Ids, a count and times only; nothing is logged.
 */
export class ChatStateService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly timeoutMs: number,
  ) {}

  state(token: string, clientId: string): Promise<UpstreamResponse> {
    const path = `/v1/chat/state?client=${encodeURIComponent(clientId)}`;
    return this.upstream.call('conversation', token, {
      method: 'GET',
      path,
      headers: {},
      timeoutMs: this.timeoutMs,
    });
  }

  markRead(token: string, clientId: string): Promise<UpstreamResponse> {
    const path = `/v1/chat/read?client=${encodeURIComponent(clientId)}`;
    return this.upstream.call('conversation', token, {
      method: 'POST',
      path,
      headers: {},
      timeoutMs: this.timeoutMs,
    });
  }
}
