import type { FirmMe } from '@taxfiller/api-types';
import type { MonthPermissions } from '../../accounting/model/monthMoves';
import { can } from '../../model/more';
import { type PageOn, pageOn } from '../../model/pageFlags';

export const PAYROLL_PERMISSIONS: MonthPermissions = {
  write: 'accounting.payroll.write',
  close: 'accounting.payroll.close',
};

/**
 * Whether the payroll pages are offered to a member: the flag `firm.payroll` (which needs `firm.accounting`) and the
 * permission `accounting.payroll.read`. It only hides links; a page opened by its address says why it is closed.
 */
export const seesPayroll = (me: FirmMe, on: PageOn = pageOn): boolean =>
  on('payroll') && on('vat') && can(me, 'accounting.payroll.read');

export const canWritePayroll = (me: FirmMe): boolean => can(me, PAYROLL_PERMISSIONS.write);
