import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarQuery, CalendarView } from '../model/calendar';
import { useFirm } from './FirmProvider';

const same = (a: CalendarQuery, b: CalendarQuery) =>
  a.from === b.from && a.to === b.to && a.scope === b.scope && a.layers.join() === b.layers.join();

/**
 * The calendar of a range (AF16). `first` is the answer already read for `firstQuery` (so the first paint needs no second
 * call); a later query is read when it changes, and an older answer that comes late is dropped. A failed read keeps what
 * is shown and says so with `failed`.
 */
export function useCalendarView(
  query: CalendarQuery,
  firstQuery: CalendarQuery,
  first: CalendarView,
) {
  const { api } = useFirm();
  const [view, setView] = useState<CalendarView>(first);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const skip = useRef(same(query, firstQuery));
  const latest = useRef(query);
  latest.current = query;
  const key = `${query.from}|${query.to}|${query.scope}|${query.layers.join()}`;

  const read = useCallback(() => {
    const mine = ++generation.current;
    setLoading(true);
    api
      .calendar(latest.current)
      .then((next) => {
        if (mine !== generation.current) return;
        setView(next);
        setFailed(false);
        setLoading(false);
      })
      .catch(() => {
        if (mine !== generation.current) return;
        setFailed(true);
        setLoading(false);
      });
  }, [api]);

  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      return;
    }
    read();
  }, [read, key]);

  return { view, loading, failed, reload: read };
}
