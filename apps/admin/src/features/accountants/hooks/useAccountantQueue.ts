import { useCallback, useEffect, useState } from 'react';
import { listAccountants } from '../api/accountantsApi';
import {
  type AccountantStatus,
  type AdminAccountant,
  accountantProblemText,
} from '../model/accountant';

export type QueueState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; items: AdminAccountant[] };

/** Loads the profiles in one status, again whenever the status changes or `reload` is called. */
export function useAccountantQueue(filter: AccountantStatus): {
  state: QueueState;
  reload: () => void;
} {
  const [state, setState] = useState<QueueState>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    listAccountants(filter).then(
      (items) => current && setState({ status: 'ready', items }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: accountantProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [filter, round]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}
