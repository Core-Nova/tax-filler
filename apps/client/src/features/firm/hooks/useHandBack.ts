import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type HandBackLines, handBackLines } from '../model/handBack';
import { useFirm } from './FirmProvider';

/**
 * The hand-back card of Today (AF05, flag `firm.absence_cover`): what the cover took while the member was away, or null
 * when there is nothing or the read failed (not repeated: Today works without it). Hiding it lasts for the session.
 */
export function useHandBack(): { lines: HandBackLines | null; dismiss: () => void } {
  const { api } = useFirm();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const answer = useQuery({
    queryKey: queryKeys.firmHandBack.summary(),
    queryFn: () => api.handBack(),
    staleTime: STALE_MS.live,
    retry: false,
  });
  const lines = handBackLines(answer.data, dismissed);
  const to = answer.data?.summary?.to ?? null;
  const dismiss = useCallback(() => setDismissed(to), [to]);
  return { lines, dismiss };
}
