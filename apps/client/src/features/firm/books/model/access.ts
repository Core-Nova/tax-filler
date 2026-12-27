import type { FirmMe } from '@taxfiller/api-types';
import { can } from '../../model/more';
import { type PageOn, pageOn } from '../../model/pageFlags';

/**
 * Whether the bookkeeping pages are offered to a member in menus and tabs: the flag `firm.bookkeeping` (which needs
 * `firm.accounting`) and the permission `accounting.read`. It only hides links; a page opened by its address says why it
 * is closed (BooksGate).
 */
export const seesBooks = (me: FirmMe, on: PageOn = pageOn): boolean =>
  on('books') && on('vat') && can(me, 'accounting.read');

/** What the steps of a month and a year need. */
export const BOOK_PERMISSIONS = { write: 'accounting.write', close: 'accounting.close' };

export const canWriteBooks = (me: FirmMe): boolean => can(me, 'accounting.write');

/** Salaries are proposed only by who may read them; the service checks it for the client as well. */
export const canPostPayroll = (me: FirmMe): boolean =>
  canWriteBooks(me) && can(me, 'accounting.payroll.read');
