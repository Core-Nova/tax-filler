import { useLocalSearchParams } from 'expo-router';
import { ClientOverviewScreen } from '../../../features/firm/components/ClientOverviewScreen';

export default function FirmClient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ClientOverviewScreen id={String(id)} />;
}
