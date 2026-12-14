import { useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { Review } from '../../finish/model/types';

export type Peek =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; review: Review };

/**
 * One read of the review for the screens after a block: the reliefs found and the provisional
 * amount. It is a convenience: a failure (the engine is busy, the return changed) leaves the
 * screen without that part and never blocks the way on. A changed `refreshKey` reads it again
 * (the side panel passes the number of answers) and keeps showing the last figure meanwhile.
 */
export function useReviewPeek(caseId: string | undefined, refreshKey = 0): Peek {
  const { api } = useAuth();
  const [peek, setPeek] = useState<Peek>({ status: caseId ? 'loading' : 'idle' });
  useEffect(() => {
    if (!caseId) return undefined;
    let live = true;
    setPeek((p) => (p.status === 'ready' ? p : { status: 'loading' }));
    api
      .review(caseId)
      .then((review) => live && setPeek({ status: 'ready', review }))
      .catch(() => live && setPeek({ status: 'failed' }));
    return () => {
      live = false;
    };
  }, [api, caseId, refreshKey]);
  return peek;
}
