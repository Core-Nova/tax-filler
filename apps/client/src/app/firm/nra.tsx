import { type Href, useRouter } from 'expo-router';
import { NraScreen } from '../../features/firm/components/NraScreen';

export default function FirmNra() {
  const router = useRouter();
  return <NraScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
