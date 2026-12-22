import { useMemo } from 'react';
import { useAuth } from '../../../providers';
import { usePortal } from '../../portal';
import { HttpReturnApi, type ReturnApi } from '../api/returnApi';

/** The return API for the portal's chosen client group, over the app's request layer. */
export function useHttpReturnApi(): ReturnApi {
  const { api } = useAuth();
  const { client } = usePortal();
  return useMemo(() => new HttpReturnApi(api, client), [api, client]);
}
