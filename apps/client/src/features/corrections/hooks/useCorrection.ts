import type { Case, CorrectionState } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { type Api, ApiError } from '../../../api/client';
import { fetchCorrection, markFiled, startCorrection } from '../api/corrections';
import { needsState } from '../model/correction';

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/**
 * The correction state of [theCase] and its two actions (PV20). [onStarted] gets the new corrective case;
 * [onChanged] runs after the return was marked filed. A failed read leaves the state empty: no action is offered.
 */
export function useCorrection(
  api: Api,
  theCase: Case,
  onStarted: (correction: Case) => void,
  onChanged: () => void,
) {
  const [state, setState] = useState<CorrectionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const wanted = needsState(theCase);

  useEffect(() => {
    let live = true;
    setState(null);
    if (wanted) {
      fetchCorrection(api, theCase.id)
        .then((s) => live && setState(s))
        .catch(() => live && setState(null));
    }
    return () => {
      live = false;
    };
  }, [api, theCase.id, theCase.status, wanted]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(codeOf(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const start = useCallback(
    () => run(async () => onStarted(await startCorrection(api, theCase.id))),
    [api, onStarted, run, theCase.id],
  );
  const mark = useCallback(
    () =>
      run(async () => {
        await markFiled(api, theCase.id, theCase.version);
        onChanged();
      }),
    [api, onChanged, run, theCase.id, theCase.version],
  );

  return { state, busy, errorCode: error, start, mark };
}
