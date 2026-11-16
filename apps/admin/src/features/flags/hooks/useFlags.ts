import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/http';
import { type FlagList, flagHistory, listFlags } from '../api/flagsApi';
import type { FlagChange } from '../model/flag';

export type Loaded<T> =
  { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; data: T };

/** Text for a failed call, from the BFF's stable error code. */
export function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'Your role may not do this.';
    return `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}

/** The flag list, with a `reload` for after a save. */
export function useFlagList(): { state: Loaded<FlagList>; reload: () => void } {
  const [state, setState] = useState<Loaded<FlagList>>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    listFlags().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) => current && setState({ status: 'failed', message: messageFor(error) }),
    );
    return () => {
      current = false;
    };
  }, [round]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}

/** The change history of one flag; `version` changes after a save to load it again. */
export function useFlagHistory(key: string, version: number): Loaded<FlagChange[]> {
  const [state, setState] = useState<Loaded<FlagChange[]>>({ status: 'loading' });

  useEffect(() => {
    let current = true;
    flagHistory(key).then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) => current && setState({ status: 'failed', message: messageFor(error) }),
    );
    return () => {
      current = false;
    };
  }, [key, version]);

  return state;
}
