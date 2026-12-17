import { useLocalSearchParams } from 'expo-router';
import { ClientClaimScreen } from '../features/accountantWorkspace/components/ClientClaimScreen';

/** A managed client's claim link (AC06): `/claim?code=...` from the mail; public. */
export default function ClaimRoute() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <ClientClaimScreen code={typeof code === 'string' && code !== '' ? code : undefined} />;
}
