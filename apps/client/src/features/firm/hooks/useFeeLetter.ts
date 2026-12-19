import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useI18n } from '../../../providers';
import type { FeeLetter } from '../../feeLetter';
import { useFirm } from './FirmProvider';

/** The letter of a proposal: still loading, none (404: no line changed, or the flag is off), failed, or the letter. */
export type FeeLetterState =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'error' }
  | { status: 'ready'; letter: FeeLetter };

/** Reads the newest fee-change letter of a proposal when `enabled`; `reload` reads it again (after a fee change). */
export function useFeeLetter(proposalId: string, enabled: boolean) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const [state, setState] = useState<FeeLetterState>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    api
      .feeLetter(proposalId)
      .then((letter) => {
        if (alive) setState({ status: 'ready', letter });
      })
      .catch((error: unknown) => {
        const missing = error instanceof ApiError && error.status === 404;
        if (alive) setState({ status: missing ? 'none' : 'error' });
      });
    return () => {
      alive = false;
    };
  }, [api, proposalId, enabled, lang, round]);

  const reload = useCallback(() => {
    setRound((n) => n + 1);
  }, []);
  return { state, reload };
}
