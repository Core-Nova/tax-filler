import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../../../providers';
import type { EntryFilter, Ledger, VatEntry, VatEntryPage } from '../model/types';
import { useAccountingApi } from './useAccountingApi';

interface EntryState {
  status: 'loading' | 'error' | 'ready';
  items: VatEntry[];
  cursor: string | null;
  /** The next page is on its way, or could not be read. */
  more: 'idle' | 'loading' | 'error';
}

const START: EntryState = { status: 'loading', items: [], cursor: null, more: 'idle' };

/**
 * The entries of one ledger of a month, a page at a time: a month of thousands of rows shows its first page at once and
 * reads the rest as the person scrolls. A changed filter starts over; answers of an older filter are dropped. A new
 * `stamp` reads it again: a row was changed in the panel beside the table.
 */
export function useEntries(periodId: string, ledger: Ledger, filter: EntryFilter, stamp = 0) {
  const api = useAccountingApi();
  const { lang } = useI18n();
  const [state, setState] = useState<EntryState>(START);
  const generation = useRef(0);
  const reading = useRef(false);
  const shown = useRef(0);
  shown.current = state.items.length;
  const { status, source, q, duplicates } = filter;

  const first = useCallback(
    async (keep: boolean) => {
      const mine = ++generation.current;
      reading.current = false;
      if (!keep) setState(START);
      try {
        const asked = { status, source, q, duplicates };
        const items: VatEntry[] = [];
        let cursor: string | null = null;
        do {
          const page: VatEntryPage = await api.entries(
            periodId,
            ledger,
            asked,
            cursor ?? undefined,
          );
          if (mine !== generation.current) return;
          items.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor && items.length < (keep ? shown.current : 0));
        setState({ status: 'ready', items, cursor, more: 'idle' });
      } catch {
        if (mine !== generation.current) return;
        setState((s) => (s.status === 'ready' ? s : { ...START, status: 'error' }));
      }
    },
    [api, periodId, ledger, status, source, q, duplicates],
  );

  useEffect(() => {
    first(false).catch(() => undefined);
    return () => {
      generation.current += 1;
    };
  }, [first, lang]);

  const more = useCallback(async () => {
    const { cursor } = state;
    if (!cursor || reading.current) return;
    const mine = generation.current;
    reading.current = true;
    setState((s) => ({ ...s, more: 'loading' }));
    try {
      const page = await api.entries(periodId, ledger, { status, source, q, duplicates }, cursor);
      if (mine !== generation.current) return;
      setState((s) => ({
        status: 'ready',
        items: [...s.items, ...page.items],
        cursor: page.nextCursor,
        more: 'idle',
      }));
    } catch {
      if (mine === generation.current) setState((s) => ({ ...s, more: 'error' }));
    } finally {
      if (mine === generation.current) reading.current = false;
    }
  }, [state, api, periodId, ledger, status, source, q, duplicates]);

  /** Reads the rows on screen again and keeps what is shown until it is there. */
  const reload = useCallback(() => {
    first(true).catch(() => undefined);
  }, [first]);

  const seen = useRef(stamp);
  useEffect(() => {
    if (seen.current === stamp) return;
    seen.current = stamp;
    reload();
  }, [stamp, reload]);

  return { ...state, loadMore: more, reload };
}

export type EntryList = ReturnType<typeof useEntries>;
