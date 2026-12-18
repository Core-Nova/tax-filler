import { useCallback } from 'react';
import { useAuth } from '../../../providers';
import { useBranding } from '../../portal/hooks/useBranding';
import type { PortalBranding } from '../../portal/model/types';
import { brandingPath } from '../model/branding';

/** AF27: the branding of the inviting firm for the landing, read without a session; null without a firm or on 404. */
export function usePublicBranding(firmId: string | null): PortalBranding | null {
  const { api } = useAuth();
  const read = useCallback(
    () => api.request<PortalBranding>('GET', brandingPath(firmId ?? ''), undefined, { retries: 0 }),
    [api, firmId],
  );
  return useBranding(firmId ? read : null);
}
