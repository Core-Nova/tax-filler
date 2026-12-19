import type { ReactNode } from 'react';
import { useDirectory } from '../hooks/useDirectory';
import { useFirm } from '../hooks/FirmProvider';
import type { MemberName } from '../model/jobReview';

/** Gives other features the signed-in member and the firm's people without reaching into the firm's hooks. */
export function WithFirmPeople({
  children,
}: {
  children: (firm: { me: ReturnType<typeof useFirm>['me']; people: MemberName[] }) => ReactNode;
}) {
  const { me } = useFirm();
  const { people } = useDirectory();
  return <>{children({ me, people })}</>;
}
