import { useRouter } from 'expo-router';
import { toHref } from '../../platform';
import { LeadsScreen } from '../../features/firm/components/LeadsScreen';

export default function FirmLeads() {
  const router = useRouter();
  return <LeadsScreen onOpenClient={(id) => router.push(toHref(`/firm/clients/${id}`))} />;
}
