import { useMemo } from 'react';
import { useAuth } from '../../../providers';
import { HttpPublicPageApi, type PublicPageApi } from '../api/publicPageApi';

/** The public page API over the app's request layer. */
export function useHttpPublicPageApi(): PublicPageApi {
  const { api } = useAuth();
  return useMemo(() => new HttpPublicPageApi(api), [api]);
}
