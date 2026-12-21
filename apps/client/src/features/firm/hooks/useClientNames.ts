import { useEffect, useState } from 'react';
import { titleOf } from '../model/rows';
import { useFirm } from './FirmProvider';

const LIMIT = 100;

/**
 * The names of the firm's clients by id, read once (one list call) when `enabled` (the palette has a thread hit to name).
 * A list that does not load leaves the map empty: the palette then shows the thread without a name.
 */
export function useClientNames(enabled: boolean): Map<string, string> {
  const { api } = useFirm();
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled || loaded) return undefined;
    let alive = true;
    api
      .list('clients', { limit: LIMIT })
      .then((page) => {
        if (!alive) return;
        setNames(new Map(page.items.map((c) => [c.id, titleOf(c)])));
        setLoaded(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, enabled, loaded]);

  return names;
}
