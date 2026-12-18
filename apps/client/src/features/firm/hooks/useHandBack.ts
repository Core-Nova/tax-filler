import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { usePlatform } from '../../../platform';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type HandBackLines, handBackLines } from '../model/handBack';
import { useFirm } from './FirmProvider';

/** Where the end date of the last absence the member hid is kept, so the hiding outlives the session. */
export const HAND_BACK_DISMISSED_KEY = 'firm.handBack.dismissed';

/**
 * The hand-back card of Today (AF05, flag `firm.absence_cover`): what the cover took while the member was away, or null
 * when there is nothing or the read failed (not repeated: Today works without it). Hiding it is remembered per absence
 * (its end date) and per member in the device's secure storage, so the same absence does not come back.
 */
export function useHandBack(): { lines: HandBackLines | null; dismiss: () => void } {
  const { api, me } = useFirm();
  const storageKey = `${HAND_BACK_DISMISSED_KEY}.${me.memberId}`;
  const { secureStorage } = usePlatform();
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    secureStorage
      .getItem(storageKey)
      .then((value) => alive && value && setDismissed(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [secureStorage, storageKey]);
  const answer = useQuery({
    queryKey: queryKeys.firmHandBack.summary(),
    queryFn: () => api.handBack(),
    staleTime: STALE_MS.live,
    retry: false,
  });
  const lines = handBackLines(answer.data, dismissed);
  const to = answer.data?.summary?.to ?? null;
  const dismiss = useCallback(() => {
    setDismissed(to);
    if (to) void secureStorage.setItem(storageKey, to).catch(() => undefined);
  }, [to, secureStorage, storageKey]);
  return { lines, dismiss };
}
