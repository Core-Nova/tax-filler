import { useCallback, useEffect, useState } from 'react';
import { systemVersions } from '../api/systemApi';
import { type SystemVersions, systemProblemText } from '../model/system';

export type VersionsState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; data: SystemVersions };

/** Loads the versions once and again on `reload`. */
export function useSystemVersions(): { state: VersionsState; reload: () => void } {
  const [state, setState] = useState<VersionsState>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    systemVersions().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: systemProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [round]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}
