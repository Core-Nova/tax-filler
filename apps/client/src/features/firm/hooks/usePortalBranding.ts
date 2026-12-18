import { queryOptions, useQuery } from '@tanstack/react-query';
import { Buffer } from 'buffer';
import { useCallback, useState } from 'react';
import type { BffFirmApi } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { toApiError } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';

export type FirmBranding = BffFirmApi.components['schemas']['FirmBranding'];
export type FirmBrandingUpdate = BffFirmApi.components['schemas']['FirmBrandingUpdate'];

/** What a save sends: the name and colour, a new logo (type and bytes), or the logo's removal. */
export type BrandingChange =
  | { kind: 'text'; body: FirmBrandingUpdate }
  | { kind: 'logo'; contentType: 'image/png' | 'image/jpeg'; bytes: Uint8Array }
  | { kind: 'removeLogo' };

/** Logos the card accepts (practice-service checks the bytes again). */
export const LOGO_TYPES = ['image/png', 'image/jpeg'] as const;
export const LOGO_MAX_BYTES = 102_400;

const PATH = '/api/firm/v1/branding';

/** `GET /api/firm/v1/branding` (404 while `firm.portal_branding` is off for the firm). */
export const firmBrandingQuery = (api: Pick<Api, 'request'>) =>
  queryOptions({
    queryKey: queryKeys.firmBranding.settings(),
    queryFn: () => api.request<FirmBranding>('GET', PATH, undefined, { retries: 0 }),
    staleTime: STALE_MS.list,
    retry: false,
  });

/** The call of one change. */
export function sendBrandingChange(api: Pick<Api, 'request'>, change: BrandingChange) {
  if (change.kind === 'text') return api.request<FirmBranding>('PUT', PATH, change.body);
  if (change.kind === 'removeLogo') return api.request<FirmBranding>('DELETE', `${PATH}/logo`);
  const data = Buffer.from(change.bytes).toString('base64');
  return api.request<FirmBranding>('PUT', `${PATH}/logo`, {
    contentType: change.contentType,
    data,
  });
}

/** The problem of a refused save: the field's code (`low_contrast`, `too_large`, ...) when there is one, else `generic`. */
export function brandingProblemOf(error: unknown): string {
  const failed = toApiError(error);
  return failed.errors[0]?.code ?? 'generic';
}

/**
 * AF27: the firm's portal branding for those who manage the firm. A refused read (the flag off, no permission) hides
 * the card; a change stores the answer and reports the field's problem code.
 */
export function usePortalBranding() {
  const { api } = useAuth();
  const [problem, setProblem] = useState<string | null>(null);
  const read = useQuery(firmBrandingQuery(api));
  const save = useApiMutation<FirmBranding, BrandingChange>({
    mutationFn: (change) => sendBrandingChange(api, change),
    invalidates: [queryKeys.firmBranding.settings()],
    onError: (error) => setProblem(brandingProblemOf(error)),
  });
  const change = useCallback(
    (next: BrandingChange) => {
      setProblem(null);
      save.mutate(next);
    },
    [save],
  );
  return {
    /** Undefined while loading, null when branding is not on for the firm (or the read failed). */
    branding: read.isError ? null : read.data,
    saving: save.isPending,
    saved: save.isSuccess,
    problem,
    change,
  };
}
