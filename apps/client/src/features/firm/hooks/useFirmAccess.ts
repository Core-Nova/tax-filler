import type { FirmMe } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useBootstrapPart } from '../../../api/query/bootstrap';
import type { FirmApi } from '../api/firmApi';

export type FirmAccess =
  | { status: 'loading' }
  | { status: 'member'; me: FirmMe }
  | { status: 'none' }
  | { status: 'error' };

function fromBootstrap(part: ReturnType<typeof useBootstrapPart<'firm'>>): FirmAccess {
  if (part?.status === 'ok') return { status: 'member', me: part.value as FirmMe };
  if (part?.status === 'none') return { status: 'none' };
  return { status: 'loading' };
}

/** Answers that say "not yet" and not "no": the session cookie may not be ready (401), or the BFF asks to wait. */
const TRANSIENT = new Set([401, 408, 425, 429]);
const RETRY_DELAYS_MS = [300, 900];

/** `none` only for an answer that says this person is no member (403, 404, other 4xx); anything else may pass. */
export function isRefusal(e: unknown): boolean {
  return e instanceof ApiError && e.status !== 0 && e.status < 500 && !TRANSIENT.has(e.status);
}

export function isTransient(e: unknown): boolean {
  return e instanceof ApiError && TRANSIENT.has(e.status);
}

/**
 * Whether the signed-in person is a firm member: `GET /api/firm/v1/me` succeeds. A refusal (403, 404) means
 * the taxpayer app; a 401 right after sign-in, 408, 425 and 429 are asked again a few times and never count as
 * "no access" (a deep link such as /firm/settings stays where it is); a failure to reach the BFF, or an answer that
 * stays transient, is `error`, so the caller can offer "try again". This call is the
 * only gate: no client flag for the firm workspace exists yet. When the bootstrap answer (GQ06) already says, the
 * endpoint is not asked; "try again" and a bootstrap that could not tell ask it.
 */
export function useFirmAccess(api: FirmApi): FirmAccess & { retry: () => void } {
  const known = useBootstrapPart('firm');
  const [state, setState] = useState<FirmAccess>(() => fromBootstrap(known));
  const alive = useRef(true);
  const seeded = useRef(state.status !== 'loading');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback(
    (attempt = 0) => {
      api
        .me()
        .then((me) => {
          if (alive.current) setState({ status: 'member', me });
        })
        .catch((e: unknown) => {
          if (!alive.current) return;
          if (isTransient(e) && attempt < RETRY_DELAYS_MS.length) {
            timer.current = setTimeout(() => {
              run(attempt + 1);
            }, RETRY_DELAYS_MS[attempt]);
            return;
          }
          setState({ status: isRefusal(e) ? 'none' : 'error' });
        });
    },
    [api],
  );

  useEffect(() => {
    alive.current = true;
    if (seeded.current) seeded.current = false;
    else run();
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, [run]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    run();
  }, [run]);
  return { ...state, retry };
}
