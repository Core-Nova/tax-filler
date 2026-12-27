import { useMemo } from 'react';
import { useFlag } from '../../flags/useFlag';
import { type PageFlag, type PageOn, pageOnWith } from '../model/pageFlags';

/** Which flagged pages a menu lists; a new function when one of the flags changes, so a memo follows it. */
export function usePageFlags(): PageOn {
  const catalogue = useFlag('firm.service_catalogue');
  const registrations = useFlag('firm.registrations');
  const accounting = useFlag('firm.accounting');
  const payroll = useFlag('firm.payroll');
  const books = useFlag('firm.bookkeeping');
  return useMemo(() => {
    const values: Record<PageFlag, boolean> = {
      'firm.service_catalogue': catalogue,
      'firm.registrations': registrations,
      'firm.accounting': accounting,
      'firm.payroll': payroll,
      'firm.bookkeeping': books,
    };
    return pageOnWith((flag) => values[flag]);
  }, [catalogue, registrations, accounting, payroll, books]);
}
