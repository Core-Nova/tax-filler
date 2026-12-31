import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { useTermsChoice } from '../../accountantTerms';
import { acceptAccountantTerms, fetchAccountantAcceptances } from '../api/accountantProfileApi';

const DOCUMENTS = ['accountant-terms'] as const;

/**
 * V46: the accountant terms on the profile screen. `needed` while no acceptance on record counts: always before the
 * first request, afterwards as identity-service says. A failed read asks nothing; identity still refuses with
 * `terms_not_accepted`, and then the box shows.
 */
export function useAccountantTerms() {
  const { api } = useAuth();
  const [needed, setNeeded] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string>();
  const choice = useTermsChoice(needed ? DOCUMENTS : []);

  const check = useCallback(
    (hasProfile: boolean) => {
      if (!hasProfile) {
        setNeeded(true);
        return;
      }
      fetchAccountantAcceptances(api)
        .then((answer) => {
          setNeeded(answer.requiresAcceptance);
        })
        .catch(() => {
          setNeeded(false);
        });
    },
    [api],
  );

  /** For a profile that may no longer be changed: accept on its own. */
  const accept = useCallback(async () => {
    const acceptances = choice.collect();
    if (accepting || !acceptances) return;
    setAccepting(true);
    setError(undefined);
    try {
      await acceptAccountantTerms(api, acceptances);
      setNeeded(false);
      setAccepted(true);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'outdated_version') choice.outdated();
      else setError(code);
    } finally {
      setAccepting(false);
    }
  }, [api, accepting, choice]);

  return { needed, setNeeded, choice, accept, accepting, accepted, error, check };
}

export type AccountantTermsState = ReturnType<typeof useAccountantTerms>;
