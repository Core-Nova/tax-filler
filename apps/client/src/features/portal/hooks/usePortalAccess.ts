import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { PortalApi } from '../api/portalApi';
import type { PortalHome } from '../model/types';

export type PortalAccess =
  | { status: 'loading' }
  | { status: 'contact'; home: PortalHome }
  | { status: 'none' }
  | { status: 'error' };

/**
 * Whether the signed-in person is a portal contact: `GET /api/portal/v1/home` answers. A refusal (401, 403, 404)
 * means the other apps; a failure to reach the BFF is `error`, so the caller can offer "try again". This call is
 * the only gate: no client flag exists for the portal. `enabled: false` does not ask (the bootstrap answer already said).
 */
export function usePortalAccess(
  api: PortalApi,
  enabled = true,
): PortalAccess & { retry: () => void } {
  const [state, setState] = useState<PortalAccess>({ status: 'loading' });
  const alive = useRef(true);

  const run = useCallback(() => {
    api
      .home()
      .then((home) => alive.current && setState({ status: 'contact', home }))
      .catch((e: unknown) => {
        if (!alive.current) return;
        const refused = e instanceof ApiError && e.status !== 0 && e.status < 500;
        setState({ status: refused ? 'none' : 'error' });
      });
  }, [api]);

  useEffect(() => {
    alive.current = true;
    if (enabled) run();
    return () => {
      alive.current = false;
    };
  }, [run, enabled]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    run();
  }, [run]);
  return { ...state, retry };
}
