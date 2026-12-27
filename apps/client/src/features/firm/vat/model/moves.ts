import type { FirmMe } from '@taxfiller/api-types';
import {
  canEdit,
  type MonthPermissions,
  movesOf,
  type OfferedMove,
} from '../../accounting/model/monthMoves';
import type { VatPeriod } from './types';

export const VAT_PERMISSIONS: MonthPermissions = {
  write: 'accounting.write',
  close: 'accounting.close',
};

/** The moves out of a VAT month's state in the order of the work; one the service does not offer says why. */
export const offeredMoves = (period: VatPeriod, me: FirmMe): OfferedMove[] =>
  movesOf(period, me, VAT_PERMISSIONS);

/** Entries and entered cells change only while the month is open. */
export const isEditable = (period: VatPeriod, me: FirmMe): boolean =>
  canEdit(period, me, VAT_PERMISSIONS);
