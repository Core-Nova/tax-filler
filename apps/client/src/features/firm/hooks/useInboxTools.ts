import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import {
  type InboxSettings,
  cannedRepliesQuery,
  inboxCalls,
  inboxSettingsQuery,
} from '../api/inboxQueries';
import { useFirm } from './FirmProvider';

/**
 * Whether the firm's inbox tools are on (AF37): the settings read answers, a 404 says they are off and the inbox stays
 * as it was. Also the first-reply hours, and how a member who manages the firm changes them.
 */
export function useInboxSettings() {
  const { api } = useAuth();
  const read = useQuery(inboxSettingsQuery(api));
  const save = useApiMutation<InboxSettings, InboxSettings>({
    mutationFn: (settings) => inboxCalls(api).saveSettings(settings),
    invalidates: [queryKeys.firmInbox.settings()],
  });
  return {
    tools: read.data !== undefined,
    firstReplyHours: read.data?.firstReplyHours ?? null,
    saving: save.isPending,
    saveFailed: save.isError ? (errorCodeOf(save.error) ?? 'failed') : null,
    save: (hours: number | null) => save.mutate({ firstReplyHours: hours }),
  };
}

/** The firm's canned replies; nothing is asked while the tools are off. */
export function useCannedReplies(enabled: boolean) {
  const { api } = useAuth();
  return useQuery({ ...cannedRepliesQuery(api), enabled });
}

export type ToolNotice = 'changed' | 'not_a_member' | 'no_client' | 'failed' | null;

function noticeOf(error: unknown): ToolNotice {
  if (error instanceof ApiError && error.status === 409) return 'changed';
  if (!(error instanceof ApiError)) return 'failed';
  const codes = [error.code, ...error.errors.map((e) => e.code)];
  if (codes.includes('not_a_member')) return 'not_a_member';
  if (codes.includes('no_client')) return 'no_client';
  return 'failed';
}

/** The commands of one triage item from its page (assign, wait, snooze, done) and the reply to its thread. */
export function useItemTools(item: RecordEnvelope, onChanged: () => void) {
  const { api } = useFirm();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ToolNotice>(null);

  const guarded = useCallback(
    async (call: () => Promise<unknown>) => {
      setBusy(true);
      setNotice(null);
      try {
        await call();
        onChanged();
        return true;
      } catch (e) {
        setNotice(noticeOf(e));
        if (e instanceof ApiError && e.status === 409) onChanged();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );

  const run = useCallback(
    (action: RecordAction | string, input: Record<string, unknown> = {}) =>
      guarded(() =>
        api.triageCommand(
          item.id,
          item.version,
          typeof action === 'string' ? action : action.key,
          input,
        ),
      ),
    [api, guarded, item.id, item.version],
  );

  const reply = useCallback(
    (threadId: string, body: string) =>
      guarded(() => inboxCalls(auth.api).reply(threadId, body, newIdempotencyKey())),
    [auth.api, guarded],
  );

  return { busy, notice, run, reply };
}
