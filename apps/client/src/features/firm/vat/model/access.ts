import type { FirmMe } from '@taxfiller/api-types';
import { can } from '../../model/more';
import { type PageOn, pageOn } from '../../model/pageFlags';

/**
 * Whether the accounting pages are offered to a member in menus and tabs: the flag `firm.accounting` and the permission
 * `accounting.read`. It only hides links; a page opened by its address says why it is closed (AccountingGate).
 */
export const seesAccounting = (me: FirmMe, on: PageOn = pageOn): boolean =>
  on('vat') && can(me, 'accounting.read');
