import { useLocalSearchParams } from 'expo-router';
import { ErasureScreen } from '../../features/firm/components/ErasureScreen';

/** `/firm/erasure`: deleting the firm's data; with `?client=<id>`, one client group's (V48). */
export default function ErasureRoute() {
  const { client } = useLocalSearchParams<{ client?: string }>();
  return <ErasureScreen clientId={client ? client : null} />;
}
