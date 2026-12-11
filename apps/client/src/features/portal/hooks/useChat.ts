import { useCallback, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { useI18n } from '../../../providers';
import { chatOf, sendable, threadOf } from '../model/messages';
import type { RecordEnvelope } from '../model/types';
import { usePortal } from './PortalProvider';
import { useLoad } from '../../firm/hooks/useLoad';

/** The chat with the firm: the thread, the draft and sending (a failed send keeps the draft and its key). */
export function useChat() {
  const { api, client } = usePortal();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.messages(client), `${lang}|${client ?? ''}`);
  const [sent, setSent] = useState<RecordEnvelope[]>([]);
  const [draft, setDraft] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);

  const records = state.status === 'ready' ? [...state.data.items, ...sent] : [];

  const send = useCallback(async () => {
    const body = sendable(draft);
    if (!body || busy) return;
    setBusy(true);
    setFailed(false);
    key.current ??= newIdempotencyKey();
    try {
      const made = await api.sendMessage(body, key.current, client, threadOf(records));
      key.current = null;
      setSent((prev) => [...prev, made]);
      setDraft('');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [api, client, draft, busy, records]);

  return { state, reload, lines: chatOf(records), draft, setDraft, send, busy, failed };
}
