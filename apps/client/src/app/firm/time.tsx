import { type Href, useRouter } from 'expo-router';
import { TimeScreen } from '../../features/firm/components/TimeScreen';

export default function FirmTime() {
  const router = useRouter();
  return <TimeScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
