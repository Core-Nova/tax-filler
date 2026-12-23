import { useLocalSearchParams } from 'expo-router';
import { UnsubscribeScreen } from '../../features/emailLink/UnsubscribeScreen';

/** The unsubscribe link in e-mail (U11): `/email/unsubscribe?token=...`; public, no account. */
export default function EmailUnsubscribeRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return (
    <UnsubscribeScreen token={typeof token === 'string' && token !== '' ? token : undefined} />
  );
}
