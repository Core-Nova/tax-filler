import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { CalendarMeeting, MeetingAnswer, MeetingBody } from '../model/calendar';
import { useFirm } from './FirmProvider';

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/** One meeting: read, answered, changed or cancelled; `error` is the problem code of the last refused call. */
export function useMeeting(id: string | null) {
  const { api } = useFirm();
  const [meeting, setMeeting] = useState<CalendarMeeting | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setMeeting(null);
    api
      .calendarMeeting(id)
      .then((m) => alive && setMeeting(m))
      .catch((e: unknown) => alive && setError(codeOf(e)));
    return () => {
      alive = false;
    };
  }, [api, id]);

  const run = useCallback(
    async (call: () => Promise<CalendarMeeting>): Promise<CalendarMeeting | null> => {
      setBusy(true);
      setError(undefined);
      try {
        const next = await call();
        setMeeting(next);
        return next;
      } catch (e) {
        setError(codeOf(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  const save = useCallback(
    (body: MeetingBody) => run(() => api.saveMeeting(id, body)),
    [api, id, run],
  );
  const cancel = useCallback(() => run(() => api.cancelMeeting(id ?? '')), [api, id, run]);
  const answer = useCallback(
    (response: MeetingAnswer) => run(() => api.answerMeeting(id ?? '', response)),
    [api, id, run],
  );
  return { meeting, error, busy, save, cancel, answer };
}
