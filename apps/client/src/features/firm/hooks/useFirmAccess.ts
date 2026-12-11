import type { FirmMe } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { FirmApi } from '../api/firmApi';

export type FirmAccess =
  | { status: 'loading' }
  | { status: 'member'; me: FirmMe }
  | { status: 'none' }
  | { status: 'error' };

/**
 * Whether the signed-in person is a firm member: `GET /api/firm/v1/me` succeeds. A refusal (401, 403, 404) means
 * the taxpayer app; a failure to reach the BFF is `error`, so the caller can offer "try again". This call is the
 * only gate: no client flag for the firm workspace exists yet.
 */
export function useFirmAccess(api: FirmApi): FirmAccess & { retry: () => void } {
  const [state, setState] = useState<FirmAccess>({ status: 'loading' });
  const alive = useRef(true);

  const run = useCallback(() => {
    api
      .me()
      .then((me) => alive.current && setState({ status: 'member', me }))
      .catch((e: unknown) => {
        if (!alive.current) return;
        const refused = e instanceof ApiError && e.status !== 0 && e.status < 500;
        setState({ status: refused ? 'none' : 'error' });
      });
  }, [api]);

  useEffect(() => {
    alive.current = true;
    run();
    return () => {
      alive.current = false;
    };
  }, [run]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    run();
  }, [run]);
  return { ...state, retry };
}
