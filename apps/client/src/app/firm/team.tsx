import { type Href, useRouter } from 'expo-router';
import { TeamScreen } from '../../features/firm/components/TeamScreen';

export default function FirmTeam() {
  const router = useRouter();
  return <TeamScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
