import { queryOptions } from '@tanstack/react-query';
import { apiGet } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import { STALE_MS } from '../../../api/query/queryClient';
import { queryKeys } from '../../../api/query/keys';

/** `GET /api/v1/me/firms`: the firms and client portals the person can open (the workspace switcher). */
export const workspacesQuery = (api: Requester) =>
  queryOptions({
    queryKey: queryKeys.workspaces.list(),
    queryFn: async () => (await apiGet(api, '/api/v1/me/firms')).items,
    staleTime: STALE_MS.list,
  });
