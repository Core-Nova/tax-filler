import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useHistory } from '../hooks/useHistory';
import { HistoryView } from './HistoryView';

/** History of changes of this year's return (PV19), opened from the review. Signed-out visitors go home. */
export function HistoryScreen() {
  const router = useRouter();
  const h = useHistory();
  const back = useCallback(() => router.replace('/review' as Href), [router]);
  return (
    <HistoryView
      load={h.load}
      points={h.points}
      picked={h.picked}
      comparison={h.comparison}
      target={h.target}
      restore={h.restore}
      onRetry={() => void h.reload()}
      onRetryCompare={() => void h.reloadComparison()}
      onToggle={h.toggle}
      onAskRestore={h.askRestore}
      onCancelRestore={h.cancelRestore}
      onConfirmRestore={h.confirmRestore}
      onBack={back}
    />
  );
}
