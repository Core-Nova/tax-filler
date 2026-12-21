import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useI18n } from '../../../providers';
import { useFirm } from './FirmProvider';
import { useLoad } from '../../../api/query/useLoad';
import { commandBody, quickRequest } from '../model/triage';

export type InboxNotice = 'failed' | 'changed' | null;

/** The inbox: the triage lists, and the quick actions run through the record routes (assign, snooze, done). */
export function useInbox(clientId?: string, now: () => Date = () => new Date()) {
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.triage(clientId), `${lang}|${clientId ?? ''}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<InboxNotice>(null);
  const clock = useRef(now);
  clock.current = now;

  const run = useCallback(
    async (record: RecordEnvelope, action: RecordAction) => {
      setBusy(record.id);
      setNotice(null);
      try {
        const ctx = { memberId: me.memberId, now: clock.current() };
        // the service's triage moves are commands (`POST /triage-items/{id}/{key}`); a transition is the older shape
        if (action.kind === 'command') {
          await api.triageCommand(record.id, record.version, action.key, commandBody(action, ctx));
        } else {
          await api.transition(
            'triage-items',
            record.id,
            record.version,
            quickRequest(action, ctx),
          );
        }
      } catch (e) {
        setNotice(e instanceof ApiError && e.status === 409 ? 'changed' : 'failed');
      } finally {
        setBusy(null);
      }
      reload();
    },
    [api, me.memberId, reload],
  );

  return { state, reload, busy, notice, run };
}
