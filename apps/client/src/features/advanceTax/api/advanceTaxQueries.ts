import type { AdvanceTaxInput } from '@taxfiller/api-types';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { type Requester, apiGet, apiRequest } from '../../../api/typed';
import { type AdvanceTaxDraft, EMPTY_DRAFT } from '../model/draft';

/** Which rule pack is asked. */
export interface PackRef {
  country: string;
  year: number;
}

/** What the form asks: the kinds of income and the quarters (rule pack data, the same for everyone). */
export const layoutQuery = (api: Requester, pack: PackRef) =>
  queryOptions({
    queryKey: queryKeys.advanceTax.layout(pack.country, pack.year),
    queryFn: () =>
      apiGet(api, '/api/v1/jurisdictions/{country}/{year}/advance-tax/layout', {
        params: { ...pack },
      }),
    staleTime: STALE_MS.reference,
  });

/** An entry with no request behind it: in memory only, dropped at sign-out (providers.tsx) and when the app is closed. */
const MEMORY_ONLY = { enabled: false, staleTime: Infinity, gcTime: Infinity } as const;

/** What the person typed. It is never written to the device. */
export const draftQuery = (pack: PackRef) =>
  queryOptions({
    queryKey: queryKeys.advanceTax.draft(pack.country, pack.year),
    queryFn: (): AdvanceTaxDraft => EMPTY_DRAFT,
    initialData: EMPTY_DRAFT,
    ...MEMORY_ONLY,
  });

/** Whether something in this session said that the tax concerns the person ("My obligations", or an income typed here). */
export const appliesQuery = () =>
  queryOptions({
    queryKey: queryKeys.advanceTax.applies(),
    queryFn: () => false,
    initialData: false,
    ...MEMORY_ONLY,
  });

/** The result for these amounts: the same amounts give the same result; dropped as soon as no screen shows it. */
export const resultQuery = (api: Requester, pack: PackRef, body: AdvanceTaxInput) =>
  queryOptions({
    queryKey: queryKeys.advanceTax.result(pack.country, pack.year, body),
    queryFn: () =>
      apiRequest(api, 'post', '/api/v1/jurisdictions/{country}/{year}/advance-tax', {
        params: { ...pack },
        body,
      }),
    staleTime: Infinity,
    gcTime: 0,
  });
