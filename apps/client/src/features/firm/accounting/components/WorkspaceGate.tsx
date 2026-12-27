import type { ReactNode } from 'react';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { FirmFrame } from '../../components/FirmParts';
import type { Scope } from '../model/scope';

/** Why a workspace is closed to this member: the firm does not use it yet, or the member may not read it. */
export type Closed = 'off' | 'forbidden' | null;

type Props = Readonly<{ scope: Scope; closed: Closed; children: ReactNode }>;

/** The part inside a card of a page that has a frame already, or the sentence that says why it is closed. */
export function CardGate({ scope, closed, children }: Props) {
  const copyOf = useCopy();
  if (!closed) return <>{children}</>;
  return <Text testID={`${scope}-${closed}`}>{copyOf(`firm.${scope}.closed.${closed}`)}</Text>;
}

/** A whole page, or the sentence that says why it is closed. The services decide on every call as well. */
export function PageGate({ scope, closed, children }: Props) {
  const copyOf = useCopy();
  if (!closed) return <>{children}</>;
  return (
    <FirmFrame title={copyOf(`firm.${scope}.title`)}>
      <CardGate scope={scope} closed={closed}>
        {null}
      </CardGate>
    </FirmFrame>
  );
}
