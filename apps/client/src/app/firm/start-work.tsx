import { useLocalSearchParams } from 'expo-router';
import { StartWorkScreen } from '../../features/firm/components/StartWorkScreen';

/** `/firm/start-work`: one-off work for a client; `?client=`, `?entity=` and `?service=` are filled in (TX16). */
export default function FirmStartWork() {
  const params = useLocalSearchParams<{ client?: string; entity?: string; service?: string }>();
  return (
    <StartWorkScreen
      client={params.client ?? ''}
      entity={params.entity ?? ''}
      service={params.service ?? ''}
    />
  );
}
