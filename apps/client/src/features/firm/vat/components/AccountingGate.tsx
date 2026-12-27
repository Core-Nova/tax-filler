import type { ReactNode } from 'react';
import { useFlag } from '../../../flags/useFlag';
import { CardGate, type Closed, PageGate } from '../../accounting/components/WorkspaceGate';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';

function useClosed(): Closed {
  const { me } = useFirm();
  const on = useFlag('firm.accounting');
  if (!on) return 'off';
  return can(me, 'accounting.read') ? null : 'forbidden';
}

/** An accounting page, or the sentence that says why it is closed. The services decide on every call as well. */
export function AccountingGate({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PageGate scope="vat" closed={useClosed()}>
      {children}
    </PageGate>
  );
}

/** The same inside a card of the client's page, which has a frame already. */
export function AccountingCardGate({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <CardGate scope="vat" closed={useClosed()}>
      {children}
    </CardGate>
  );
}
