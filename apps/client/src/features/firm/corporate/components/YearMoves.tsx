import { MonthMovesCard, type MoveFields } from '../../accounting/components/MonthMovesCard';
import type { MoveInput, OfferedMove } from '../../accounting/model/monthMoves';
import type { CallNotice } from '../../accounting/model/notices';
import { CORPORATE_PERMISSIONS } from '../model/access';
import type { CorporateYear } from '../model/types';
import { useMissingWord } from './CorporateParts';

const FIELDS: MoveFields = { file: ['incomingNumber', 'filedOn'] };
const KIND = { scope: 'corp', fields: FIELDS } as const;

/** What can happen to a tax year now. `quiet`: it still has to be computed, so no move is the main button. */
export function YearMoves({
  year,
  ...card
}: Readonly<{
  year: CorporateYear;
  busy: boolean;
  quiet: boolean;
  notice: CallNotice | null;
  onMove: (move: OfferedMove, input: MoveInput) => void;
  onReload: () => void;
}>) {
  return (
    <MonthMovesCard
      kind={KIND}
      month={year}
      permissions={CORPORATE_PERMISSIONS}
      wordOf={useMissingWord()}
      {...card}
    />
  );
}
