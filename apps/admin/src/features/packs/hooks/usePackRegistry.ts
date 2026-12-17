import { useCallback, useEffect, useState } from 'react';
import { packRegistry } from '../api/packsApi';
import { type PackRegistry, packsProblemText } from '../model/packs';

export type RegistryState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; data: PackRegistry };

/** Loads the registry once and again on `reload` (after every change). */
export function usePackRegistry(): { state: RegistryState; reload: () => void } {
  const [state, setState] = useState<RegistryState>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    packRegistry().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: packsProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [round]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}
