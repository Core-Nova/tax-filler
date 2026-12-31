import { useEffect, useState } from 'react';
import { deletions } from '../api/deletionsApi';
import { type Deletion, type DeletionStatus, deletionProblemText } from '../model/deletion';

export type DeletionsState =
  | { status: 'loading' }
  | { status: 'ready'; items: Deletion[] }
  | { status: 'failed'; message: string };

/** The requests with `status`, read again when it changes. Reading is all this page does. */
export function useDeletions(status: DeletionStatus): DeletionsState {
  const [state, setState] = useState<DeletionsState>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    deletions(status).then(
      (page) => {
        if (current) setState({ status: 'ready', items: page.items });
      },
      (error: unknown) => {
        if (current) setState({ status: 'failed', message: deletionProblemText(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [status]);
  return state;
}
