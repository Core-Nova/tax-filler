import { type Href, useRouter } from 'expo-router';
import { LeadsScreen } from '../../features/firm/components/LeadsScreen';

export default function FirmLeads() {
  const router = useRouter();
  return <LeadsScreen onOpenClient={(id) => router.push(`/firm/clients/${id}` as Href)} />;
}
