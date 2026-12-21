import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../../../providers';
import { consentsQuery } from '../api/accountQueries';
import { retryWhileConsentLags } from '../model/consentLag';
import { healthConsentStatus } from '../model/healthConsent';

interface Pending {
  timer: ReturnType<typeof setTimeout>;
  done: () => void;
}

/**
 * V39: wraps a health save so that a refusal for the missing consent, while identity already has it, is repeated a few
 * times (the consent reaches filing through an event). The pending delay is cleared when the screen goes away.
 */
export function useConsentLagRetry() {
  const { api } = useAuth();
  const client = useQueryClient();
  const alive = useRef(true);
  const pending = useRef(new Set<Pending>());

  useEffect(() => {
    alive.current = true;
    const waiting = pending.current;
    return () => {
      alive.current = false;
      waiting.forEach((p) => {
        clearTimeout(p.timer);
        p.done();
      });
      waiting.clear();
    };
  }, []);

  const isGiven = useCallback(async () => {
    try {
      const consents = await client.query({ ...consentsQuery(api), staleTime: 0 });
      return healthConsentStatus(consents, 'none') === 'given';
    } catch {
      return false;
    }
  }, [api, client]);

  const wait = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        const entry: Pending = {
          timer: setTimeout(() => {
            pending.current.delete(entry);
            resolve();
          }, ms),
          done: resolve,
        };
        pending.current.add(entry);
      }),
    [],
  );

  return useCallback(
    <T>(run: () => Promise<T>) =>
      retryWhileConsentLags(run, { isGiven, wait, cancelled: () => !alive.current }),
    [isGiven, wait],
  );
}
