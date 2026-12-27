import { MonthMovesCard, type MoveFields } from '../../accounting/components/MonthMovesCard';
import type { MoveInput, OfferedMove } from '../../accounting/model/monthMoves';
import type { CallNotice } from '../../accounting/model/notices';
import { useCopy } from '../../../../i18n/useCopy';
import { missingKey } from '../model/months';
import { VAT_PERMISSIONS } from '../model/moves';
import type { VatPeriod } from '../model/types';

const FIELDS: MoveFields = { close: ['declarantId'], file: ['incomingNumber', 'filedOn'] };
const KIND = { scope: 'vat', fields: FIELDS } as const;

/** What can happen to a VAT month now, and why a move is not open to the member. */
export function MovesCard({
  period,
  ...card
}: Readonly<{
  period: VatPeriod;
  busy: boolean;
  notice: CallNotice | null;
  onMove: (move: OfferedMove, input: MoveInput) => void;
  onReload: () => void;
}>) {
  const copyOf = useCopy();
  return (
    <MonthMovesCard
      kind={KIND}
      month={period}
      permissions={VAT_PERMISSIONS}
      wordOf={(code) => copyOf(missingKey(code), { n: '' })}
      {...card}
    />
  );
}
