import { queryOptions } from '@tanstack/react-query';
import { apiGet } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { STALE_MS } from '../../../api/query/queryClient';
import { queryKeys } from '../../../api/query/keys';

/** `GET /api/v1/delegations`: my grants as a client and as an accountant, and the invitations still open. */
export const delegationsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.delegations.mine(),
    queryFn: () => apiGet(api, '/api/v1/delegations'),
    staleTime: STALE_MS.live,
  });

/** `GET /api/v1/clients`: the clients an accountant may open (active grants held). */
export const clientsQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.delegations.clients(),
    queryFn: async () => (await apiGet(api, '/api/v1/clients')).clients,
    staleTime: STALE_MS.live,
  });
