import { useCallback, useEffect, useState } from 'react';
import { type PlanPurchase, type PlanPurchasePage, problemText } from '../model/refund';

export interface PurchasePages {
  status: 'loading' | 'ready' | 'failed';
  items: PlanPurchase[];
  next: string | null;
  message: string;
}

const START: PurchasePages = { status: 'loading', items: [], next: null, message: '' };

/**
 * The first page from [load] (again whenever [load] or [version] changes, e.g. after a refund was recorded paid) and
 * `more` for the next ones.
 */
export function usePurchasePages(
  load: (cursor: string | null) => Promise<PlanPurchasePage>,
  version: number,
): { state: PurchasePages; more: () => void } {
  const [state, setState] = useState<PurchasePages>(START);

  useEffect(() => {
    let current = true;
    setState(START);
    load(null).then(
      (page) => {
        if (current)
          setState({ status: 'ready', items: page.items, next: page.nextCursor, message: '' });
      },
      (error: unknown) => {
        if (current) setState({ ...START, status: 'failed', message: problemText(error, 'list') });
      },
    );
    return () => {
      current = false;
    };
  }, [load, version]);

  const more = useCallback(() => {
    if (!state.next) return;
    load(state.next).then(
      (page) => {
        setState((old) => ({
          status: 'ready',
          items: [...old.items, ...page.items],
          next: page.nextCursor,
          message: '',
        }));
      },
      (error: unknown) => {
        setState((old) => ({ ...old, status: 'failed', message: problemText(error, 'list') }));
      },
    );
  }, [load, state.next]);

  return { state, more };
}
