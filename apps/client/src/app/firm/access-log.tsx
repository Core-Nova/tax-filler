import { useLocalSearchParams } from 'expo-router';
import { AccessLogScreen } from '../../features/firm/components/AccessLogScreen';

/** `/firm/access-log`, or `?client=<id>` for the records about one client group (AF28). */
export default function FirmAccessLog() {
  const { client } = useLocalSearchParams<{ client?: string }>();
  return <AccessLogScreen clientId={client ? String(client) : undefined} />;
}
