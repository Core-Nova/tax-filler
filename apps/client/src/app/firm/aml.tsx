import { type Href, useRouter } from 'expo-router';
import { AmlScreen } from '../../features/firm/components/AmlScreen';

export default function FirmAml() {
  const router = useRouter();
  return <AmlScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
