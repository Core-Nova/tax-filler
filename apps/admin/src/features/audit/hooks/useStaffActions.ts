import { useCallback, useEffect, useState } from 'react';
import { staffActions } from '../api/auditApi';
import { type AuditEntry, type AuditFilter, auditProblemText } from '../model/audit';

export interface AuditState {
  status: 'loading' | 'ready' | 'failed';
  entries: AuditEntry[];
  next: string | null;
  message: string;
}

const START: AuditState = { status: 'loading', entries: [], next: null, message: '' };

/** The first page for `filter` (again when it changes) and `more` for the older ones. */
export function useStaffActions(filter: AuditFilter): { state: AuditState; more: () => void } {
  const [state, setState] = useState<AuditState>(START);

  useEffect(() => {
    let current = true;
    setState(START);
    staffActions(filter, null).then(
      (page) =>
        current &&
        setState({ status: 'ready', entries: page.items, next: page.nextCursor, message: '' }),
      (error: unknown) =>
        current && setState({ ...START, status: 'failed', message: auditProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [filter]);

  const more = useCallback(() => {
    if (!state.next) return;
    const cursor = state.next;
    staffActions(filter, cursor).then(
      (page) =>
        setState((old) => ({
          status: 'ready',
          entries: [...old.entries, ...page.items],
          next: page.nextCursor,
          message: '',
        })),
      (error: unknown) =>
        setState((old) => ({ ...old, status: 'failed', message: auditProblemText(error) })),
    );
  }, [filter, state.next]);

  return { state, more };
}
