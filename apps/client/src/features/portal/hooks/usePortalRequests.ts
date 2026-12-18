import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { usePortalRequestsApi } from '../api/portalRequestsApi';
import { arranged, type Checklist } from '../model/requests';
import { usePortal } from './PortalProvider';

/**
 * AF09: the checklists of the client group chosen in the portal. [data] is undefined while loading and null when the
 * firm does not offer them (`firm.document_requests` off answers 404, or the read failed): the Documents tab then
 * shows what it showed before. [reload] asks again, after an upload.
 */
export function usePortalRequests(): { data: Checklist[] | null | undefined; reload: () => void } {
  const api = usePortalRequestsApi();
  const { client } = usePortal();
  const list = useQuery({
    queryKey: queryKeys.portal.requests(client ?? ''),
    queryFn: () => api.list(client),
    staleTime: STALE_MS.live,
    retry: false,
  });
  return {
    data: list.isError ? null : list.data ? arranged(list.data.items) : undefined,
    reload: () => void list.refetch(),
  };
}
