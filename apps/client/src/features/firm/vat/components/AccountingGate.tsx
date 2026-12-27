import type { ReactNode } from 'react';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useFlag } from '../../../flags/useFlag';
import { FirmFrame } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';

/** Why the accounting pages are closed to this member: the firm does not use them yet, or the member may not read them. */
function useClosed(): 'off' | 'forbidden' | null {
  const { me } = useFirm();
  const on = useFlag('firm.accounting');
  if (!on) return 'off';
  return can(me, 'accounting.read') ? null : 'forbidden';
}

function ClosedNote({ why }: Readonly<{ why: 'off' | 'forbidden' }>) {
  const copyOf = useCopy();
  return <Text testID={`vat-${why}`}>{copyOf(`firm.vat.closed.${why}`)}</Text>;
}

/** An accounting page, or the sentence that says why it is closed. The services decide on every call as well. */
export function AccountingGate({ children }: Readonly<{ children: ReactNode }>) {
  const copyOf = useCopy();
  const closed = useClosed();
  if (!closed) return <>{children}</>;
  return (
    <FirmFrame title={copyOf('firm.vat.title')}>
      <ClosedNote why={closed} />
    </FirmFrame>
  );
}

/** The same inside a card of the client's page, which has a frame already. */
export function AccountingCardGate({ children }: Readonly<{ children: ReactNode }>) {
  const closed = useClosed();
  return closed ? <ClosedNote why={closed} /> : <>{children}</>;
}
