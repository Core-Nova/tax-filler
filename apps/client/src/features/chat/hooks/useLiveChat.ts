import type { RecordEnvelope, RecordPage } from '@taxfiller/api-types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { useLiveRefresh } from '../../firm/hooks/FirmLive';
import { useLoad } from '../../firm/hooks/useLoad';
import type { LiveEvent } from '../../firm/model/live';
import type { ChatState } from '../model/types';
import {
  type ChatSide,
  lineOf,
  queuedLines,
  sendable,
  threadOf,
  withSeen,
} from '../model/chatLines';
import { useChatOutbox } from './useChatOutbox';

/** One chat as a screen reads and writes it: a portal contact's with their firm, or a member's with a client. */
export interface ChatSource {
  /** Which chat (the outbox keeps messages per chat): `portal:<client>` or `firm:<client>`. */
  scope: string;
  side: ChatSide;
  list(): Promise<RecordPage>;
  send(body: string, key: string, threadId?: string): Promise<RecordEnvelope>;
  /** AF15 (`firm.live_chat`): unread count and "seen"; rejects (404) while the firm has it off. */
  state(): Promise<ChatState>;
  markRead(): Promise<ChatState>;
}

const LIVE_TYPES = ['chat', 'message'] as const;

/** The server's page plus the messages this screen sent that the page does not show yet (a refresh still on its way). */
function merged(page: RecordEnvelope[], sent: RecordEnvelope[]): RecordEnvelope[] {
  const known = new Set(page.map((r) => r.id));
  return [...page, ...sent.filter((r) => !known.has(r.id))];
}

/**
 * Reads the chat state and moves the caller's read marker whenever there is something unread on screen. A firm with
 * live chat off (404) leaves the state null: no counts, no "seen", the chat works as before.
 */
function useChatState(source: ChatSource) {
  const [state, setState] = useState<ChatState | null>(null);
  const latest = useRef(source);
  latest.current = source;

  const load = useCallback(() => {
    latest.current
      .state()
      .then(setState)
      .catch(() => setState(null));
  }, []);

  useEffect(load, [load, source.scope]);

  const unread = state?.unread ?? 0;
  useEffect(() => {
    if (unread === 0) return;
    latest.current
      .markRead()
      .then(setState)
      .catch(() => undefined);
  }, [unread]);

  return { state, reload: load };
}

/**
 * Live chat (AF15) for one chat: the messages, the caller's offline queue with optimistic bubbles, the other side's
 * "seen", and a refresh whenever the chat changes (`chat.changed` on the event stream, or every 30 seconds where no
 * stream opens). The thread is narrowed to the chat's own once known.
 */
export function useLiveChat(source: ChatSource) {
  const auth = useAuth();
  const { lang } = useI18n();
  const userId = auth.state.status === 'signedIn' ? auth.state.me.id : 'anonymous';
  const { state: load, reload } = useLoad(() => source.list(), `${lang}|${source.scope}`);
  const chat = useChatState(source);
  const [sent, setSent] = useState<RecordEnvelope[]>([]);
  const records = useMemo(
    () => merged(load.status === 'ready' ? load.data.items : [], sent),
    [load, sent],
  );
  const thread = useRef<string | undefined>(undefined);
  thread.current = threadOf(records) ?? chat.state?.threadId ?? undefined;
  const [draft, setDraft] = useState('');

  const reloadState = chat.reload;
  const refresh = useCallback(() => {
    reload();
    reloadState();
  }, [reload, reloadState]);

  const outbox = useChatOutbox(
    userId,
    source.scope,
    async (body, key) => {
      const made = await source.send(body, key, thread.current);
      setSent((prev) => [...prev, made]);
    },
    refresh,
  );

  const accept = useCallback(
    (event: LiveEvent) =>
      !thread.current || event.type !== 'chat.changed' || event.id === thread.current,
    [],
  );
  useLiveRefresh(refresh, LIVE_TYPES, accept);

  const send = useCallback(async () => {
    const body = sendable(draft);
    if (!body) return;
    setDraft('');
    await outbox.write(body);
  }, [draft, outbox]);

  const lines = withSeen(
    [...records.map((r) => lineOf(r, source.side)), ...queuedLines(outbox.queued, outbox.inFlight)],
    chat.state?.readByOtherAt,
  );
  return {
    state: load,
    reload: refresh,
    lines,
    draft,
    setDraft,
    send,
    retry: outbox.retry,
    remove: outbox.remove,
    unread: chat.state?.unread ?? 0,
  };
}
