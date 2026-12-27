import type { FirmMe } from '@taxfiller/api-types';
import { canEdit, type MonthPermissions } from '../../accounting/model/monthMoves';
import type { CorporateYear } from './types';

/** A tax year is kept by the people who keep the books, so its permissions are those of the VAT month. */
export const CORPORATE_PERMISSIONS: MonthPermissions = {
  write: 'accounting.write',
  close: 'accounting.close',
};

/** What a year holds changes only while it is open. */
export const isEditable = (year: CorporateYear, me: FirmMe): boolean =>
  canEdit(year, me, CORPORATE_PERMISSIONS);
