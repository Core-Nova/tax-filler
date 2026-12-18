import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type AwayLine, awayLine } from '../model/away';
import { usePortal } from './PortalProvider';

/**
 * The away notice of the chat (AF05, flag `firm.absence_cover`): the line to show, or null when nobody is away, the
 * firm has it off (`away` is false) or the read failed (not repeated: the chat works without it).
 */
export function useAway(): AwayLine | null {
  const { api, client } = usePortal();
  const notice = useQuery({
    queryKey: queryKeys.portal.away(client ?? ''),
    queryFn: () => api.away(client),
    staleTime: STALE_MS.live,
    retry: false,
  });
  return awayLine(notice.data);
}
