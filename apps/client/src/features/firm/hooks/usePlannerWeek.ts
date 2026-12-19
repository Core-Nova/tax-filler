import { useCallback, useEffect, useState } from 'react';
import type { PlannerItem, PlannerWeek } from '../model/plannerTypes';
import { isoWeekOf, shiftWeek } from '../model/plannerWeek';
import { useFirm } from './FirmProvider';

export type PlannerState =
  | { status: 'loading' }
  /** The flag `firm.reports` is off for the firm (404) or the role may not read: the card is not shown. */
  | { status: 'hidden' }
  | { status: 'ready'; plan: PlannerWeek };

/** The planner's week (AF36): reading it, stepping between weeks and handing a job or task to another member. */
export function usePlannerWeek() {
  const { api } = useFirm();
  const [week, setWeek] = useState(() => isoWeekOf(new Date()));
  const [state, setState] = useState<PlannerState>({ status: 'loading' });
  const [note, setNote] = useState<'moved' | 'failed' | null>(null);
  const read = useCallback(() => {
    api
      .plannerWeek(week)
      .then((plan) => setState({ status: 'ready', plan }))
      .catch(() => setState({ status: 'hidden' }));
  }, [api, week]);
  useEffect(read, [read]);
  const step = useCallback((by: number) => setWeek((current) => shiftWeek(current, by)), []);
  const move = useCallback(
    async (item: PlannerItem, memberId: string): Promise<void> => {
      try {
        await api.movePlannerWork(item.kind, item.id, memberId);
        setNote('moved');
        read();
      } catch {
        setNote('failed');
      }
    },
    [api, read],
  );
  return { week, state, note, step, move };
}
