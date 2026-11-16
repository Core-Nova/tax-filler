import { useEffect, useRef, useState } from 'react';
import { usageProblemText } from '../model/usage';

export type Remote<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; data: T };

/** Runs `load` whenever `key` changes; a null `load` does nothing (nothing valid to ask for yet). */
export function useRemote<T>(load: (() => Promise<T>) | null, key: string): Remote<T> {
  const [state, setState] = useState<Remote<T>>({ status: 'idle' });
  const loader = useRef(load);
  loader.current = load;
  const enabled = load !== null;

  useEffect(() => {
    const run = loader.current;
    if (!enabled || !run) {
      setState({ status: 'idle' });
      return undefined;
    }
    let current = true;
    setState({ status: 'loading' });
    run().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: usageProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [key, enabled]);

  return state;
}
