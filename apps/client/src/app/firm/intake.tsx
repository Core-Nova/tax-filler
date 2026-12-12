import { type Href, useRouter } from 'expo-router';
import { IntakeScreen } from '../../features/firm/components/IntakeScreen';

export default function FirmIntake() {
  const router = useRouter();
  return <IntakeScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
