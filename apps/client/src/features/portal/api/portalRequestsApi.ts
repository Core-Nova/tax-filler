import { createContext, useContext, useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type { Checklist } from '../model/requests';

/**
 * AF09: the document requests of the contact's client groups (`/api/portal/v1/requests`, work-service behind the
 * BFF). The uploads themselves go through `PortalApi.uploadTarget`. Tests pass a fake through [PortalRequestsApiContext].
 */
export interface PortalRequestsApi {
  list(client?: string): Promise<{ items: Checklist[] }>;
}

export class HttpPortalRequestsApi implements PortalRequestsApi {
  constructor(private readonly api: Api) {}

  list(client?: string) {
    const query = client ? `?client=${encodeURIComponent(client)}` : '';
    return this.api.request<{ items: Checklist[] }>(
      'GET',
      `/api/portal/v1/requests${query}`,
      undefined,
      { retries: 0 },
    );
  }
}

export const PortalRequestsApiContext = createContext<PortalRequestsApi | null>(null);

export function usePortalRequestsApi(): PortalRequestsApi {
  const given = useContext(PortalRequestsApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpPortalRequestsApi(auth.api), [given, auth.api]);
}
