import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../../api/client';
import type { CallNotice } from '../../accounting/model/notices';
import { payrollNotice } from '../model/notices';
import type { InputValues } from '../model/types';
import { usePayrollApi } from './usePayroll';

const FAILED = { status: 0, code: 'failed', errors: [], details: {} };

/**
 * Saves the numbers of the contracts one after the other, so a person can go on typing the next row while the one before
 * is on its way. Each save raises the version of the month; the next one is sent with it. The month is read again when
 * nothing is waiting.
 */
export function useInputSaver(runId: string, version: number, onSaved: () => void) {
  const api = usePayrollApi();
  const [notice, setNotice] = useState<CallNotice | null>(null);
  const [waiting, setWaiting] = useState(0);
  const known = useRef(version);
  known.current = Math.max(known.current, version);
  const open = useRef(0);
  const tail = useRef<Promise<unknown>>(Promise.resolve());

  const save = useCallback(
    (contractId: string, values: InputValues): Promise<boolean> => {
      open.current += 1;
      setWaiting(open.current);
      setNotice(null);
      const work = tail.current.then(async () => {
        try {
          const month = await api.saveInput(runId, contractId, values, known.current);
          known.current = month.version;
          return true;
        } catch (e) {
          setNotice(payrollNotice(e instanceof ApiError ? e : FAILED));
          return false;
        } finally {
          open.current -= 1;
          setWaiting(open.current);
          if (open.current === 0) onSaved();
        }
      });
      tail.current = work;
      return work;
    },
    [api, runId, onSaved],
  );
  return { save, notice, busy: waiting > 0 };
}

export type InputSaver = ReturnType<typeof useInputSaver>;
