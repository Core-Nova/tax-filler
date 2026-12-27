import type { ReactNode } from 'react';
import { useFlag } from '../../../flags/useFlag';
import { type Closed, PageGate } from '../../accounting/components/WorkspaceGate';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';

function useClosed(): Closed {
  const { me } = useFirm();
  const accounting = useFlag('firm.accounting');
  const corporate = useFlag('firm.corporate_tax');
  if (!accounting || !corporate) return 'off';
  return can(me, 'accounting.read') ? null : 'forbidden';
}

/** A company tax page, or the sentence that says why it is closed. The services decide on every call as well. */
export function CorporateGate({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PageGate scope="corp" closed={useClosed()}>
      {children}
    </PageGate>
  );
}
