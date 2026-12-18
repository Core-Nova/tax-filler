import { useLocalSearchParams } from 'expo-router';
import { OffboardingScreen } from '../../features/firm/components/OffboardingScreen';

/** `/firm/offboarding?client=<id>`: data and offboarding of one client group (AF28). */
export default function FirmOffboarding() {
  const { client } = useLocalSearchParams<{ client: string }>();
  return <OffboardingScreen clientId={String(client ?? '')} />;
}
