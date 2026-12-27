import { useCopy } from '../../../../i18n/useCopy';
import { type MoveFields, MonthMovesCard } from '../../accounting/components/MonthMovesCard';
import { fire } from '../../accounting/hooks/useCalls';
import type { MoveKey } from '../../accounting/model/monthMoves';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { BOOK_PERMISSIONS } from '../model/access';
import type { BookPeriod, PeriodKind } from '../model/types';

/** A year is marked as filed with the number and the day of what a person submitted elsewhere. */
const FIELDS: MoveFields = { file: ['incomingNumber', 'filedOn'] };
/** A month of the books is closed and never filed; only a year is. */
const WITHOUT: Record<PeriodKind, MoveKey[]> = { months: ['file'], years: [] };

/** What can happen to a month or a year of the books now, in the shared card of the accounting months. */
export function PeriodMoves({
  kind,
  period,
  onChanged,
}: Readonly<{ kind: PeriodKind; period: BookPeriod; onChanged: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { run, busy, notice } = useBookCalls();
  return (
    <MonthMovesCard
      kind={{ scope: 'books', fields: FIELDS, without: WITHOUT[kind] }}
      month={period}
      permissions={BOOK_PERMISSIONS}
      busy={busy}
      notice={notice}
      wordOf={(code) => copyOf(`firm.books.point.${code}`)}
      onMove={(move, input) => {
        fire(
          run(() => api.move(kind, period, move.to, input)).then((done) => {
            if (done) onChanged();
          }),
        );
      }}
      onReload={onChanged}
    />
  );
}
