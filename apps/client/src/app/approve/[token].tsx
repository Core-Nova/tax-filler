import { useLocalSearchParams } from 'expo-router';
import { LinkApprovalScreen } from '../../features/approvalLink/components/LinkApprovalScreen';

/** A managed client's approval link (AC07): `/approve/<token>` from the mail; public, no account. */
export default function ApproveRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return (
    <LinkApprovalScreen token={typeof token === 'string' && token !== '' ? token : undefined} />
  );
}
