import { useCallback, useState } from 'react';
import { useLoad } from '../../firm/hooks/useLoad';
import { usePortal } from '../../portal/hooks/PortalProvider';
import { useBookingApi } from '../api/bookingApi';
import { bookingProblemKey } from '../model/booking';

function codeOf(e: unknown): string {
  return e instanceof Error && 'code' in e ? String((e as { code: unknown }).code) : 'generic';
}

/**
 * The contact's booking page (AF17): the free slots of the chosen client group's team, the contact's own bookings, and
 * book, move and cancel. [problem] is the text key of the last refusal; a taken slot reloads the list so it disappears.
 * An error on the first read (404: the firm does not offer booking, or the flags are off) is [unavailable].
 */
export function usePortalBooking() {
  const api = useBookingApi();
  const { client } = usePortal();
  const { state: slots, reload: reloadSlots } = useLoad(() => api.slots(client), client ?? '');
  const { state: mine, reload: reloadMine } = useLoad(() => api.mine(client), client ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    reloadSlots();
    reloadMine();
  }, [reloadSlots, reloadMine]);

  const run = useCallback(
    async (work: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      setProblem(null);
      try {
        await work();
        reload();
        return true;
      } catch (e) {
        setProblem(bookingProblemKey(codeOf(e)));
        if (['slot_unavailable', 'too_late', 'too_many'].includes(codeOf(e))) reload();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  const book = useCallback(
    (slot: { memberId: string; start: string }, topic: string) =>
      run(() => api.book(client, slot, topic.trim() || undefined)),
    [api, client, run],
  );
  const reschedule = useCallback(
    (id: string, slot: { memberId: string; start: string }) => run(() => api.reschedule(id, slot)),
    [api, run],
  );
  const cancel = useCallback((id: string) => run(() => api.cancel(id)), [api, run]);

  return {
    slots,
    mine,
    unavailable: slots.status === 'error' && mine.status === 'error',
    problem,
    busy,
    reload,
    book,
    reschedule,
    cancel,
  };
}
