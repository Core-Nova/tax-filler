import { useCallback, useEffect, useState } from 'react';
import type { CapacitySettings } from '../api/firmApi';
import { useFirm } from './FirmProvider';

export type CapacityState =
  | { status: 'loading' }
  /** The flag `firm.reports` is off for the firm (404) or the role may not read: the section is not shown. */
  | { status: 'hidden' }
  | { status: 'ready'; settings: CapacitySettings };

/** The weekly hours of the firm and of its members (AF36), and saving one of them. */
export function useCapacitySettings() {
  const { api } = useFirm();
  const [state, setState] = useState<CapacityState>({ status: 'loading' });
  const read = useCallback(() => {
    api
      .capacitySettings()
      .then((settings) => setState({ status: 'ready', settings }))
      .catch(() => {
        setState({ status: 'hidden' });
      });
  }, [api]);
  useEffect(read, [read]);
  const save = useCallback(
    async (memberId: string | null, hours: number | null): Promise<boolean> => {
      try {
        await api.setCapacityHours(memberId, hours);
        read();
        return true;
      } catch {
        return false;
      }
    },
    [api, read],
  );
  return { state, save };
}
