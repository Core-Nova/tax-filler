import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { errorCodeOf } from '../../../api/query/apiError';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { STALE_MS } from '../../../api/query/queryClient';
import { shownFeedback } from '../model/feedback';
import type { PortalFeedback } from '../model/types';
import { usePortal } from './PortalProvider';

interface Rating {
  id: string;
  score: number;
  comment?: string | undefined;
}

/**
 * The rating prompt of the portal (AF43). A failed or refused read (the firm has feedback off: 404) shows nothing and is
 * not repeated; a rating replaces the prompt with the answer, which stays open to change for 7 days.
 */
export function useFeedback(now: () => number = Date.now) {
  const { api } = usePortal();
  const [problem, setProblem] = useState<string | null>(null);
  const prompt = useQuery({
    queryKey: queryKeys.portal.feedback(),
    queryFn: () => api.feedbackPrompt(),
    staleTime: STALE_MS.live,
    retry: false,
  });
  const rate = useApiMutation<PortalFeedback, Rating>({
    mutationFn: ({ id, score, comment }) => api.rateFeedback(id, score, comment),
    invalidates: [queryKeys.portal.feedback()],
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const send = useCallback(
    (item: PortalFeedback, score: number, comment?: string) => {
      setProblem(null);
      rate.mutate({ id: item.id, score, comment });
    },
    [rate],
  );
  return {
    item: shownFeedback(prompt.data, now()),
    busy: rate.isPending,
    problem,
    send,
  };
}
