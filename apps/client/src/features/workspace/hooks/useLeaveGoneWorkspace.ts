import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { toHref } from '../../../platform';
import { useAuth } from '../../../providers';
import { markWorkspaceGone } from '../model/gone';

/**
 * The firm workspace is no longer there: everything read for it is dropped, the session is read again and the person
 * lands on their own start page, which says so in one sentence.
 */
export function useLeaveGoneWorkspace(): () => Promise<void> {
  const { reload } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const leaving = useRef(false);
  return useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    markWorkspaceGone();
    await reload();
    // not reset before the reload: the start page must not find the old "member" answer and send the person back
    void client.resetQueries();
    router.replace(toHref('/'));
  }, [client, reload, router]);
}
