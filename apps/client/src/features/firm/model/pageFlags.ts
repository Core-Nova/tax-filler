import { type FlagKey, flagValue } from '../../flags/useFlag';

/** Firm pages that exist only while their flag is on; every other page is not listed here. */
export const PAGE_FLAGS = {
  'service-catalogue': 'firm.service_catalogue',
  'start-work': 'firm.service_catalogue',
  registrations: 'firm.registrations',
  vat: 'firm.accounting',
  payroll: 'firm.payroll',
  books: 'firm.bookkeeping',
} as const satisfies Record<string, FlagKey>;

export type PageFlag = (typeof PAGE_FLAGS)[keyof typeof PAGE_FLAGS];

/** Whether the menus list a page (route key under `/firm`). The service still decides when the page is opened. */
export type PageOn = (key: string) => boolean;

export const pageOnWith =
  (value: (flag: PageFlag) => boolean): PageOn =>
  (key) => {
    const flag = (PAGE_FLAGS as Partial<Record<string, PageFlag>>)[key];
    return flag === undefined || value(flag);
  };

/** The flags as they are now; a menu that has to follow them uses `usePageFlags`. */
export const pageOn: PageOn = pageOnWith(flagValue);
