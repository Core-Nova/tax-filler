import { HistoryLines } from '../../accounting/components/HistoryLines';
import { useAccountingApi } from '../hooks/useAccountingApi';

/** What happened to the month, the newest first: who sent it to review, approved, closed, filed or reopened it, and why. */
export function HistoryPanel({
  periodId,
  stamp,
  memberName,
}: Readonly<{ periodId: string; stamp: number; memberName: (id: string) => string }>) {
  const api = useAccountingApi();
  return (
    <HistoryLines
      scope="vat"
      load={() => api.history(periodId)}
      loadKey={`${periodId}:${String(stamp)}`}
      memberName={memberName}
    />
  );
}
